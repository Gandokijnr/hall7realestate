import { z } from 'zod'
import { positiveNaira } from '../../../utils/naira-schema'

const schema = z.object({
  action: z.enum(['hod_forward', 'hod_return', 'director_approve', 'director_reject',
    'director_counteroffer', 'director_return', 'customer_counteroffer_accept', 'customer_counteroffer_decline',
    'customer_accept', 'customer_decline', 'resubmit']),
  recordId: z.uuid().optional(),
  amount: positiveNaira.optional(),
  clientAgreed: z.boolean().optional(),
  comment: z.string().max(2000).optional(),
  reason: z.string().trim().min(1).max(2000).optional(),
})

export default defineEventHandler(async (event) => {
  await requireAuth(event)
  const id = z.uuid().safeParse(getRouterParam(event, 'id'))
  const input = schema.safeParse(await readBody(event))
  if (!id.success || !input.success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid concession action' })
  }
  const client = await getUserClient(event)
  const { data, error } = await client.rpc('erp_concession', {
    target: id.data, command: input.data.action, payload: input.data,
  })
  if (error) throw createError({ statusCode:error.code === '42501' ? 403 : 409,statusMessage:'Concession action was rejected',
    data:error.code === 'P0001' ? { detail:error.message } : undefined })
  return { ok: true, concessionId: data }
})
