import { z } from 'zod'

const dailySchema = z.object({
  kind: z.literal('daily'),
  reportDate: z.iso.date(),
  milestoneId: z.uuid().nullable().optional(),
  activities: z.string().trim().max(4000).default(''),
  workCompleted: z.string().trim().max(4000).default(''),
  materialsUsed: z.string().trim().max(2000).default(''),
  observations: z.string().trim().max(3000).default(''),
  challenges: z.string().trim().max(3000).default(''),
  nextActivities: z.string().trim().max(3000).default(''),
  submit: z.boolean().default(false),
})
const weeklySchema = z.object({
  kind: z.literal('weekly'),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  previousProgress: z.number().min(0).max(100),
  currentProgress: z.number().min(0).max(100),
  activitiesCompleted: z.string().trim().max(4000).default(''),
  currentStage: z.string().trim().max(150).default(''),
  challenges: z.string().trim().max(3000).default(''),
  nextActivities: z.string().trim().max(3000).default(''),
  managementRemarks: z.string().trim().max(3000).default(''),
  clientSummary: z.string().trim().max(3000).nullable().optional(),
  publish: z.boolean().default(false),
})

export default defineEventHandler(async (event) => {
  const ctx = await requireRole(event, 'super_admin')
  const id = z.uuid().safeParse(getRouterParam(event, 'id'))
  const body = await readBody(event)
  const parsed = z.discriminatedUnion('kind',[dailySchema,weeklySchema]).safeParse(body)
  if (!id.success || !parsed.success) {
    throw createError({ statusCode: 400, statusMessage: 'Check the construction report details' })
  }
  const admin = adminClient(event)
  const { data:record, error:recordError } = await admin.from('construction_records')
    .select('id,advisor_id,customer_id,client_accounts(account_number)')
    .eq('id', id.data).maybeSingle()
  if (recordError) throw createError({ statusCode: 500, statusMessage: 'Construction record could not be loaded' })
  if (!record) throw createError({ statusCode: 404, statusMessage: 'Construction record not found' })

  let reportId: string
  let wasPublished = false
  if (parsed.data.kind === 'daily') {
    const report = parsed.data
    const status = report.submit ? 'submitted' : 'draft'
    const { data:existing, error:existingError } = await admin.from('construction_daily_reports')
      .select('id,status,submitted_at').eq('construction_id', id.data).eq('report_date', report.reportDate)
      .eq('submitted_by', ctx.userId).maybeSingle()
    if (existingError) throw createError({ statusCode: 500, statusMessage: 'Daily report could not be loaded' })
    if (existing?.status === 'submitted' && !report.submit) {
      throw createError({ statusCode:409,statusMessage:'A submitted daily report cannot be returned to draft' })
    }
    const { data:saved,error } = await admin.from('construction_daily_reports').upsert({
      construction_id:id.data, report_date:report.reportDate, milestone_id:report.milestoneId ?? null,
      activities:report.activities, work_completed:report.workCompleted, materials_used:report.materialsUsed,
      observations:report.observations, challenges:report.challenges, next_activities:report.nextActivities,
      status, submitted_by:ctx.userId,
      submitted_at:status === 'submitted' ? existing?.submitted_at ?? new Date().toISOString() : null,
      updated_at:new Date().toISOString(),
    }, { onConflict:'construction_id,report_date,submitted_by' }).select('id').single()
    if (error || !saved) throw createError({ statusCode:500,statusMessage:'Daily report could not be saved' })
    reportId = saved.id
    wasPublished = existing?.status === 'submitted'
    await audit(event, 'construction_daily_report_saved', 'construction_daily_report', reportId, ctx, existing,
      { reportDate:report.reportDate,status }, 'Daily site report')
    if (status === 'submitted' && !wasPublished) {
      await notifyInternalReportRecipients(admin, record, id.data, 'Daily construction report submitted')
    }
  } else {
    const report = parsed.data
    if (report.periodEnd < report.periodStart) {
      throw createError({ statusCode:400,statusMessage:'The reporting period end must follow its start' })
    }
    if (report.publish && !report.clientSummary?.trim()) {
      throw createError({ statusCode:400,statusMessage:'Add a client-friendly summary before publishing' })
    }
    const { data:existing,error:existingError } = await admin.from('construction_weekly_reports')
      .select('id,status').eq('construction_id',id.data).eq('period_start',report.periodStart)
      .eq('period_end',report.periodEnd).maybeSingle()
    if (existingError) throw createError({ statusCode:500,statusMessage:'Weekly report could not be loaded' })
    if (existing?.status === 'published' && !report.publish) {
      throw createError({ statusCode:409,statusMessage:'Published client reports cannot be returned to draft' })
    }
    const status = report.publish ? 'published' : 'submitted'
    const { data:saved,error } = await admin.from('construction_weekly_reports').upsert({
      construction_id:id.data, period_start:report.periodStart, period_end:report.periodEnd,
      previous_progress:report.previousProgress, current_progress:report.currentProgress,
      activities_completed:report.activitiesCompleted, current_stage:report.currentStage,
      challenges:report.challenges, next_activities:report.nextActivities,
      management_remarks:report.managementRemarks, client_summary:report.publish ? report.clientSummary?.trim() : null,
      status, prepared_by:ctx.userId,
      submitted_at:existing?.status === 'submitted' || existing?.status === 'published'
        ? undefined : new Date().toISOString(),
      published_at:report.publish ? new Date().toISOString() : null,
      updated_at:new Date().toISOString(),
    }, { onConflict:'construction_id,period_start,period_end' }).select('id').single()
    if (error || !saved) throw createError({ statusCode:500,statusMessage:'Weekly report could not be saved' })
    reportId = saved.id
    wasPublished = existing?.status === 'published'
    await audit(event, report.publish ? 'construction_weekly_report_published' : 'construction_weekly_report_submitted',
      'construction_weekly_report', reportId, ctx, existing, { status, clientVisible:report.publish }, report.managementRemarks)
    if (report.publish && !wasPublished) {
      await notifyWeeklyReportRecipients(admin, record, id.data, reportId)
    }
  }
  return { ok:true, id:reportId }
})

