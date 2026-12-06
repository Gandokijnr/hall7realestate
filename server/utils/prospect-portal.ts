import { createClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'

export type ProspectPortalContact = {
  email: string | null
  fullName: string
  phone: string
  status: 'existing' | 'invite' | 'unavailable'
}

export async function sendProspectPortalEmail(event: H3Event, contact: ProspectPortalContact) {
  if (contact.status === 'existing') return 'existing'
  if (contact.status !== 'invite' || !contact.email) return 'failed'

  const config = useRuntimeConfig(event)
  const client = createClient(config.public.supabaseUrl, config.public.supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false, flowType: 'implicit' },
  })
  const name = contact.fullName.trim().split(/\s+/)
  const redirect = new URL('/auth/confirm?portal=setup', getRequestURL(event).origin)
  try {
    const { error } = await client.auth.signInWithOtp({
      email: contact.email,
      options: {
        emailRedirectTo: redirect.href,
        data: { first_name: name[0], last_name: name.slice(1).join(' '), phone: contact.phone },
      },
    })
    return error ? 'failed' : 'sent'
  } catch {
    return 'failed'
  }
}
