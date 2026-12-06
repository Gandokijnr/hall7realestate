import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'admin_officer','hod','ia')
  const body = await readBody(event)
  const input = z.object({
    id: z.uuid(), kind: z.enum(['enquiry','inspection']),
    status: z.enum(['assigned','requested','confirmed','rescheduled','completed','cancelled']),
    advisor: z.uuid().optional(),
    date: z.iso.date().optional(),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  }).safeParse({ ...body, id: getRouterParam(event, 'id') })
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid intake update' })
  const client = await getUserClient(event)
  const { id, kind, status, advisor, date, time } = input.data
  const { error } = await client.rpc('erp_manage_intake', {
    record_id: id, kind, new_status: status, advisor: advisor ?? null, new_date: date ?? null, new_time: time ?? null,
  })
  if (error) throw createError({ statusCode: error.code === '42501' ? 403 : 409, statusMessage: 'Intake update was rejected' })
  return { ok: true }
})
