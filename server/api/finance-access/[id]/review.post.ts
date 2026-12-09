import { z } from 'zod'

const bodySchema = z.object({
  decision: z.enum(['approve', 'reject', 'revoke']),
  remarks: z.string().trim().max(1000).optional(),
  durationHours: z.coerce.number().int().min(1).max(168).default(24),
})

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin_officer')
  const id = z.uuid().safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid access request ID' })
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid review decision',
      data: { detail: parsed.error.issues[0]?.message ?? 'Check the review details.' },
    })
  }
  const { decision, remarks, durationHours } = parsed.data
  if (decision === 'reject' && !remarks) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Reason required',
      data: { detail: 'Enter a reason for declining the access request.' },
    })
  }
  const client = await getUserClient(event)
  const { data, error } = await client.rpc('erp_review_finance_client_access', {
    request_id: id.data,
    decision,
    remarks: remarks ?? undefined,
    duration_hours: durationHours,
  })
  if (error) {
    throw createError({
      statusCode: error.code === '42501' ? 403 : error.code === '22023' ? 400 : 409,
      statusMessage: 'Access review could not be saved',
      data: ['P0001', '22023'].includes(error.code) ? { detail: error.message } : undefined,
    })
  }
  return { ok: true, ...(data as Record<string, unknown>) }
})

