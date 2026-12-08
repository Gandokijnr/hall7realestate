export default defineEventHandler(async (event) => {
  const ctx = await requireRole(event, 'admin_officer','hod','ia','customer','director','coo','super_admin')
  const client = await getUserClient(event)
  const query = getQuery(event)
  const page = Number(query.page ?? 1)
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw createError({ statusCode: 400 })
  const start = (page - 1) * 20
  const [enquiries, inspections, advisors] = await Promise.all([
    client.from('customer_enquiries').select('id,status,contact_name,contact_phone,message,assigned_advisor_id,project_id,property_projects(name)', { count: 'exact' })
      .order('created_at', { ascending: false }).order('id').range(start, start + 19),
    client.from('inspection_bookings').select('id,status,full_name,phone,preferred_date,preferred_time,remarks,assigned_advisor_id,property_projects(name)', { count: 'exact' })
      .order('created_at', { ascending:false }).order('id').range(start, start + 19),
    ctx.role === 'hod' ? adminClient(event).from('department_members')
      .select('profile_id,profiles!department_members_profile_id_fkey(first_name,last_name,system_role,status)')
      .eq('supervisor_id', ctx.userId) : null,
  ])
  if (enquiries.error || inspections.error || advisors?.error) throw createError({ statusCode: 500, statusMessage: 'Intake queue could not be loaded' })
  return { enquiries: enquiries.data, inspections: inspections.data, advisors: advisors?.data ?? [],
    total: Math.max(enquiries.count ?? 0, inspections.count ?? 0) }
})
