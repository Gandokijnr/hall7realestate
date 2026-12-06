import { z } from 'zod'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'super_admin')
  const page = z.coerce.number().int().min(1).max(10000).catch(1).parse(getQuery(event).page)
  const client = await getUserClient(event)
  const [profiles, roles, bank, team] = await Promise.all([
    client.from('profiles').select('id,first_name,last_name,email,system_role', { count: 'exact' })
      .order('created_at', { ascending: false }).order('id').range((page - 1) * 20, page * 20 - 1),
    client.from('roles').select('key,name').order('rank', { ascending: false }),
    client.rpc('erp_offer_bank'),
    client.from('profiles').select('id,first_name,last_name,system_role')
      .eq('status','active').in('system_role',['ia','hod']).order('first_name').order('last_name').order('id'),
  ])
  if (profiles.error || roles.error || bank.error || team.error) throw createError({ statusCode:500,statusMessage:'Users could not be loaded' })
  return { profiles:profiles.data,roles:roles.data,total:profiles.count ?? 0,bank:bank.data,team:team.data }
})
