import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireRole(event,'super_admin')
  const input = z.object({ policy: z.enum(['full','initial']) }).safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode:400, statusMessage:'Invalid payment policy' })
  const client = await getUserClient(event)
  const { error } = await client.rpc('erp_set_payment_policy', input.data)
  if (error) throw createError({ statusCode:400, statusMessage:'Payment policy could not be saved' })
  return { ok:true }
})
