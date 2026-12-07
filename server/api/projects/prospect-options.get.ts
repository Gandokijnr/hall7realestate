export default defineEventHandler(async (event) => {
  await requireRole(event, 'ia')
  const client = await getUserClient(event)
  const { data, error } = await client.from('property_projects')
    .select('id,name,location,company_code,standard_price,property_types,status')
    .or('status.eq.active,and(company_code.eq.step_1,status.eq.upcoming)')
    .order('name')
  if (error) throw createError({ statusCode: 503, statusMessage: 'Could not load projects for prospect registration' })
  return { projects: data }
})
