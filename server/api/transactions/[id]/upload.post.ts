import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { z } from 'zod'

const destinations = z.enum(['application-documents','signed-offer-letters','payment-evidence','investment-documents','allocation-maps'])
const limit = 3 * 1024 * 1024
const compressedImageInputLimit = 12 * 1024 * 1024

export default defineEventHandler(async (event) => {
  const { ctx, sale } = await requireSale(event)
  const bucket = destinations.safeParse(getQuery(event).bucket)
  if (!bucket.success) throw createError({ statusCode: 400, statusMessage: 'Invalid document category' })
  const allowed = {
    'application-documents': ctx.role === 'customer'
      && ['draft','correction_requested'].includes(sale.application_status ?? '')
      && (sale.stage === 'application' || ['issued','customer_accepted','customer_declined'].includes(sale.offer_status ?? '')),
    'signed-offer-letters': ctx.role === 'customer'
      && sale.stage === 'offer_letter' && sale.offer_status === 'issued',
    'payment-evidence': ['customer','ia'].includes(ctx.role) && sale.offer_status === 'customer_accepted',
    'investment-documents': ctx.role === 'legal_officer' && sale.agreement_status === 'internally_complete',
    'allocation-maps': ctx.role === 'admin_officer',
  }
  if (!allowed[bucket.data]) throw createError({ statusCode: 403, statusMessage: 'Document upload forbidden' })
  const sourceLimit = ['application-documents','signed-offer-letters'].includes(bucket.data)
    ? compressedImageInputLimit : limit
  const length = Number(getHeader(event, 'content-length'))
  if (!Number.isSafeInteger(length) || length <= 0 || length > sourceLimit + 4096) {
    throw createError({ statusCode: 413, statusMessage: 'The file is too large to upload' })
  }
  const parts = await readMultipartFormData(event)
  const file = parts?.length === 1 ? parts[0] : undefined
  if (!file?.filename || file.data.length > sourceLimit) throw createError({ statusCode: 413, statusMessage: 'The file is too large to upload' })
  const prefix = file.data.subarray(0, 8).toString('hex')
  const contentType = prefix.startsWith('255044462d') ? 'application/pdf' :
    prefix.startsWith('ffd8ff') ? 'image/jpeg' :
    prefix === '89504e470d0a1a0a' ? 'image/png' :
    prefix.startsWith('52494646') && file.data.toString('ascii',8,12) === 'WEBP' ? 'image/webp' : null
  const isPdf = contentType === 'application/pdf'
  if (bucket.data === 'payment-evidence' && isPdf) {
    throw createError({ statusCode: 415, statusMessage: 'Upload the transaction receipt as a JPG, PNG or WebP image' })
  }
  if (!contentType || file.type !== contentType || (['investment-documents','allocation-maps'].includes(bucket.data) && !isPdf)) {
    throw createError({ statusCode: 415, statusMessage: 'Unsupported file format' })
  }
  if (isPdf && file.data.length > limit) {
    throw createError({ statusCode: 413, statusMessage: 'PDF documents must be under 3 MB' })
  }
  let bytes = file.data
  if (!isPdf) {
    try {
      const image = sharp(bytes,{ limitInputPixels: 40_000_000 })
      if (((await image.metadata()).pages ?? 1) > 1) throw new Error('Animated image')
      bytes = await image.rotate().resize(2560,2560,{ fit:'inside',withoutEnlargement:true })
        .webp({ quality:85 }).toBuffer()
    } catch {
      throw createError({ statusCode: 415, statusMessage: 'Choose a valid, single-image JPG, PNG or WebP file' })
    }
  }
  if (bytes.length > limit) throw createError({ statusCode: 413, statusMessage: 'Choose a smaller image or document' })
  const path = [sale.id, ctx.userId, randomUUID() + (isPdf ? '.pdf' : '.webp')].join('/')
  const { error } = await adminClient(event).storage.from(bucket.data).upload(path, bytes, {
    contentType: isPdf ? 'application/pdf' : 'image/webp', upsert: false,
  })
  if (error) throw createError({ statusCode: 502, statusMessage: 'File storage is unavailable' })
  return { path }
})
