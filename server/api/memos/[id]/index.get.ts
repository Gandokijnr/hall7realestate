import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireStaff(event)
  const id = z.uuid().safeParse(getRouterParam(event,'id'))
  const page = z.coerce.number().int().min(1).max(10000).default(1).safeParse(getQuery(event).page)
  if (!id.success || !page.success) throw createError({ statusCode:400,statusMessage:'Invalid conversation request' })
  const client = await getUserClient(event)
  const offset = (page.data-1)*30
  const [thread,messages] = await Promise.all([
    client.rpc('erp_memo_thread',{ thread:id.data }).maybeSingle(),
    client.from('memo_messages').select('id,sender_id,body,created_at').eq('thread_id',id.data)
      .order('created_at',{ ascending:false }).order('id',{ ascending:false }).range(offset,offset+30),
  ])
  if (thread.error || messages.error) throw createError({ statusCode:500,statusMessage:'Could not load the conversation' })
  if (!thread.data) throw createError({ statusCode:404,statusMessage:'Conversation not available' })
  const items = messages.data.slice(0,30).reverse()
  const attachments = items.length
    ? await client.from('memo_message_attachments').select('id,message_id,storage_path,media_type')
      .in('message_id',items.map(message => message.id))
    : { data:[],error:null }
  if (attachments.error) throw createError({ statusCode:500,statusMessage:'Could not load message attachments' })
  const signed = attachments.data.length
    ? await adminClient(event).storage.from('internal-memo-media')
      .createSignedUrls(attachments.data.map(attachment => attachment.storage_path),3600)
    : { data:[],error:null }
  if (signed.error || signed.data.some(item => !item.signedUrl)) {
    throw createError({ statusCode:502,statusMessage:'Memo media storage is unavailable' })
  }
  const urls = new Map(signed.data.map(item => [item.path,item.signedUrl]))
  const byMessage = new Map<string,{ id:string; media_type:'image'|'video'; url:string }[]>()
  for (const attachment of attachments.data) {
    const url = urls.get(attachment.storage_path)
    if (!url) throw createError({ statusCode:502,statusMessage:'Memo media storage is unavailable' })
    const group = byMessage.get(attachment.message_id) || []
    group.push({ id:attachment.id,media_type:attachment.media_type,url })
    byMessage.set(attachment.message_id,group)
  }
  return {
    thread:thread.data,
    messages:items.map(message => ({ ...message,attachments:byMessage.get(message.id) || [] })),
    hasNext:messages.data.length > 30,
  }
})
