import { z } from 'zod'

const requestSchema = z.object({
  assignedOfficerId: z.uuid().nullable(),
  commencementDate: z.iso.date().nullable(),
  expectedCompletionDate: z.iso.date().nullable(),
  status: z.enum([
    'awaiting_commencement', 'in_progress', 'delayed', 'on_hold',
    'construction_completed', 'awaiting_handover', 'handed_over', 'not_applicable',
  ]),
  reason: z.string().trim().max(2000).optional(),
})

export default defineEventHandler(async (event) => {
  const ctx = await requireRole(event, 'super_admin')
  const id = z.uuid().safeParse(getRouterParam(event, 'id'))
  const input = requestSchema.safeParse(await readBody(event))
  if (!id.success || !input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid construction update' })
  const { assignedOfficerId, commencementDate, expectedCompletionDate, status, reason } = input.data
  const cleanReason = reason?.trim() ?? ''
  if (commencementDate && expectedCompletionDate && expectedCompletionDate < commencementDate) {
    throw createError({ statusCode: 400, statusMessage: 'Expected completion must follow commencement' })
  }
  if (status === 'delayed' && !cleanReason) {
    throw createError({ statusCode: 400, statusMessage: 'Enter a reason for the delay' })
  }
  if (status === 'handed_over' && !cleanReason) {
    throw createError({ statusCode: 400, statusMessage: 'Add a handover confirmation note' })
  }

  const admin = adminClient(event)
  const { data: before, error: readError } = await admin.from('construction_records')
    .select('id,status,assigned_officer_id,commencement_date,expected_completion_date,overall_progress,handed_over_at')
    .eq('id', id.data).maybeSingle()
  if (readError) throw createError({ statusCode: 500, statusMessage: 'Construction record could not be loaded' })
  if (!before) throw createError({ statusCode: 404, statusMessage: 'Construction record not found' })
  if (status === 'awaiting_handover' && before.status !== 'construction_completed' && before.status !== 'awaiting_handover') {
    throw createError({ statusCode: 409, statusMessage: 'Complete construction milestones before scheduling handover' })
  }
  if (status === 'handed_over' && !['construction_completed', 'awaiting_handover', 'handed_over'].includes(before.status)) {
    throw createError({ statusCode: 409, statusMessage: 'Construction must be completed before handover' })
  }
  if (status === 'construction_completed' && before.status !== 'construction_completed') {
    throw createError({ statusCode:409,statusMessage:'Complete the construction milestones to finish construction' })
  }
  if (status === 'not_applicable' && before.status !== 'not_applicable') {
    throw createError({ statusCode:409,statusMessage:'Construction applicability cannot be changed here' })
  }
  if (before.status === 'handed_over' && status !== 'handed_over') {
    throw createError({ statusCode:409,statusMessage:'A handed-over property cannot return to an earlier status' })
  }
  if (assignedOfficerId) {
    const { data: officer, error } = await admin.from('profiles').select('id')
      .eq('id', assignedOfficerId).eq('system_role', 'project_officer').eq('status', 'active').maybeSingle()
    if (error) throw createError({ statusCode: 500, statusMessage: 'Project officer could not be verified' })
    if (!officer) throw createError({ statusCode: 400, statusMessage: 'Choose an active Project Officer' })
  }

  const nextStatus = status === 'handed_over' ? 'handed_over'
    : status === 'awaiting_handover' ? 'awaiting_handover'
      : before.status === 'construction_completed' && ['awaiting_commencement', 'in_progress', 'delayed', 'on_hold'].includes(status)
        ? before.status : status
  const { data: updated, error } = await admin.from('construction_records').update({
    assigned_officer_id: assignedOfficerId,
    commencement_date: commencementDate,
    expected_completion_date: expectedCompletionDate,
    status: nextStatus,
    handed_over_at: nextStatus === 'handed_over' ? before.handed_over_at ?? new Date().toISOString() : null,
    last_updated_by: ctx.userId,
    updated_at: new Date().toISOString(),
  }).eq('id', id.data).select('id').single()
  if (error || !updated) throw createError({ statusCode: 500, statusMessage: 'Construction record could not be updated' })
  await audit(event, 'construction_record_updated', 'construction_record', id.data, ctx, before, {
    assigned_officer_id: assignedOfficerId, commencement_date: commencementDate,
    expected_completion_date: expectedCompletionDate, status: nextStatus,
  }, cleanReason)

  if (before.status !== nextStatus && ['in_progress', 'delayed', 'awaiting_handover'].includes(nextStatus)) {
    const { data:record,error:recordError } = await admin.from('construction_records')
      .select('advisor_id,customer_id').eq('id',id.data).single()
    if (recordError) throw createError({ statusCode:500,statusMessage:'Construction notifications could not be prepared' })
    const [{ data:staff,error:staffError },{ data:customer,error:customerError }] = await Promise.all([
      admin.from('profiles').select('id').eq('status','active').in('system_role',['admin_officer','coo']),
      admin.from('customers').select('profile_id').eq('id',record.customer_id).maybeSingle(),
    ])
    if (staffError || customerError) throw createError({ statusCode:500,statusMessage:'Construction notifications could not be prepared' })
    const clientUpdate = nextStatus === 'in_progress' || nextStatus === 'awaiting_handover'
    const userIds = [...new Set([record.advisor_id,...(staff ?? []).map(item=>item.id),
      ...(clientUpdate && customer?.profile_id ? [customer.profile_id] : [])])]
    const { data:profiles,error:profileError } = await admin.from('profiles').select('id,system_role').in('id',userIds)
    if (profileError) throw createError({ statusCode:500,statusMessage:'Construction notifications could not be prepared' })
    const title = nextStatus === 'in_progress' ? 'Construction commenced'
      : nextStatus === 'delayed' ? 'Construction delay reported' : 'Property ready for handover'
    const { error:notificationError } = await admin.from('notifications').insert((profiles ?? []).map(profile=>({
      user_id:profile.id,title,body:'Construction status updated to ' + nextStatus.replaceAll('_',' ') + '.',
      link:profile.system_role==='customer' ? '/portal/progress/'+id.data : '/dashboard/construction/'+id.data,
      entity:'construction_record',entity_id:id.data,
    })))
    if (notificationError) throw createError({ statusCode:500,statusMessage:'Construction notifications could not be created' })
  }

  if (nextStatus === 'handed_over' && before.status !== 'handed_over') {
    const { data:record, error:recordError } = await admin.from('construction_records')
      .select('advisor_id,customer_id')
      .eq('id', id.data).single()
    if (recordError) throw createError({ statusCode: 500, statusMessage: 'Handover notifications could not be prepared' })
    const { data: customer, error: customerError } = await admin.from('customers')
      .select('profile_id').eq('id', record.customer_id).maybeSingle()
    if (customerError) throw createError({ statusCode: 500, statusMessage: 'Handover notifications could not be prepared' })
    const recipients = await admin.from('profiles').select('id')
      .eq('status', 'active').in('system_role', ['admin_officer', 'coo'])
    if (recipients.error) throw createError({ statusCode: 500, statusMessage: 'Handover notifications could not be prepared' })
    const userIds = [...new Set([record.advisor_id, customer?.profile_id, ...(recipients.data ?? []).map(item => item.id)].filter(Boolean))]
    if (userIds.length) {
      const { data:profiles,error:profileError } = await admin.from('profiles').select('id,system_role').in('id',userIds)
      if (profileError) throw createError({ statusCode:500,statusMessage:'Handover notifications could not be prepared' })
      const { error: notificationError } = await admin.from('notifications').insert((profiles ?? []).map(profile => ({
        user_id: profile.id,
        title: 'Property handover completed',
        body: 'Construction has been marked as handed over.',
        link: profile.system_role === 'customer' ? '/portal/progress/' + id.data : '/dashboard/construction/' + id.data,
        entity: 'construction_record',
        entity_id: id.data,
      })))
      if (notificationError) throw createError({ statusCode: 500, statusMessage: 'Handover notifications could not be created' })
    }
  }
  return { ok: true }
})
