import { z } from 'zod'

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  search: z.string().trim().regex(/^[\w\s-]{1,100}$/).optional(),
  status: z.enum([
    'awaiting_commencement', 'in_progress', 'delayed', 'on_hold',
    'construction_completed', 'awaiting_handover', 'handed_over', 'not_applicable',
    'overdue', 'active', 'newly_activated',
  ]).optional(),
  project: z.uuid().optional(),
  officer: z.uuid().optional(),
  milestone: z.string().trim().regex(/^[\w\s-]{1,100}$/).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
})

export default defineEventHandler(async (event) => {
  const ctx = await requireAuth(event)
  if (!['coo', 'director', 'ia'].includes(ctx.role)) {
    throw createError({ statusCode: 403, statusMessage: 'Construction workspace access forbidden' })
  }
  const input = querySchema.safeParse(getQuery(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid construction filters' })
  const { page, search, status, project, officer, milestone, from, to } = input.data
  const admin = adminClient(event)
  const client = await getUserClient(event)

  let matches: string[] | undefined
  if (search) {
    const pattern = '%' + search + '%'
    const [units, clients, accounts] = await Promise.all([
      admin.from('construction_records').select('id').or('property_unit.ilike.' + pattern + ',property_type.ilike.' + pattern),
      admin.from('customers').select('id').ilike('full_name', pattern),
      admin.from('client_accounts').select('id').ilike('account_number', pattern),
    ])
    if (units.error || clients.error || accounts.error) {
      throw createError({ statusCode: 500, statusMessage: 'Construction search could not be completed' })
    }
    const customerIds = (clients.data ?? []).map(item => item.id)
    const accountIds = (accounts.data ?? []).map(item => item.id)
    const [byCustomer, byAccount] = await Promise.all([
      customerIds.length ? admin.from('construction_records').select('id').in('customer_id', customerIds) : null,
      accountIds.length ? admin.from('construction_records').select('id').in('client_account_id', accountIds) : null,
    ])
    if (byCustomer?.error || byAccount?.error) {
      throw createError({ statusCode: 500, statusMessage: 'Construction search could not be completed' })
    }
    matches = [...new Set([
      ...(units.data ?? []).map(item => item.id),
      ...(byCustomer?.data ?? []).map(item => item.id),
      ...(byAccount?.data ?? []).map(item => item.id),
    ])]
  }

  let filteredByMilestone: string[] | undefined
  if (milestone) {
    const { data, error } = await admin.from('construction_milestones')
      .select('construction_id')
      .or('name.ilike.%' + milestone + '%,status.eq.' + milestone)
    if (error) throw createError({ statusCode: 500, statusMessage: 'Construction milestone filter failed' })
    filteredByMilestone = [...new Set((data ?? []).map(item => item.construction_id))]
  }

  let records = admin.from('construction_records')
    .select(`id,transaction_id,customer_id,client_account_id,project_id,advisor_id,property_type,property_unit,current_milestone_id,
      tracking_type,status,assigned_officer_id,commencement_date,expected_completion_date,overall_progress,created_at,updated_at,
      property_projects(name,location),client_accounts(account_number),customers(full_name),
      advisor:profiles!construction_records_advisor_id_fkey(first_name,last_name),
      assigned_officer:profiles!construction_records_assigned_officer_id_fkey(first_name,last_name),
      construction_milestones(id,name,sequence,status,progress,planned_completion)`, { count: 'exact' })
  if (ctx.role === 'ia') records = records.eq('advisor_id', ctx.userId)
  if (status && !['overdue','active','newly_activated'].includes(status)) records = records.eq('status', status)
  if (status === 'active') records = records.in('status',['in_progress','delayed','on_hold'])
  if (status === 'newly_activated') records = records.gte('created_at',new Date(Date.now()-7*24*60*60*1000).toISOString())
  if (project) records = records.eq('project_id', project)
  if (officer) records = records.eq('assigned_officer_id', officer)
  if (from) records = records.gte('commencement_date', from)
  if (to) records = records.lte('expected_completion_date', to)
  if (matches) records = matches.length ? records.in('id', matches) : records.eq('id', '00000000-0000-0000-0000-000000000000')
  if (filteredByMilestone) {
    records = filteredByMilestone.length
      ? records.in('id', filteredByMilestone)
      : records.eq('id', '00000000-0000-0000-0000-000000000000')
  }
  if (status === 'overdue') {
    const [{ data:late,error:lateError },{ data:delayed,error:delayedError }] = await Promise.all([
      admin.from('construction_milestones').select('construction_id')
        .lt('planned_completion',new Date().toISOString().slice(0,10))
        .not('status','in','(completed,not_applicable)'),
      admin.from('construction_records').select('id').eq('status','delayed'),
    ])
    if (lateError || delayedError) throw createError({ statusCode:500,statusMessage:'Overdue construction records could not be loaded' })
    const ids = [...new Set([...(late ?? []).map(item => item.construction_id),...(delayed ?? []).map(item => item.id)])]
    records = ids.length ? records.in('id',ids) : records.eq('id','00000000-0000-0000-0000-000000000000')
  }
  const [result, summary] = await Promise.all([
    records.order('updated_at', { ascending: false }).order('id')
      .range((page - 1) * 20, page * 20 - 1),
    client.rpc('erp_construction_summary'),
  ])
  if (result.error || summary.error) {
    throw createError({ statusCode: 500, statusMessage: 'Construction records could not be loaded' })
  }
  return { records: result.data ?? [], total: result.count ?? 0, page, metrics:summary.data }
})
