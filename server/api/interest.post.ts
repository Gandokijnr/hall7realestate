import { z } from 'zod'
import { projectIdSchema } from '../utils/project-schema'

const details = {
  name: z.string().trim().min(2).max(150),
  phone: z.string().max(25).transform(value => value.replace(/[^0-9+]/g, '')).pipe(z.string().regex(/^\+?[0-9]{7,18}$/)),
  project: projectIdSchema,
  message: z.string().trim().max(2000).optional(),
}
const schema = z.discriminatedUnion('kind', [
  z.object({ ...details, kind: z.literal('enquiry') }),
  z.object({ ...details, kind: z.literal('inspection'), date: z.iso.date(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }),
])

export default defineEventHandler(async (event) => {
  const input = schema.safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Check the project and contact details' })
  const details = input.data
  const fromPortal = getQuery(event).portal === 'inspection'
  if (fromPortal && details.kind !== 'inspection') throw createError({ statusCode:400 })
  const ctx = fromPortal ? await requireRole(event,'customer') : await getStaffContext(event)
  if (ctx?.role === 'customer' && details.kind === 'inspection') {
    const { error } = await (await getUserClient(event)).rpc('erp_link_customer')
    if (error) throw createError({ statusCode:500,statusMessage:'Customer account could not be linked' })
  }
  const client = adminClient(event)
  const { data, error } = await client.rpc('erp_public_interest', {
    kind: details.kind, project: details.project, contact_name: details.name, contact_phone: details.phone,
    message: details.message ?? null, actor: ctx?.userId ?? null,
    inspection_date: details.kind === 'inspection' ? details.date : null,
    inspection_time: details.kind === 'inspection' ? details.time : null,
  })
  if (error) throw createError({ statusCode: 400, statusMessage: 'The request could not be submitted' })
  return { ok: true, id: data }
})
