import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireStaff(event)
  const query = z.object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  }).safeParse(getQuery(event))
  if (!query.success) throw createError({ statusCode:400, statusMessage:'Invalid concession filter' })
  const { page,pageSize } = query.data
  const client = await getUserClient(event)
  const { data:sales,error,count } = await client.from('property_transactions')
    .select('id,reference_number,concession_status,created_at',{ count:'exact' })
    .not('concession_status','is',null).order('created_at',{ ascending:false }).order('id')
    .range((page-1)*pageSize,page*pageSize-1)
  if (error) throw createError({ statusCode:500, statusMessage:'Could not load concessions' })
  if (!sales.length) return { items:[],total:count ?? 0,page,pageSize }
  const { data, error:detailError } = await adminClient(event).from('concession_requests')
    .select('id,transaction_id,status,proposed_amount,counteroffer_amount,approved_amount,discount_amount,discount_percent,reason,updated_at')
    .in('transaction_id',sales.map(sale => sale.id)).order('created_at', { ascending:false }).order('id', { ascending:false })
  if (detailError) throw createError({ statusCode:500, statusMessage:'Could not load concessions' })
  const details = new Map([...data].reverse().map(item => [item.transaction_id,item]))
  return { items:sales.flatMap(sale => {
    const item = details.get(sale.id)
    return item ? [{ ...item, reference_number:sale.reference_number }] : []
  }),total:count ?? 0,page,pageSize }
})
