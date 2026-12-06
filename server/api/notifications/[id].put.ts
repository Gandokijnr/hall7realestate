import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const ctx = await requireAuth(event)
  const id = z.uuid().safeParse(getRouterParam(event,'id'))
  if (!id.success) throw createError({ statusCode:400 })
  const client = await getUserClient(event)
  const { error } = await client.from('notifications').update({ is_read:true }).eq('id',id.data).eq('user_id',ctx.userId)
  if (error) throw createError({ statusCode:500, statusMessage:'Could not mark the notification as read' })
  return { ok:true }
})
