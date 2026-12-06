import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireStaff(event)
  const page = z.coerce.number().int().min(1).max(10000).default(1).safeParse(getQuery(event).page)
  if (!page.success) throw createError({ statusCode:400,statusMessage:'Invalid inbox page' })
  const client = await getUserClient(event)
  const { data,error } = await client.rpc('erp_memo_inbox',{ page_number:page.data })
  if (error) throw createError({ statusCode:500,statusMessage:'Could not load memos' })
  return { threads:data.slice(0,20),hasNext:data.length > 20 }
})
