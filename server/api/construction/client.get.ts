import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const ctx = await requireRole(event, 'customer')
  const id = z.uuid().safeParse(getQuery(event).id)
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid construction reference' })
  const client = await getUserClient(event)
  const { data, error } = await client.rpc('erp_client_construction_progress', { target_record: id.data })
  if (error) throw createError({ statusCode: error.code === '42501' ? 403 : 404, statusMessage: 'Published property progress could not be loaded' })
  void ctx
  return data
})
