export default defineEventHandler(async (event) => {
  await requireRole(event,'super_admin')
  const { data,error } = await adminClient(event).from('construction_milestone_templates')
    .select('property_type,sequence,name,description,weight,is_active')
    .eq('is_active',true).order('property_type').order('sequence')
  if (error) throw createError({ statusCode:500,statusMessage:'Milestone templates could not be loaded' })
  return { templates:data }
})
