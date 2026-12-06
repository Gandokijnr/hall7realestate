import { prospectSchema } from '../../utils/schemas'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ia')
  const input = prospectSchema.safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid prospect information' })
  const client = await getUserClient(event)
  const { data, error } = await client.rpc('erp_register_prospect', { payload: input.data })
  if (error) throw createError({ statusCode: error.code === '42501' ? 403 : 409, statusMessage: 'Prospect registration was rejected' })
  return { ok: true, ...data }
})
