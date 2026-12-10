import { z } from 'zod'

const bodySchema = z.object({
  propertyType:z.string().trim().regex(/^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,49}$/),
  milestones:z.array(z.object({
    name:z.string().trim().min(1).max(100),
    description:z.string().trim().max(1000).default(''),
    weight:z.number().min(0).max(100),
  })).min(1).max(20),
})

export default defineEventHandler(async (event) => {
  await requireRole(event,'super_admin')
  const input = bodySchema.safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode:400,statusMessage:'Check the milestone template values' })
  const uniqueNames = new Set(input.data.milestones.map(item => item.name.toLowerCase()))
  const weight = input.data.milestones.reduce((total,item) => total + item.weight,0)
  if (uniqueNames.size !== input.data.milestones.length || Math.abs(weight-100) > 0.001) {
    throw createError({ statusCode:400,statusMessage:'Use unique milestone names with weights totalling 100 percent' })
  }
  const client = await getUserClient(event)
  const { error } = await client.rpc('erp_save_construction_milestone_template',{
    target_property_type:input.data.propertyType.toLowerCase(),
    milestone_templates:input.data.milestones.map((item,index) => ({
      sequence:index+1,name:item.name,description:item.description,weight:item.weight,
    })),
  })
  if (error) throw createError({ statusCode:error.code==='42501'?403:400,statusMessage:'Milestone template could not be saved' })
  return { ok:true }
})
