import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'customer')
  const client = await getUserClient(event)
  const { data, error } = await client.rpc('erp_client_construction_list')
  if (error) throw createError({ statusCode: 500, statusMessage: 'Published property progress could not be loaded' })
  const query = z.string().trim().max(100).optional().safeParse(getQuery(event).search)
  if (!query.success) throw createError({ statusCode: 400, statusMessage: 'Invalid property search' })
  const records = Array.isArray(data) ? data as { id:string; project:string; propertyUnit:string | null; clientReference:string }[] : []
  const search = query.data?.toLowerCase()
  return { records:search
    ? records.filter(record => [record.project, record.propertyUnit, record.clientReference]
      .some(value => value?.toLowerCase().includes(search)))
    : records }
})
