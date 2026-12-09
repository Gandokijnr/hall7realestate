import { z } from 'zod'

const querySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'revoked', 'all']).default('all'),
  customerId: z.uuid().optional(),
})

export default defineEventHandler(async (event) => {
  const ctx = await requireRole(event, 'admin_officer', 'finance_officer')
  const parsed = querySchema.safeParse(getQuery(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid access request filter' })
  const { status, customerId } = parsed.data
  const admin = adminClient(event)

  let query = admin
    .from('finance_client_access_requests')
    .select(`
      id,
      customer_id,
      transaction_id,
      requested_by,
      reason,
      status,
      review_remarks,
      reviewed_at,
      expires_at,
      created_at,
      customers(id,full_name),
      property_transactions(id,reference_number,stage,property_projects(name)),
      requester:profiles!finance_client_access_requests_requested_by_fkey(id,first_name,last_name,email),
      reviewer:profiles!finance_client_access_requests_reviewed_by_fkey(id,first_name,last_name)
    `)
    .order('created_at', { ascending: false })
    .limit(50)

  if (ctx.role === 'finance_officer') query = query.eq('requested_by', ctx.userId)
  if (status !== 'all') query = query.eq('status', status)
  if (customerId) query = query.eq('customer_id', customerId)

  const { data, error } = await query
  if (error) {
    console.error('[finance-access] query failed', { code: error.code })
    throw createError({ statusCode: 500, statusMessage: 'Finance access requests could not be loaded' })
  }

  const now = Date.now()
  const requests = (data ?? []).map((row) => {
    const customer = Array.isArray(row.customers) ? row.customers[0] : row.customers
    const tx = Array.isArray(row.property_transactions) ? row.property_transactions[0] : row.property_transactions
    const txProject = tx?.property_projects
      ? (Array.isArray(tx.property_projects) ? tx.property_projects[0] : tx.property_projects)
      : null
    const requester = Array.isArray(row.requester) ? row.requester[0] : row.requester
    const reviewer = Array.isArray(row.reviewer) ? row.reviewer[0] : row.reviewer
    const isActive = row.status === 'approved' && !!row.expires_at && Date.parse(row.expires_at) > now
    return {
      id: row.id,
      customerId: row.customer_id,
      customerName: customer?.full_name ?? 'Client',
      transactionId: row.transaction_id,
      transactionReference: tx?.reference_number ?? null,
      projectName: txProject?.name ?? null,
      reason: row.reason,
      status: row.status as 'pending' | 'approved' | 'rejected' | 'revoked',
      isActive,
      reviewRemarks: row.review_remarks,
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at,
      expiresAt: row.expires_at,
      requesterName: requester ? `${requester.first_name} ${requester.last_name}`.trim() : 'Finance Officer',
      requesterEmail: requester?.email ?? null,
      reviewerName: reviewer ? `${reviewer.first_name} ${reviewer.last_name}`.trim() : null,
    }
  })

  return { requests }
})

