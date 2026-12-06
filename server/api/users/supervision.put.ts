import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'super_admin')
  const input = z.object({ advisor: z.uuid(), manager: z.uuid() }).safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Select an advisor and supervisor' })
  const client = await getUserClient(event)
  const { error } = await client.rpc('erp_set_supervisor', input.data)
  if (error) throw createError({ statusCode: 400, statusMessage: 'Could not set supervision' })
  return { ok: true }
})
