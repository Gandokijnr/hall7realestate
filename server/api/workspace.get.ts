import { z } from 'zod'
import { saleStages } from '~~/shared/sale-stages'
import type { Database } from '~/types/database.generated'

type WorkspaceSale = Pick<Database['public']['Tables']['property_transactions']['Row'],
  'id' | 'reference_number' | 'stage' | 'standard_price' | 'final_price' | 'payment_status' | 'concession_status' | 'created_at'>
  & {
    property_projects: { name:string; location:string } | null
    approved_amount?: number | null
    customer_id?: string
    customers?: { full_name:string } | null
  }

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
  if (ctx.role === 'finance_officer' && stage && !['payment','sales_agreement'].includes(stage)) {
    throw createError({ statusCode:403,statusMessage:'Finance may only filter payment and agreement work queues' })
  }
  const client = await getUserClient(event)
  if (ctx.role === 'customer') {
    const { error } = await client.rpc('erp_link_customer')
    if (error) throw createError({ statusCode: 500, statusMessage: 'Customer account could not be linked' })
  }
  const transactionFields = 'id,reference_number,stage,standard_price,final_price,payment_status,concession_status,created_at,property_projects(name,location)'
  const fields = ctx.role === 'finance_officer'
    ? transactionFields + ',customer_id,approved_amount'
    : transactionFields
  let sales = client.from('property_transactions').select(fields, { count: 'exact' })
  if (counteroffers) sales = sales.in('concession_status', ['pending_director_approval', 'counteroffer_proposed'])
  if (stage) sales = sales.eq('stage', stage)
  if (search) sales = sales.ilike('reference_number', '%' + search + '%')
  let unreadQuery = client.from('notifications').select('id,title,body,link,is_read,created_at')
    .eq('user_id',ctx.userId).eq('is_read',false)
  if (ctx.role === 'customer') unreadQuery = unreadQuery.or('entity.is.null,entity.neq.internal_memo')
  const stageCounts = ctx.role === 'finance_officer' ? Promise.resolve(null) : client.rpc('erp_workspace_counts')
  const [transactions, notifications, counts, metrics, unread] = await Promise.all([
    sales.order('created_at', { ascending: false }).order('id').range((page - 1) * 20, page * 20 - 1)
      .overrideTypes<WorkspaceSale[], { merge:false }>(),
    client.rpc('erp_workspace_notifications'),
    stageCounts,
    ctx.role === 'customer' ? null : client.rpc('erp_operational_metrics'),
    unreadQuery.order('created_at',{ ascending:false }).order('id',{ ascending:false }).limit(8),
  ])
  const latestNotifications = notifications.error?.code === 'PGRST202'
    ? await client.from('notifications').select('id,title,body,link,is_read,created_at').eq('user_id',ctx.userId)
      .order('created_at',{ ascending:false }).limit(8)
    : notifications
  if (transactions.error || latestNotifications.error || counts?.error || metrics?.error) {
    throw createError({ statusCode: 500, statusMessage: 'Workspace could not be loaded' })
  }
  const salesData = transactions.data ?? []
  let financeNames = new Map<string,string>()
  if (ctx.role === 'finance_officer' && salesData.length) {
    const customerIds = [...new Set(salesData.flatMap(sale => sale.customer_id ? [sale.customer_id] : []))]
    if (customerIds.length) {
      const { data:customers,error } = await adminClient(event).from('customers').select('id,full_name').in('id',customerIds)
      if (error) throw createError({ statusCode:500,statusMessage:'Finance workspace identities could not be loaded' })
      financeNames = new Map(customers.map(customer => [customer.id,customer.full_name]))
    }
  }
  const maps = ctx.role === 'customer' && salesData.length
    ? await client.rpc('erp_client_allocation_map_transactions', { transaction_ids:salesData.map(sale => sale.id) })
    : null
  if (maps?.error) throw createError({ statusCode:500, statusMessage:'Allocation map availability could not be loaded' })
  const salesWithMaps = new Set<string>((maps?.data ?? []).map((map: { transaction_id:string }) => map.transaction_id))
  // The notifications RPC can also create missed prospect alerts during this request.
  const recentNotifications: {
    id:string; title:string; body:string | null; link:string | null; is_read:boolean; created_at:string
  }[] = latestNotifications.data ?? []
  const unreadById = new Map([...(unread.data ?? []), ...recentNotifications.filter(item => !item.is_read)]
    .map(item => [item.id,item]))
  const unreadNotifications = [...unreadById.values()]
    .sort((left,right) => Date.parse(right.created_at) - Date.parse(left.created_at) || right.id.localeCompare(left.id))
    .slice(0,8)
  const workspaceSales = ctx.role === 'customer'
    ? salesData.map(sale => ({ ...sale,hasAllocationMap:salesWithMaps.has(sale.id) }))
    : ctx.role === 'finance_officer'
      ? salesData.map(({ customer_id,...sale }) => ({
        ...sale,customers:{ full_name:financeNames.get(customer_id ?? '') ?? '' },
      }))
      : salesData
  return { transactions:workspaceSales,total:transactions.count ?? 0,notifications:recentNotifications,
    unreadNotifications,counts:counts?.data ?? {},metrics:metrics?.data }
})
