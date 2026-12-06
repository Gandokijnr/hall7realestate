import { z } from 'zod'
import { positiveNaira } from '../../utils/naira-schema'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ia')
  const input = z.object({
    transactionId: z.uuid(),
    proposedAmount: positiveNaira,
    reason: z.string().trim().min(1).max(2000),
    remarks: z.string().max(2000).optional(),
  }).safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid concession request' })
  const { transactionId, proposedAmount, reason, remarks } = input.data
  const client = await getUserClient(event)
  const { data, error } = await client.rpc('erp_concession', {
    target: transactionId, command: 'submit', payload: { amount: proposedAmount, reason, comment: remarks },
  })
  if (error) throw createError({ statusCode: error.code === '42501' ? 403 : 409, statusMessage: 'Concession submission was rejected' })
  return { ok: true, concessionId: data }
})
