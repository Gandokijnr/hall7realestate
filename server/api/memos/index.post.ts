import { z } from 'zod'

const body = z.string().trim().min(1).max(8000)
const memo = z.union([
  z.strictObject({ recipient:z.uuid(),subject:z.string().trim().min(1).max(150),body }),
  z.strictObject({ thread:z.uuid(),body }),
])

export default defineEventHandler(async (event) => {
  await requireStaff(event)
  const input = memo.safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode:400,statusMessage:'Check the recipient, subject and message' })
  const data = input.data
  const client = await getUserClient(event)
  const { data:id,error } = await client.rpc('erp_send_memo',{
    to_user:'recipient' in data ? data.recipient : null,
    thread:'thread' in data ? data.thread : null,
    title:'subject' in data ? data.subject : null,
    message:data.body,
  })
  if (error) {
    if (error.code === '22023') {
      throw createError({ statusCode:400, statusMessage:'Recipient or message unavailable' })
    }
    if (error.code === '42501' && error.message === 'Conversation not available') {
      throw createError({ statusCode:404, statusMessage:'Conversation not available' })
    }

    const operation = 'recipient' in data ? 'new memo' : 'reply'
    console.error('[memos] erp_send_memo failed', { operation, code:error.code || 'unknown' })
    if (['PGRST202','PGRST203','42883','42P01','42703'].includes(error.code)) {
      throw createError({
        statusCode:503,
        statusMessage:'Memo sending is unavailable. Ask an administrator to check the database setup.',
        data:{ code:'MEMO_DATABASE_SETUP' },
      })
    }
    throw createError({ statusCode:500, statusMessage:'Memo could not be sent' })
  }
  return { id }
})
