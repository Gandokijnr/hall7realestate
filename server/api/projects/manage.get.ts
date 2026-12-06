export default defineEventHandler(async (event) => {
  const { role } = await requireStaff(event)
  const page = Number(getQuery(event).page ?? 1)
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw createError({ statusCode: 400 })
  const client = await getUserClient(event)
  if (role !== 'director') {
    const permission = await client.rpc('erp_has_permission', { permission_key: 'manage_projects' })
    if (permission.data !== true) throw createError({ statusCode: 403 })
  }
  const { data, count, error } = await client.from('property_projects')
    .select('id,name,location,category,description,standard_price,status,property_types,image_url', { count: 'exact' })
    .order('name').order('id').range((page - 1) * 20, page * 20 - 1)
  if (error) throw createError({ statusCode: 500, statusMessage: 'Projects could not be loaded' })
  return { projects: data, total: count ?? 0 }
})
