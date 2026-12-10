import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { z } from 'zod'

const categories = [
  'progress_photo', 'progress_video', 'inspection', 'architectural',
  'construction_report', 'completion_certificate', 'handover', 'other',
] as const
const maxBytes = 50 * 1024 * 1024

export default defineEventHandler(async (event) => {
  const ctx = await requireRole(event, 'super_admin')
  const constructionId = z.uuid().safeParse(getRouterParam(event, 'id'))
  if (!constructionId.success) throw createError({ statusCode:400,statusMessage:'Invalid construction reference' })
  const admin = adminClient(event)
  const { data:record,error:recordError } = await admin.from('construction_records')
    .select('id').eq('id',constructionId.data).maybeSingle()
  if (recordError) throw createError({ statusCode:500,statusMessage:'Construction record could not be loaded' })
  if (!record) throw createError({ statusCode:404,statusMessage:'Construction record not found' })

  const length = Number(getHeader(event,'content-length'))
  if (!Number.isSafeInteger(length) || length <= 0 || length > maxBytes + 8192) {
    throw createError({ statusCode:413,statusMessage:'Choose a file under 50 MB' })
  }
  const parts = await readMultipartFormData(event)
  const fields = Object.fromEntries((parts ?? []).filter(part => part.name && !part.filename)
    .map(part => [part.name!, part.data.toString('utf8')]))
  const input = z.object({
    title:z.string().trim().min(1).max(150),
    description:z.string().trim().max(1000).default(''),
    category:z.enum(categories),
    visibility:z.enum(['internal','client']).default('internal'),
    milestoneId:z.string().uuid().optional(),
  }).safeParse(fields)
  const file = (parts ?? []).find(part => part.filename)
  if (!input.success || !file?.filename || !file.data.length || file.data.length > maxBytes) {
    throw createError({ statusCode:400,statusMessage:'Enter document details and choose a file under 50 MB' })
  }
  const { title,description,category,visibility,milestoneId } = input.data
  if (milestoneId) {
    const { data:milestone,error } = await admin.from('construction_milestones').select('id')
      .eq('id',milestoneId).eq('construction_id',constructionId.data).maybeSingle()
    if (error) throw createError({ statusCode:500,statusMessage:'Construction milestone could not be checked' })
    if (!milestone) throw createError({ statusCode:400,statusMessage:'Choose a milestone in this construction record' })
  }

  const bytes = file.data
  const prefix = bytes.subarray(0,12)
  let mime: string | null = null
  if (prefix.toString('ascii',0,4) === '%PDF') mime = 'application/pdf'
  else if (prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff) mime = 'image/jpeg'
  else if (prefix.subarray(0,8).toString('hex') === '89504e470d0a1a0a') mime = 'image/png'
  else if (prefix.toString('ascii',0,4) === 'RIFF' && prefix.toString('ascii',8,12) === 'WEBP') mime = 'image/webp'
  else if (prefix.toString('ascii',4,8) === 'ftyp' && ['video/mp4','video/quicktime'].includes(file.type ?? '')) mime = file.type!
  else if (prefix.toString('hex',0,4) === '1a45dfa3') mime = 'video/webm'
  if (!mime || mime !== file.type) throw createError({ statusCode:415,statusMessage:'Supported files are JPG, PNG, WebP, MP4, WebM, MOV or PDF' })

  let storedBytes = bytes
  let storedMime = mime
  let extension = mime === 'application/pdf' ? 'pdf'
    : mime.startsWith('video/') ? (mime === 'video/quicktime' ? 'mov' : mime.slice(6))
      : 'webp'
  if (mime.startsWith('image/')) {
    try {
      const image = sharp(bytes,{ limitInputPixels:80_000_000 })
      if (((await image.metadata()).pages ?? 1) > 1) throw new Error('Animated images are not supported')
      storedBytes = await image.rotate().resize(2560,2560,{ fit:'inside',withoutEnlargement:true })
        .webp({ quality:82 }).toBuffer()
      storedMime = 'image/webp'
    } catch {
      throw createError({ statusCode:415,statusMessage:'Choose a valid, single-image photo' })
    }
  }
  if (storedBytes.length > maxBytes) throw createError({ statusCode:413,statusMessage:'Choose a smaller file' })
  if (category === 'progress_video' && !storedMime.startsWith('video/')) {
    throw createError({ statusCode:415,statusMessage:'Choose a video for this category' })
  }
  if (category === 'progress_photo' && !storedMime.startsWith('image/')) {
    throw createError({ statusCode:415,statusMessage:'Choose a photo for this category' })
  }

  const path = constructionId.data + '/' + randomUUID() + '.' + extension
  const { error:uploadError } = await admin.storage.from('construction-media').upload(path,storedBytes,{
    contentType:storedMime,upsert:false,
  })
  if (uploadError) throw createError({ statusCode:502,statusMessage:'Construction media storage is unavailable' })
  const { data:saved,error } = await admin.from('construction_documents').insert({
    construction_id:constructionId.data,milestone_id:milestoneId ?? null,title,description,category,
    storage_path:path,mime_type:storedMime,file_size:storedBytes.length,visibility,uploaded_by:ctx.userId,
  }).select('id').single()
  if (error || !saved) {
    const { error:cleanupError } = await admin.storage.from('construction-media').remove([path])
    if (cleanupError) console.error('[construction upload] orphaned storage object',cleanupError.message)
    throw createError({ statusCode:500,statusMessage:'Construction document metadata could not be saved' })
  }
  await audit(event,'construction_document_uploaded','construction_document',saved.id,ctx,null,
    { title,category,visibility,mime_type:storedMime,file_size:storedBytes.length })
  if (visibility === 'client' && category === 'progress_video') {
    const { data:construction,error:constructionError } = await admin.from('construction_records')
      .select('advisor_id,customer_id').eq('id',constructionId.data).single()
    if (constructionError) throw createError({ statusCode:500,statusMessage:'Video notifications could not be prepared' })
    const [{ data:customer,error:customerError },{ data:advisor,error:advisorError }] = await Promise.all([
      admin.from('customers').select('profile_id').eq('id',construction.customer_id).maybeSingle(),
      admin.from('profiles').select('id').eq('id',construction.advisor_id).eq('status','active').maybeSingle(),
    ])
    if (customerError || advisorError) throw createError({ statusCode:500,statusMessage:'Video notifications could not be prepared' })
    const userIds = [...new Set([customer?.profile_id,advisor?.id].filter(Boolean))]
    if (userIds.length) {
      const { data:profiles,error:profileError } = await admin.from('profiles').select('id,system_role').in('id',userIds)
      if (profileError) throw createError({ statusCode:500,statusMessage:'Video notifications could not be prepared' })
      const { error:notificationError } = await admin.from('notifications').insert((profiles ?? []).map(profile=>({
        user_id:profile.id,title:'Construction progress video published',
        body:'A new client-visible construction video is available.',
        link:profile.system_role==='customer' ? '/portal/progress/'+constructionId.data : '/dashboard/construction/'+constructionId.data,
        entity:'construction_document',entity_id:saved.id,
      })))
      if (notificationError) throw createError({ statusCode:500,statusMessage:'Video notifications could not be created' })
    }
  }
  return { id:saved.id }
})
