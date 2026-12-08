import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const ctx = await requireRole(event,'ia')
  const input = z.union([z.object({ source:z.uuid() }),z.object({ email:z.email().trim().toLowerCase() })]).safeParse(getQuery(event))
  if (!input.success) throw createError({ statusCode:400,statusMessage:'Enter a valid client email' })

  const client = await getUserClient(event)
  const admin = adminClient(event)
  let sales = client.from('property_transactions').select('id,customer_id').eq('advisor_id',ctx.userId)
  if ('source' in input.data) {
    sales = sales.eq('id',input.data.source)
  } else {
    const { data, error } = await admin.from('customers').select('id').eq('email',input.data.email).maybeSingle()
    if (error) throw createError({ statusCode:500,statusMessage:'Client lookup failed' })
    if (!data) throw createError({ statusCode:404,statusMessage:'No matching client in your transactions' })
    sales = sales.eq('customer_id',data.id)
  }

  const { data:sale, error } = await sales.order('created_at',{ ascending:false }).order('id').limit(1).maybeSingle()
  if (error) throw createError({ statusCode:500,statusMessage:'Client lookup failed' })
  if (!sale) throw createError({ statusCode:404,statusMessage:'No matching client in your transactions' })
  const { data:contact, error:contactError } = await admin.from('customers').select('full_name,email,phone')
    .eq('id',sale.customer_id).maybeSingle()
  if (contactError) throw createError({ statusCode:500,statusMessage:'Client lookup failed' })
  if (!contact?.email) throw createError({ statusCode:404,statusMessage:'No client email is available for this transaction' })
  return { source:sale.id, fullName:contact.full_name, email:contact.email, phone:contact.phone }
})
