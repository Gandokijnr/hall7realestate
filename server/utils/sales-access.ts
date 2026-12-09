import type { H3Event } from 'h3'
import { z } from 'zod'
import type { StaffContext } from './auth'

export const paymentEvidenceRoles = ['customer','ia','hod','admin_officer','finance_officer','coo','director','legal_officer']

const financeAgreementSnapshotKeys = new Set([
  'transaction',
  'customer',
  'project',
  'price',
  'initial_deposit',
  'paid',
  'balance',
  'outstanding_balance',
  'arrangement',
])

export const financeActivityActions = new Set([
  'payment_submit',
  'payment_verify',
  'payment_reject',
  'agreement_submit',
  'agreement_admin_sign',
  'agreement_admin_return',
  'agreement_finance_sign',
  'agreement_finance_return',
])

export function filterAgreementSnapshotForFinance(snapshot: Record<string, unknown> | null | undefined) {
  if (!snapshot || typeof snapshot !== 'object') return snapshot ?? undefined
  return Object.fromEntries(
    Object.entries(snapshot).filter(([key]) => financeAgreementSnapshotKeys.has(key)),
  )
}

export async function getFinanceClientAccess(event: H3Event, customerId: string, userId: string) {
  const { data, error } = await adminClient(event)
    .from('finance_client_access_requests')
    .select('id,status,reason,review_remarks,created_at,reviewed_at,expires_at')
    .eq('customer_id', customerId)
    .eq('requested_by', userId)
    .order('created_at', { ascending: false })
    .limit(5)
  if (error) throw createError({ statusCode: 500, statusMessage: 'Client access state could not be verified' })
  const rows = data ?? []
  const now = Date.now()
  const active = rows.find(row => row.status === 'approved' && row.expires_at && Date.parse(row.expires_at) > now)
  const latest = rows[0] ?? null
  return {
    hasFullAccess: !!active,
    expiresAt: active?.expires_at ?? null,
    latestRequest: latest ? {
      id: latest.id,
      status: latest.status as 'pending' | 'approved' | 'rejected' | 'revoked',
      reason: latest.reason,
      reviewRemarks: latest.review_remarks,
      createdAt: latest.created_at,
      reviewedAt: latest.reviewed_at,
      expiresAt: latest.expires_at,
    } : null,
  }
}

export async function hasFinanceClientAccess(event: H3Event, ctx: StaffContext, customerId: string): Promise<boolean> {
  if (ctx.role !== 'finance_officer') return true
  const { hasFullAccess } = await getFinanceClientAccess(event, customerId, ctx.userId)
  return hasFullAccess
}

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
