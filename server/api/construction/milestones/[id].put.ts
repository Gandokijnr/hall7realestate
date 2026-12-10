import { z } from 'zod'

const requestSchema = z.object({
  progress: z.number().min(0).max(100),
  status: z.enum(['upcoming', 'in_progress', 'completed', 'delayed', 'on_hold', 'not_applicable']),
  plannedStart: z.iso.date().nullable(),
  plannedCompletion: z.iso.date().nullable(),
  actualStart: z.iso.date().nullable(),
  actualCompletion: z.iso.date().nullable(),
  assignedOfficerId: z.uuid().nullable(),
  remarks: z.string().trim().max(2000),
  reason: z.string().trim().max(2000).optional(),
  clientVisible: z.boolean(),
})

export default defineEventHandler(async (event) => {
  await requireRole(event, 'super_admin')
  const id = z.uuid().safeParse(getRouterParam(event, 'id'))
  const input = requestSchema.safeParse(await readBody(event))
  if (!id.success || !input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid milestone update' })
  const value = input.data
  if ((value.status === 'completed' && value.progress !== 100)
    || (value.status === 'upcoming' && value.progress !== 0)
    || (value.status === 'not_applicable' && value.progress !== 0)) {
    throw createError({ statusCode: 400, statusMessage: 'Milestone progress must match its status' })
  }
  const client = await getUserClient(event)
  const { data, error } = await client.rpc('erp_update_construction_milestone', {
    target_milestone: id.data,
    next_progress: value.progress,
    next_status: value.status,
    next_planned_start: value.plannedStart,
    next_planned_completion: value.plannedCompletion,
    next_actual_start: value.actualStart,
    next_actual_completion: value.actualCompletion,
    next_assigned_officer: value.assignedOfficerId,
    next_remarks: value.remarks,
    change_reason: value.reason ?? null,
    publish_to_client: value.clientVisible,
  })
  if (error) throw createError({
    statusCode: error.code === '42501' ? 403 : error.code === 'P0002' ? 404 : 400,
    statusMessage: 'Milestone could not be updated',
    data: ['22023', 'P0002'].includes(error.code) ? { detail: error.message } : undefined,
  })
  return { ok: true, ...data }
})