async function notifyInternalReportRecipients(
  admin: ReturnType<typeof adminClient>,
  record: { advisor_id:string; customer_id:string },
  constructionId:string,
  title:string,
) {
  const [staff,customer] = await Promise.all([
    admin.from('profiles').select('id').eq('status','active').in('system_role',['project_officer','admin_officer','coo']),
    admin.from('customers').select('profile_id').eq('id',record.customer_id).maybeSingle(),
  ])
  if (staff.error || customer.error) throw createError({ statusCode:500,statusMessage:'Report notifications could not be prepared' })
  const userIds = [...new Set([record.advisor_id,...(staff.data ?? []).map(user => user.id)].filter(Boolean))]
  if (!userIds.length) return
  const { error } = await admin.from('notifications').insert(userIds.map(userId => ({
    user_id:userId,title,body:'A new internal construction report is available.',
    link:'/dashboard/construction/' + constructionId,entity:'construction_record',entity_id:constructionId,
  })))
  if (error) throw createError({ statusCode:500,statusMessage:'Report notifications could not be created' })
}

async function notifyWeeklyReportRecipients(
  admin: ReturnType<typeof adminClient>,
  record: { advisor_id:string; customer_id:string },
  constructionId:string,
  reportId:string,
) {
  const [staff,customer] = await Promise.all([
    admin.from('profiles').select('id').eq('status','active').in('system_role',['project_officer','admin_officer','coo']),
    admin.from('customers').select('profile_id').eq('id',record.customer_id).maybeSingle(),
  ])
  if (staff.error || customer.error) throw createError({ statusCode:500,statusMessage:'Report notifications could not be prepared' })
  const userIds = [...new Set([
    record.advisor_id,customer.data?.profile_id,...(staff.data ?? []).map(user => user.id),
  ].filter(Boolean))]
  if (!userIds.length) return
  const { data:profiles,error:profileError } = await admin.from('profiles').select('id,system_role').in('id',userIds)
  if (profileError) throw createError({ statusCode:500,statusMessage:'Report notifications could not be prepared' })
  const { error } = await admin.from('notifications').insert((profiles ?? []).map(profile => ({
    user_id:profile.id,title:'Weekly construction update published',
    body:'A new weekly construction progress update is available.',
    link:profile.system_role==='customer'
      ? '/portal/progress/' + constructionId + '?report=' + reportId
      : '/dashboard/construction/' + constructionId,
    entity:'construction_weekly_report',entity_id:reportId,
  })))
  if (error) throw createError({ statusCode:500,statusMessage:'Report notifications could not be created' })
}
