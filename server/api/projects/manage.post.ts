import { projectDetailsSchema } from '../../utils/project-schema'

const fieldLabels: Record<string,string> = {
  id:'Project',name:'Project name',location:'Location',category:'Category',description:'Description',
  standard_price:'Standard price',status:'Status',property_types:'Property types',image_url:'Marketing image URL',
}

export default defineEventHandler(async (event) => {
  const ctx = await requireStaff(event)
  const input = projectDetailsSchema.safeParse(await readBody(event))
  if (!input.success) {
    const issue = input.error.issues[0]
    const label = fieldLabels[String(issue?.path[0])]
    const detail = issue ? [label,issue.message].filter(Boolean).join(': ') : 'Check the project details'
    throw createError({ statusCode:400,statusMessage:'Check the project details',data:{ detail } })
  }
  const client = await getUserClient(event)
  const permission = await client.rpc('erp_has_permission', { permission_key: 'manage_projects' })
  if (permission.data !== true) throw createError({ statusCode: 403, statusMessage: 'Project management is forbidden' })
  const { id, ...details } = input.data
  const update = { ...details, image_url: details.image_url ?? null, updated_at: new Date().toISOString() }
  const result = id
    ? await client.from('property_projects').update(update).eq('id', id).select('id').single()
    : await client.from('property_projects').insert({ ...update, created_by: ctx.userId }).select('id').single()
  if (result.error) throw createError({ statusCode: 409, statusMessage: 'Project could not be saved' })
  await audit(event, id ? 'update' : 'create', 'property_project', result.data.id, ctx, null, details)
  return { ok: true, id: result.data.id }
})
