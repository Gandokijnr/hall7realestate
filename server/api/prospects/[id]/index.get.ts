import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireStaff(event)
  const id = z.uuid().safeParse(getRouterParam(event,'id'))
  if (!id.success) throw createError({ statusCode:400, statusMessage:'Invalid prospect ID' })
  const client = await getUserClient(event)
  const { data:prospect,error } = await client.from('prospects')
    .select('*,customers(full_name,email,phone),property_projects(name,location),property_transactions!property_transactions_prospect_id_fkey(id,reference_number,stage,final_price)')
    .eq('id',id.data).maybeSingle()
  if (error) throw createError({ statusCode:500, statusMessage:'Could not load the prospect' })
  if (!prospect) throw createError({ statusCode:404, statusMessage:'Prospect not found' })
  return { prospect }
})
