import { z } from 'zod'

const bodySchema = z.object({ milestoneId:z.uuid() })

export default defineEventHandler(async (event) => {
  const ctx = await requireRole(event,'project_officer')
  const id = z.uuid().safeParse(getRouterParam(event,'id'))
  const body = bodySchema.safeParse(await readBody(event))
  if (!id.success || !body.success) throw createError({ statusCode:400,statusMessage:'Select a valid project stage' })

  const admin = adminClient(event)
  const { data:record,error:recordError } = await admin.from('construction_records')
    .select('id,current_milestone_id').eq('id',id.data).maybeSingle()
  if (recordError) throw createError({ statusCode:500,statusMessage:'Paid prospect could not be loaded' })
  if (!record) throw createError({ statusCode:404,statusMessage:'Paid prospect not found' })

  const { data:stage,error:stageError } = await admin.from('construction_milestones')
    .select('id,name').eq('id',body.data.milestoneId).eq('construction_id',id.data).maybeSingle()
  if (stageError) throw createError({ statusCode:500,statusMessage:'Project stage could not be verified' })
  if (!stage) throw createError({ statusCode:400,statusMessage:'Choose a stage listed for this prospect' })
  if (record.current_milestone_id === stage.id) return { ok:true }

  const { data:updated,error } = await admin.from('construction_records').update({
    current_milestone_id:stage.id,last_updated_by:ctx.userId,updated_at:new Date().toISOString(),
  }).eq('id',id.data).select('id').single()
  if (error || !updated) throw createError({ statusCode:500,statusMessage:'Project stage could not be updated' })
  await audit(event,'construction_current_stage_updated','construction_record',id.data,ctx,record,{
    current_milestone_id:stage.id,current_stage:stage.name,
  },'Project Department updated the current project stage.')
  return { ok:true }
})
