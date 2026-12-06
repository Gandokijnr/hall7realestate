import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const staff = await requireStaff(event)
  const id = z.uuid().safeParse(getRouterParam(event,'id'))
  const input = z.object({ through:z.iso.datetime({ offset:true }) }).safeParse(await readBody(event))
  if (!id.success || !input.success) throw createError({ statusCode:400,statusMessage:'Invalid read receipt' })
  const client = await getUserClient(event)
  const { error } = await client.from('notifications').update({ is_read:true }).eq('user_id',staff.userId)
    .eq('entity','internal_memo').eq('entity_id',id.data).eq('is_read',false).lte('created_at',input.data.through)
  if (error) throw createError({ statusCode:500,statusMessage:'Could not mark memos as read' })
  return { ok:true }
})
