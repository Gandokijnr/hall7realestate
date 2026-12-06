import type { SupabaseClient } from '@supabase/supabase-js'

export function useSupabase(): SupabaseClient {
  const client = useNuxtApp().$supabase
  if (!client) throw createError({ statusCode: 503, statusMessage: 'Supabase is not configured' })
  return client
}

export function useAuth() {
  return useAuthStore()
}
