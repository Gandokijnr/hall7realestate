/**
 * GET /api/prospects — list prospects scoped to caller's role.
 * IA: own prospects. Other staff: all prospects. Query params:
 * status, search (reference/customer name), page, pageSize.
 */
export default defineEventHandler(async (event) => {
  const ctx = await requireStaff(event)
  const supabase = await getUserClient(event)
  const query = getQuery(event)
  const page = Math.max(1, Number(query.page) || 1)
  const pageSize = Math.min(50, Math.max(5, Number(query.pageSize) || 20))
  const search = typeof query.search === 'string' ? query.search.trim() : ''

  let req = supabase
    .from('prospects')
    .select(
      `id, reference_number, status, created_at, standard_price, proposed_amount, price_accepted,
       negotiation_required, interested_unit, payment_arrangement,
       customers(full_name, phone, email),
       property_projects(name, location),
       profiles(first_name, last_name)`,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1)

  if (ctx.role === 'ia') req = req.eq('advisor_id', ctx.userId)
  if (typeof query.status === 'string' && query.status) req = req.eq('status', query.status)
  if (search) req = req.or(`reference_number.ilike.%${search}%,customers.full_name.ilike.%${search}%`)

  const { data, error, count } = await req
  if (error) throw createError({ statusCode: 400, statusMessage: error.message })
  return { items: data ?? [], total: count ?? 0, page, pageSize }
})
