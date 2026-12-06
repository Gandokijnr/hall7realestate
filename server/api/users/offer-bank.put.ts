import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireRole(event,'super_admin')
  const input = z.object({
    bank_name:z.string().trim().min(2).max(100),
    account_name:z.string().trim().min(2).max(150),
    account_number:z.string().trim().regex(/^\d{10}$/),
  }).safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode:400,statusMessage:'Enter company bank details and a ten-digit account number' })
  const client = await getUserClient(event)
  const { error } = await client.rpc('erp_set_offer_bank',input.data)
  if (error) throw createError({ statusCode:400,statusMessage:'Company payment account could not be saved' })
  return { ok:true }
})
