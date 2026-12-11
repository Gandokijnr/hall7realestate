import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const ctx = await requireAuth(event)
  if (!['coo', 'director', 'ia'].includes(ctx.role)) {
    throw createError({ statusCode: 403, statusMessage: 'Construction workspace access forbidden' })
  }
  const id = z.uuid().safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid construction reference' })
  const admin = adminClient(event)
  let construction = admin.from('construction_records')
    .select(`id,transaction_id,customer_id,client_account_id,project_id,advisor_id,property_type,property_unit,current_milestone_id,tracking_type,
      status,assigned_officer_id,commencement_date,expected_completion_date,overall_progress,updated_at,
      property_projects(name,location),client_accounts(account_number),customers(full_name),
      advisor:profiles!construction_records_advisor_id_fkey(first_name,last_name),
      assigned_officer:profiles!construction_records_assigned_officer_id_fkey(id,first_name,last_name)`)
    .eq('id', id.data)
  if (ctx.role === 'ia') construction = construction.eq('advisor_id', ctx.userId)
  const { data:record, error } = await construction.maybeSingle()
  if (error) throw createError({ statusCode: 500, statusMessage: 'Construction record could not be loaded' })
  if (!record) throw createError({ statusCode: 404, statusMessage: 'Construction record not found' })
  const [milestones, updates, daily, weekly, documents, remarks, officers] = await Promise.all([
    admin.from('construction_milestones').select('*').eq('construction_id', id.data).order('sequence'),
    admin.from('construction_progress_updates').select('id,milestone_id,previous_progress,new_progress,previous_status,new_status,remarks,reason,client_visible,created_by,created_at')
      .eq('construction_id', id.data).order('created_at', { ascending: false }).limit(100),
    admin.from('construction_daily_reports').select('*').eq('construction_id', id.data).order('report_date', { ascending: false }).limit(30),
    admin.from('construction_weekly_reports').select('*').eq('construction_id', id.data).order('period_start', { ascending: false }).limit(30),
    admin.from('construction_documents').select('id,milestone_id,title,description,category,mime_type,file_size,visibility,uploaded_by,created_at')
      .eq('construction_id', id.data).order('created_at', { ascending: false }),
    ['project_officer', 'super_admin', 'admin_officer', 'coo', 'director'].includes(ctx.role)
      ? admin.from('construction_management_remarks').select('id,body,created_by,created_at')
        .eq('construction_id', id.data).order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    ['project_officer', 'super_admin'].includes(ctx.role)
      ? admin.from('profiles').select('id,first_name,last_name').eq('system_role','project_officer')
        .eq('status','active').order('first_name').order('last_name')
      : Promise.resolve({ data: [], error: null }),
  ])
  if ([milestones, updates, daily, weekly, documents, remarks, officers].some(result => result.error)) {
    throw createError({ statusCode: 500, statusMessage: 'Construction workspace could not be loaded' })
  }
  const manager = ['project_officer', 'super_admin', 'admin_officer', 'coo', 'director'].includes(ctx.role)
  return {
    record,
    milestones: milestones.data ?? [],
    updates: updates.data ?? [],
    dailyReports: daily.data ?? [],
    weeklyReports: weekly.data ?? [],
    documents: (documents.data ?? []).filter(document => manager || document.visibility === 'client'),
    remarks: remarks.data ?? [],
    officers: officers.data ?? [],
    canManage: ['project_officer', 'super_admin'].includes(ctx.role),
    canManageRemarks: ['project_officer', 'super_admin', 'admin_officer', 'coo'].includes(ctx.role),
  }
})
