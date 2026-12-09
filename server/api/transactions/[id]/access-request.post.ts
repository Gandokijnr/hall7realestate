import { z } from 'zod'

const bodySchema = z.object({
  reason: z.string().trim().min(5, 'Enter a reason (at least 5 characters).').max(1000),
})

export default defineEventHandler(async (event) => {
  const { ctx, sale, client } = await requireSale(event)
  if (ctx.role !== 'finance_officer') {
    throw createError({ statusCode: 403, statusMessage: 'Only Finance can request full client access' })
  }
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid access request',
      data: { detail: parsed.error.issues[0]?.message ?? 'Enter a reason for requesting access.' },
    })
  }
  const { data, error } = await client.rpc('erp_request_finance_client_access', {
    target_transaction: sale.id,
    request_reason: parsed.data.reason,
  })
  if (error) {
    throw createError({
      statusCode: error.code === '42501' ? 403 : error.code === '22023' ? 400 : 409,
      statusMessage: 'Access request could not be submitted',
      data: ['P0001', '22023'].includes(error.code) ? { detail: error.message } : undefined,
    })
  }
  return { ok: true, ...(data as Record<string, unknown>) }
})

