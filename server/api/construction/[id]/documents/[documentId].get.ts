import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const ctx = await requireAuth(event)
  const constructionId = z.uuid().safeParse(getRouterParam(event,'id'))
  const documentId = z.uuid().safeParse(getRouterParam(event,'documentId'))
  if (!constructionId.success || !documentId.success) {
    throw createError({ statusCode:400,statusMessage:'Invalid construction document reference' })
  }
  const admin = adminClient(event)
  const { data:document,error } = await admin.from('construction_documents')
    .select('id,construction_id,storage_path,visibility,title')
    .eq('id',documentId.data).eq('construction_id',constructionId.data).maybeSingle()
  if (error) throw createError({ statusCode:500,statusMessage:'Construction document could not be loaded' })
  if (!document) throw createError({ statusCode:404,statusMessage:'Construction document not found' })

  if (ctx.role === 'customer') {
    const client = await getUserClient(event)
    const { data:published,error:publishedError } = await client.rpc('erp_client_construction_document',{
      target_document:document.id,
    })
    if (publishedError || !published || typeof published !== 'object' || !('storagePath' in published)) {
      throw createError({ statusCode:404,statusMessage:'Published construction document not found' })
    }
  } else {
    if (!['coo','director','ia'].includes(ctx.role)) {
      throw createError({ statusCode:403,statusMessage:'Construction document access forbidden' })
    }
    if (ctx.role === 'ia') {
      const { data:record,error:recordError } = await admin.from('construction_records')
        .select('advisor_id').eq('id',constructionId.data).maybeSingle()
      if (recordError) throw createError({ statusCode:500,statusMessage:'Construction access could not be verified' })
      if (record?.advisor_id !== ctx.userId || document.visibility !== 'client') {
        throw createError({ statusCode:403,statusMessage:'Construction document access forbidden' })
      }
    }
    if (ctx.role === 'customer' && document.visibility !== 'client') {
      throw createError({ statusCode:403,statusMessage:'Construction document access forbidden' })
    }
  }

  const { data:signed,error:signedError } = await admin.storage.from('construction-media')
    .createSignedUrl(document.storage_path,60,{ download:false })
  if (signedError || !signed?.signedUrl) throw createError({ statusCode:502,statusMessage:'Construction document is unavailable' })
  return { url:signed.signedUrl,title:document.title }
})
