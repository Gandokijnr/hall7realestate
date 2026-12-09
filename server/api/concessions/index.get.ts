import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const ctx = await requireStaff(event)
  const query = z.object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  }).safeParse(getQuery(event))
  if (!query.success) throw createError({ statusCode:400, statusMessage:'Invalid concession filter' })
  const { page,pageSize } = query.data
  const client = await getUserClient(event)
  const admin = adminClient(event)
  let approvedCustomerIds: string[] | undefined
  if (ctx.role === 'finance_officer') {
    const { data: grants, error: grantError } = await admin
      .from('finance_client_access_requests')
      .select('customer_id')
      .eq('requested_by', ctx.userId)
      .eq('status', 'approved')
      .gt('expires_at', new Date().toISOString())
    if (grantError) throw createError({ statusCode:500, statusMessage:'Could not load concessions' })
    approvedCustomerIds = (grants ?? []).map(grant => grant.customer_id)
    if (!approvedCustomerIds.length) return { items:[],total:0,page,pageSize }
  }
  let salesQuery = client.from('property_transactions')
    .select('id,reference_number,concession_status,created_at',{ count:'exact' })
    .not('concession_status','is',null)
  if (approvedCustomerIds) salesQuery = salesQuery.in('customer_id', approvedCustomerIds)
  const { data:sales,error,count } = await salesQuery
    .order('created_at',{ ascending:false }).order('id')
    .range((page-1)*pageSize,page*pageSize-1)
  if (error) throw createError({ statusCode:500, statusMessage:'Could not load concessions' })
  if (!sales.length) return { items:[],total:count ?? 0,page,pageSize }
  const { data, error:detailError } = await admin.from('concession_requests')
    .select('id,transaction_id,status,proposed_amount,counteroffer_amount,approved_amount,discount_amount,discount_percent,reason,updated_at')
    .in('transaction_id',sales.map(sale => sale.id)).order('created_at', { ascending:false }).order('id', { ascending:false })
  if (detailError) throw createError({ statusCode:500, statusMessage:'Could not load concessions' })
  const details = new Map([...data].reverse().map(item => [item.transaction_id,item]))
  return { items:sales.flatMap(sale => {
    const item = details.get(sale.id)
    return item ? [{ ...item, reference_number:sale.reference_number }] : []
  }),total:count ?? 0,page,pageSize }
})
