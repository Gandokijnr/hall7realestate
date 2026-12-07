import { z } from 'zod'
import { saleStages } from '~~/shared/sale-stages'

const query = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  stage: z.enum(Object.keys(saleStages)).optional(),
  search: z.string().trim().regex(/^[\w-]{0,40}$/).optional(),
  counteroffers: z.literal('true').optional(),
})

export default defineEventHandler(async (event) => {
  const ctx = await requireAuth(event)
  const input = query.safeParse(getQuery(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid transaction filter' })
  const { stage, page, search, counteroffers } = input.data
  if (counteroffers && ctx.role !== 'director') throw createError({ statusCode: 403 })
  const client = await getUserClient(event)
  if (ctx.role === 'customer') {
    const { error } = await client.rpc('erp_link_customer')
    if (error) throw createError({ statusCode: 500, statusMessage: 'Customer account could not be linked' })
  }
  const transactionFields = 'id,reference_number,stage,standard_price,final_price,payment_status,concession_status,created_at,property_projects(name,location)'
  const fields = ctx.role === 'finance_officer'
    ? transactionFields + ',approved_amount,customers(full_name)'
    : transactionFields
  let sales = client.from('property_transactions').select(fields, { count: 'exact' })
  if (counteroffers) sales = sales.in('concession_status', ['pending_director_approval', 'counteroffer_proposed'])
  if (stage) sales = sales.eq('stage', stage)
  if (search) sales = sales.ilike('reference_number', '%' + search + '%')
  const [transactions, notifications, counts, metrics] = await Promise.all([
    sales.order('created_at', { ascending: false }).order('id').range((page - 1) * 20, page * 20 - 1),
    client.rpc('erp_workspace_notifications'),
    client.rpc('erp_workspace_counts'),
    ctx.role === 'customer' ? null : client.rpc('erp_operational_metrics'),
  ])
  const latestNotifications = notifications.error?.code === 'PGRST202'
    ? await client.from('notifications').select('id,title,body,link,is_read,created_at').eq('user_id',ctx.userId)
      .order('created_at',{ ascending:false }).limit(8)
    : notifications
  if (transactions.error || latestNotifications.error || counts.error || metrics?.error) {
    throw createError({ statusCode: 500, statusMessage: 'Workspace could not be loaded' })
  }
  return { transactions: transactions.data, total: transactions.count ?? 0, notifications: latestNotifications.data, counts: counts.data, metrics: metrics?.data }
})
