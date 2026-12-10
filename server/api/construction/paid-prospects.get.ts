import { z } from 'zod'

const querySchema = z.object({
  page:z.coerce.number().int().min(1).max(10000).default(1),
  search:z.string().trim().min(1).max(100).optional(),
})

export default defineEventHandler(async (event) => {
  const ctx = await requireAuth(event)
  const staffRoles = ['project_officer','admin_officer','super_admin','coo','director','ia','hod','finance_officer','legal_officer']
  if (!staffRoles.includes(ctx.role)) {
    throw createError({ statusCode:403,statusMessage:'Paid prospect access forbidden' })
  }
  const input = querySchema.safeParse(getQuery(event))
  if (!input.success) throw createError({ statusCode:400,statusMessage:'Invalid paid prospect search' })
  const admin = adminClient(event)
  let matches: string[] | undefined

  if (input.data.search) {
    const pattern = '%' + input.data.search + '%'
    const [references,projects] = await Promise.all([
      admin.from('property_transactions').select('id').ilike('reference_number',pattern),
      admin.from('property_projects').select('id').ilike('name',pattern),
    ])
    if (references.error || projects.error) {
      throw createError({ statusCode:500,statusMessage:'Paid prospect search could not be completed' })
    }
    const [byReference,byProject] = await Promise.all([
      references.data?.length
        ? admin.from('construction_records').select('id').in('transaction_id',references.data.map(item => item.id))
        : Promise.resolve({ data:[],error:null }),
      projects.data?.length
        ? admin.from('construction_records').select('id').in('project_id',projects.data.map(item => item.id))
        : Promise.resolve({ data:[],error:null }),
    ])
    if (byReference.error || byProject.error) {
      throw createError({ statusCode:500,statusMessage:'Paid prospect search could not be completed' })
    }
    const visibleMatchIds = [
      ...(byReference.data ?? []).map(item => item.id),
      ...(byProject.data ?? []).map(item => item.id),
    ]
    if (ctx.role !== 'finance_officer') {
      const [names,units,types,accounts] = await Promise.all([
        admin.from('customers').select('id').ilike('full_name',pattern),
        admin.from('construction_records').select('id').ilike('property_unit',pattern),
        admin.from('construction_records').select('id').ilike('property_type',pattern),
        admin.from('client_accounts').select('id').ilike('account_number',pattern),
      ])
      if (names.error || units.error || types.error || accounts.error) {
        throw createError({ statusCode:500,statusMessage:'Paid prospect search could not be completed' })
      }
      const [byName,byUnit,byType,byAccount] = await Promise.all([
        names.data?.length
          ? admin.from('construction_records').select('id').in('customer_id',names.data.map(item => item.id))
          : Promise.resolve({ data:[],error:null }),
        Promise.resolve(units),
        Promise.resolve(types),
        accounts.data?.length
          ? admin.from('construction_records').select('id').in('client_account_id',accounts.data.map(item => item.id))
          : Promise.resolve({ data:[],error:null }),
      ])
      if (byName.error || byUnit.error || byType.error || byAccount.error) {
        throw createError({ statusCode:500,statusMessage:'Paid prospect search could not be completed' })
      }
      visibleMatchIds.push(
        ...(byName.data ?? []).map(item => item.id),
        ...(byUnit.data ?? []).map(item => item.id),
        ...(byType.data ?? []).map(item => item.id),
        ...(byAccount.data ?? []).map(item => item.id),
      )
    }
    matches = [...new Set(visibleMatchIds)]
  }

  let query = admin.from('construction_records')
    .select(`id,current_milestone_id,property_type,property_unit,project_id,customer_id,client_account_id,updated_at,
      customers(full_name),client_accounts(account_number),property_transactions(reference_number),
      property_projects(name,location)`,{ count:'exact' })
  if (matches) {
    query = matches.length
      ? query.in('id',matches)
      : query.eq('id','00000000-0000-0000-0000-000000000000')
  }
  const { data:records,error,count } = await query.order('updated_at',{ ascending:false }).order('id')
    .range((input.data.page-1)*20,input.data.page*20-1)
  if (error) throw createError({ statusCode:500,statusMessage:'Paid prospects could not be loaded' })

  const ids = (records ?? []).map(record => record.id)
  const { data:milestones,error:milestoneError } = ids.length
    ? await admin.from('construction_milestones').select('id,construction_id,name,sequence')
      .in('construction_id',ids).order('sequence')
    : { data:[],error:null }
  if (milestoneError) throw createError({ statusCode:500,statusMessage:'Project stages could not be loaded' })
  const stagesByRecord = new Map<string,{id:string;name:string;sequence:number}[]>()
  for (const stage of milestones ?? []) {
    const stages = stagesByRecord.get(stage.construction_id) ?? []
    stages.push({ id:stage.id,name:stage.name,sequence:stage.sequence })
    stagesByRecord.set(stage.construction_id,stages)
  }
  return {
    records:(records ?? []).map(record => {
      const withStages = { ...record,milestones:stagesByRecord.get(record.id) ?? [] }
      if (ctx.role !== 'finance_officer') return withStages
      const { property_type,property_unit,customer_id,client_account_id,customers,client_accounts,...partial } = withStages
      return partial
    }),
    total:count ?? 0,
    page:input.data.page,
  }
})
