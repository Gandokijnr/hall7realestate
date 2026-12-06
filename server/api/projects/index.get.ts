import { createClient } from '@supabase/supabase-js'

export default defineEventHandler(async (event) => {
  const { public: config } = useRuntimeConfig(event)
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    throw createError({ statusCode: 503, statusMessage: 'The project catalogue is unavailable' })
  }
  const client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await client.from('property_projects')
    .select('id,name,location,category,description,standard_price,property_types,image_url')
    .eq('status', 'active').order('name').limit(30)
  if (error) throw createError({ statusCode: 503, statusMessage: 'The project catalogue is unavailable' })
  return { projects: data.map(project => ({
    id: String(project.id),
    name: String(project.name),
    location: String(project.location),
    category: String(project.category),
    description: project.description == null ? null : String(project.description),
    standard_price: Number(project.standard_price),
    property_types: project.property_types as string[],
    image_url: project.image_url == null ? null : String(project.image_url),
  })) }
})
