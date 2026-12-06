import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const ctx = await requireAuth(event)
  const input = z.object({
    first_name:z.string().trim().min(1).max(80), last_name:z.string().trim().min(1).max(80),
    phone:z.string().trim().regex(/^\+?[0-9 ()-]{7,25}$/),
  }).safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode:400, statusMessage:'Check your contact details' })
  const client = await getUserClient(event)
  const { error } = await client.from('profiles').update(input.data).eq('id',ctx.userId)
  if (error) throw createError({ statusCode:500, statusMessage:'Profile could not be saved' })
  await audit(event,'update_contact','profile',ctx.userId,ctx,null,null)
  return { ok:true }
})
