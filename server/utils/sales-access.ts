import type { H3Event } from 'h3'
import { z } from 'zod'

export const paymentEvidenceRoles = ['customer','ia','hod','admin_officer','finance_officer','coo','director','legal_officer']

export async function requireCurrentAllocationMap(event: H3Event, saleId: string, recordId: string) {
  const { data, error } = await adminClient(event).from('property_allocation_maps').select('id,file_path')
    .eq('transaction_id',saleId).order('version',{ ascending:false }).limit(1).maybeSingle()
  if (error) throw createError({ statusCode:500,statusMessage:'Allocation map could not be loaded' })
  if (!data || data.id !== recordId) throw createError({ statusCode:404,statusMessage:'Allocation map not found' })
  return data
}

export async function requireSale(event: H3Event) {
  const ctx = await requireAuth(event)
  const id = z.uuid().safeParse(getRouterParam(event, 'id'))
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid transaction ID' })
  const client = await getUserClient(event)
  if (ctx.role === 'customer') {
    const { error } = await client.rpc('erp_link_customer')
    if (error) throw createError({ statusCode: 500, statusMessage: 'Customer account could not be linked' })
  }
  const { data: sale, error } = await client.from('property_transactions')
    .select('id,reference_number,prospect_id,advisor_id,customer_id,project_id,stage,standard_price,final_price,approved_amount,concession_status,application_status,offer_status,payment_status,agreement_status,documentation_status,created_at,property_projects(name,location)')
    .eq('id', id.data).maybeSingle()
  if (error) throw createError({ statusCode: 500, statusMessage: 'Transaction could not be loaded' })
  if (!sale) throw createError({ statusCode: 404, statusMessage: 'Transaction not found' })
  return { ctx, sale, client }
}
