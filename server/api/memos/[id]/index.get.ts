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
  return { thread:thread.data,messages:messages.data.slice(0,30).reverse(),hasNext:messages.data.length > 30 }
})
