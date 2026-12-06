import type { ProspectPortalContact } from '../../../utils/prospect-portal'

export default defineEventHandler(async (event) => {
  const { ctx, sale, client } = await requireSale(event)
  if (ctx.role !== 'ia') throw createError({ statusCode: 403, statusMessage: 'Only the assigned advisor can send portal access' })
  const { data, error } = await client.rpc('erp_prospect_portal_contact', { target: sale.id })
  if (error || !data) throw createError({ statusCode: 404, statusMessage: 'Client portal contact unavailable' })
  return { portal: await sendProspectPortalEmail(event, data as ProspectPortalContact) }
})
