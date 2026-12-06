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
    const statusCode = error.code === '42501' ? 404 : error.code === '22023' ? 400 : 500
    throw createError({ statusCode,statusMessage:statusCode === 400 ? 'Recipient or message unavailable' : 'Memo could not be sent' })
  }
  return { id }
})
