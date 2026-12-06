import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const ctx = await requireRole(event,'ia')
  const id = z.uuid().safeParse(getRouterParam(event,'id'))
  if (!id.success) throw createError({ statusCode:400 })
  const client = await getUserClient(event)
  const { data,error } = await client.from('customer_enquiries').select('contact_name,contact_phone,project_id')
    .eq('id',id.data).eq('assigned_advisor_id',ctx.userId).eq('status','assigned').maybeSingle()
  if (error) throw createError({ statusCode:500, statusMessage:'Enquiry could not be loaded' })
  if (!data) throw createError({ statusCode:404, statusMessage:'Enquiry not found' })
  return data
})
