import { z } from 'zod'

const assignment = z.object({ id: z.uuid(), role: z.string().trim().regex(/^[a-z_]{1,40}$/) })

export default defineEventHandler(async (event) => {
  await requireRole(event, 'super_admin')
  const body = await readBody<{ role?: string }>(event)
  const input = assignment.safeParse({ id: getRouterParam(event, 'id'), role: body?.role })
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid role assignment' })
  const client = await getUserClient(event)
  const { error } = await client.rpc('erp_assign_role', { target_user: input.data.id, role_key: input.data.role })
  if (error) throw createError({ statusCode: error.code === '42501' ? 403 : 400, statusMessage: 'Role assignment failed' })
  return { ok: true }
})
