import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin_officer')
  const clientId = z.string().trim().toUpperCase().max(80)
    .regex(/^(?:H7-\d{11}|OFR-\d{4}-\d+|H7\/ADMS\/ADM\/OFFER\/\d{1,2}\/\d{2,4}\/\d+)$/)
    .safeParse(getQuery(event).clientId)
  if (!clientId.success) throw createError({ statusCode: 400, statusMessage: 'Enter a valid offer reference' })
  const client = await getUserClient(event)
  const { data, error } = await client.rpc('erp_client_folder', { client_number:clientId.data })
  if (error) throw createError({ statusCode: error.code === '42501' ? 403 : 500, statusMessage: 'Client folder could not be loaded' })
  if (!data) throw createError({ statusCode: 404, statusMessage: 'Client folder not found' })
  return data
})
