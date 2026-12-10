import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { z } from 'zod'

const bucket = 'internal-memo-media'
const maxFiles = 5
const maxFileSize = 20 * 1024 * 1024
const maxTotalSize = 25 * 1024 * 1024
const body = z.string().trim().max(8000).optional()
const memo = z.union([
  z.strictObject({
    recipients:z.array(z.uuid()).min(1).max(100).refine(ids => new Set(ids).size === ids.length),
    subject:z.string().trim().min(1).max(150),body,
  }),
  z.strictObject({ thread:z.uuid(),body }),
])

function detectedType(bytes: Buffer, declared: string) {
  const prefix = bytes.subarray(0, 12).toString('hex')
  if (prefix.startsWith('ffd8ff') && declared === 'image/jpeg') return 'image/jpeg'
  if (prefix.startsWith('89504e470d0a1a0a') && declared === 'image/png') return 'image/png'
  if (prefix.startsWith('52494646') && bytes.toString('ascii',8,12) === 'WEBP' && declared === 'image/webp') return 'image/webp'
  if (bytes.toString('ascii',4,8) === 'ftyp' && declared === 'video/mp4') return 'video/mp4'
  if (bytes.toString('ascii',4,8) === 'ftyp' && bytes.toString('ascii',8,12) === 'qt  ' && declared === 'video/quicktime') {
    return 'video/quicktime'
  }
  if (prefix.startsWith('1a45dfa3') && declared === 'video/webm') return 'video/webm'
  return null
}

export default defineEventHandler(async (event) => {
  const staff = await requireStaff(event)
  const contentType = getHeader(event,'content-type') || ''
  const isMultipart = contentType.toLocaleLowerCase().startsWith('multipart/form-data')
  const uploads: { data:Buffer; type:string }[] = []
  let input: unknown

  if (isMultipart) {
    const length = Number(getHeader(event,'content-length'))
    if (!Number.isSafeInteger(length) || length <= 0 || length > maxTotalSize + 65536) {
      throw createError({ statusCode:413,statusMessage:'Attachments must total 25 MB or less' })
    }
    const parts = await readMultipartFormData(event)
    if (!parts) throw createError({ statusCode:400,statusMessage:'Invalid memo submission' })
    const fields: Record<string,string> = {}
    const recipients: string[] = []
    let totalSize = 0
    for (const part of parts) {
      if (part.filename !== undefined) {
        if (part.name !== 'attachment' || uploads.length >= maxFiles) {
          throw createError({ statusCode:400,statusMessage:'Attach up to five pictures or videos' })
        }
        totalSize += part.data.length
        if (part.data.length > maxFileSize || totalSize > maxTotalSize) {
          throw createError({ statusCode:413,statusMessage:'Each attachment must be 20 MB or less and all attachments 25 MB or less' })
        }
        const type = detectedType(part.data,part.type || '')
        if (!type) throw createError({ statusCode:415,statusMessage:'Use JPG, PNG or WebP pictures, or MP4, WebM or MOV videos' })
        uploads.push({ data:part.data,type })
      } else {
        const name = part.name
        if (name === 'recipient') {
          recipients.push(part.data.toString('utf8'))
          continue
        }
        if (!name || !['subject','thread','body'].includes(name) || fields[name] !== undefined) {
          throw createError({ statusCode:400,statusMessage:'Invalid memo submission' })
        }
        fields[name] = part.data.toString('utf8')
      }
    }
    input = { ...fields,recipients }
  } else {
    input = await readBody(event)
  }

  const parsed = memo.safeParse(input)
  if (!parsed.success) throw createError({ statusCode:400,statusMessage:'Check the recipient, subject and message' })
  const data = parsed.data
  const message = data.body || ''
  if (!message && !uploads.length) {
    throw createError({ statusCode:400,statusMessage:'Write a message or attach a picture or video' })
  }

  const prepared: { data:Buffer; type:string; extension:string }[] = []
  for (const upload of uploads) {
    if (upload.type.startsWith('image/')) {
      let converted: Buffer
      try {
        const image = sharp(upload.data,{ limitInputPixels:40_000_000 })
        if (((await image.metadata()).pages ?? 1) > 1) throw new Error('Animated images are not supported')
        converted = await image.rotate().resize(2560,2560,{ fit:'inside',withoutEnlargement:true }).webp({ quality:85 }).toBuffer()
      } catch {
        throw createError({ statusCode:415,statusMessage:'Choose a valid, non-animated JPG, PNG or WebP picture' })
      }
      if (converted.length > maxFileSize) {
        throw createError({ statusCode:413,statusMessage:'Choose a smaller picture; converted images must be 20 MB or less' })
      }
      prepared.push({ data:converted,type:'image/webp',extension:'webp' })
    } else {
      const extension = upload.type === 'video/mp4' ? 'mp4' : upload.type === 'video/webm' ? 'webm' : 'mov'
      prepared.push({ data:upload.data,type:upload.type,extension })
    }
  }

  const admin = adminClient(event)
  const storage = admin.storage.from(bucket)
  const uploaded: string[] = []
  async function removeUploaded() {
    if (!uploaded.length) return
    const { error } = await storage.remove(uploaded)
    if (error) console.error('[memos] media cleanup failed',{ count:uploaded.length,code:error.statusCode || 'unknown' })
  }

  for (const file of prepared) {
    const path = staff.userId + '/' + randomUUID() + '.' + file.extension
    const { error } = await storage.upload(path,file.data,{ contentType:file.type,upsert:false })
    if (error) {
      await removeUploaded()
      throw createError({ statusCode:502,statusMessage:'Memo media storage is unavailable' })
    }
    uploaded.push(path)
  }

  const client = await getUserClient(event)
  const { data:ids,error } = await client.rpc('erp_send_memo',{
    to_users:'recipients' in data ? data.recipients : [],
    thread:'thread' in data ? data.thread : null,
    title:'subject' in data ? data.subject : null,
    message,
    attachments:uploaded,
  })
  if (error) {
    await removeUploaded()
    if (error.code === '22023') {
      throw createError({ statusCode:400,statusMessage:'Recipient or message unavailable' })
    }
    if (error.code === '42501' && error.message === 'Conversation not available') {
      throw createError({ statusCode:404,statusMessage:'Conversation not available' })
    }

    const operation = 'recipients' in data ? 'new memo' : 'reply'
    console.error('[memos] erp_send_memo failed',{ operation,code:error.code || 'unknown' })
    if (['PGRST202','PGRST203','42883','42P01','42703'].includes(error.code)) {
      throw createError({
        statusCode:503,
        statusMessage:'Memo sending is unavailable. Ask an administrator to check the database setup.',
        data:{ code:'MEMO_DATABASE_SETUP' },
      })
    }
    throw createError({ statusCode:500,statusMessage:'Memo could not be sent' })
  }
  if (!ids?.length) {
    await removeUploaded()
    throw createError({ statusCode:500,statusMessage:'Memo could not be sent' })
  }
  return { ids }
})
