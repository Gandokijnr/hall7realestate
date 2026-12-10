import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const ctx = await requireRole(event,'super_admin','coo','director')
  const constructionId = z.uuid().safeParse(getRouterParam(event,'id'))
  const input = z.object({ body:z.string().trim().min(1).max(3000) }).safeParse(await readBody(event))
  if (!constructionId.success || !input.success) {
    throw createError({ statusCode:400,statusMessage:'Enter a management remark under 3000 characters' })
  }
  const admin = adminClient(event)
  const { data:record,error:recordError } = await admin.from('construction_records')
    .select('id').eq('id',constructionId.data).maybeSingle()
  if (recordError) throw createError({ statusCode:500,statusMessage:'Construction record could not be loaded' })
  if (!record) throw createError({ statusCode:404,statusMessage:'Construction record not found' })
  const { data:saved,error } = await admin.from('construction_management_remarks').insert({
    construction_id:constructionId.data,body:input.data.body,created_by:ctx.userId,
  }).select('id').single()
  if (error || !saved) throw createError({ statusCode:500,statusMessage:'Management remark could not be saved' })
  await audit(event,'construction_management_remark_added','construction_management_remark',saved.id,ctx,null,
    { construction_id:constructionId.data,body:input.data.body })
  return { id:saved.id }
})
