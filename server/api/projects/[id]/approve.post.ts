import { projectIdSchema } from '../../../utils/project-schema'

export default defineEventHandler(async (event) => {
  await requireRole(event,'director')
  const id = projectIdSchema.safeParse(getRouterParam(event,'id'))
  if (!id.success) throw createError({ statusCode:400, statusMessage:'Invalid project ID' })
  const client = await getUserClient(event)
  const { error } = await client.rpc('erp_approve_project',{ project:id.data })
  if (error) throw createError({ statusCode:error.code === '42501' ? 403 : 409, statusMessage:'Project could not be approved' })
  return { ok:true }
})
