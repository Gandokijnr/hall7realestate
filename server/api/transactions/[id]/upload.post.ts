import { randomUUID } from 'node:crypto'
import { z } from 'zod'

const destinations = z.enum(['application-documents','signed-offer-letters','payment-evidence','investment-documents','allocation-maps'])
const limit = 3 * 1024 * 1024

export default defineEventHandler(async (event) => {
  const { ctx, sale } = await requireSale(event)
  const bucket = destinations.safeParse(getQuery(event).bucket)
  if (!bucket.success) throw createError({ statusCode: 400, statusMessage: 'Invalid document category' })
  const allowed = {
    'application-documents': ['customer','ia'].includes(ctx.role)
      && ['draft','correction_requested'].includes(sale.application_status ?? '')
      && (sale.stage === 'application' || ['issued','customer_accepted','customer_declined'].includes(sale.offer_status ?? '')),
    'signed-offer-letters': ctx.role === 'ia' && sale.stage === 'offer_letter' && sale.offer_status === 'issued',
    'payment-evidence': ['customer','ia'].includes(ctx.role) && sale.offer_status === 'customer_accepted',
    'investment-documents': ctx.role === 'legal_officer' && sale.agreement_status === 'internally_complete',
    'allocation-maps': ctx.role === 'admin_officer',
  }
  if (!allowed[bucket.data]) throw createError({ statusCode: 403, statusMessage: 'Document upload forbidden' })
  const length = Number(getHeader(event, 'content-length'))
  if (!Number.isSafeInteger(length) || length <= 0 || length > limit + 4096) {
    throw createError({ statusCode: 413, statusMessage: 'Upload a file under 3 MB' })
  }
  const parts = await readMultipartFormData(event)
  const file = parts?.length === 1 ? parts[0] : undefined
  if (!file?.filename || file.data.length > limit) throw createError({ statusCode: 400, statusMessage: 'A file under 3 MB is required' })
  const prefix = file.data.subarray(0, 8).toString('hex')
  const type = prefix.startsWith('255044462d') ? ['pdf','application/pdf'] :
    prefix.startsWith('ffd8ff') ? ['jpg','image/jpeg'] :
    prefix === '89504e470d0a1a0a' ? ['png','image/png'] : null
  if (!type || file.type !== type[1] || (['signed-offer-letters','investment-documents','allocation-maps'].includes(bucket.data) && type[0] !== 'pdf')) {
    throw createError({ statusCode: 415, statusMessage: 'Unsupported file format' })
  }
  const path = [sale.id, ctx.userId, randomUUID() + '.' + type[0]].join('/')
  const { error } = await adminClient(event).storage.from(bucket.data).upload(path, file.data, {
    contentType: type[1], upsert: false,
  })
  if (error) throw createError({ statusCode: 502, statusMessage: 'File storage is unavailable' })
  return { path }
})
