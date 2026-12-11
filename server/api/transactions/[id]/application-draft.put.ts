import { z } from 'zod'

const text = (limit: number) => z.string().trim().min(1).max(limit)

export default defineEventHandler(async (event) => {
  const { ctx, sale, client } = await requireSale(event)
  if (ctx.role !== 'customer') {
    throw createError({ statusCode: 403, statusMessage: 'Only the client can complete the application' })
  }
  const input = z.object({
    application: z.object({
      address: text(300), idType: text(80), idNumber: text(100), kinName: text(150),
      kinPhone: text(30), kinRelationship: text(100), arrangement: z.string().trim().max(300),
    }),
  }).safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Complete the application details before downloading' })

  const { data, error } = await client.rpc('erp_save_client_application_draft', {
    target: sale.id,
    payload: input.data,
  })
  if (error) {
    throw createError({
      statusCode: error.code === '42501' ? 403 : 409,
      statusMessage: 'Application details could not be saved',
      data: error.message ? { detail: error.message } : undefined,
    })
  }
  return { ok: true, ...data }
})
