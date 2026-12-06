export default defineEventHandler(async (event) => {
  await requireStaff(event)
  const client = await getUserClient(event)
  const { data,error } = await client.rpc('erp_memo_directory')
  if (error) throw createError({ statusCode:500,statusMessage:'Could not load staff directory' })
  return { colleagues:data }
})
