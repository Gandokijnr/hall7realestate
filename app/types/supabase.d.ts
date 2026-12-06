import type { Database } from './database.generated'

declare module '#app' {
  interface NuxtApp {
    $supabase: import('@supabase/supabase-js').SupabaseClient<Database>
  }
}

export {}
