import { createClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'

export interface StaffContext {
  userId: string
  role: string
}

/**
 * Resolves the caller's identity from the bearer token and returns their
 * system role from the profiles table. Returns null when unauthenticated.
 */
export async function getStaffContext(event: H3Event): Promise<StaffContext | null> {
  const authHeader = getHeader(event, 'authorization')
  if (!authHeader?.startsWith('Bearer ')) return null
  const token = authHeader.slice(7)

  const config = useRuntimeConfig(event)
  if (!config.public.supabaseUrl || !config.public.supabaseAnonKey) {
    throw createError({ statusCode: 503, statusMessage: 'Supabase is not configured' })
  }
  const supabase = await getUserClient(event)

  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user?.email_confirmed_at) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, system_role, status')
    .eq('id', data.user.id)
    .maybeSingle()

  if (!profile || profile.status !== 'active') return null
  return { userId: profile.id, role: profile.system_role }
}

export async function requireStaff(event: H3Event): Promise<StaffContext> {
  const ctx = await requireAuth(event)
  if (!ctx || ctx.role === 'customer') {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }
  return ctx
}

export async function requireAuth(event: H3Event): Promise<StaffContext> {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const ctx = await getStaffContext(event)
  if (!ctx) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  return ctx
}

export async function requireRole(event: H3Event, ...roles: string[]): Promise<StaffContext> {
  const ctx = await requireAuth(event)
  if (!roles.includes(ctx.role)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }
  return ctx
}

/**
 * Creates a Supabase client scoped to the caller's JWT so RLS applies to
 * queries made from server endpoints.
 */
export async function getUserClient(event: H3Event) {
  const authHeader = getHeader(event, 'authorization')!
  const token = authHeader.slice(7)
  const config = useRuntimeConfig(event)
  return createClient(config.public.supabaseUrl, config.public.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export function adminClient(event: H3Event) {
  const config = useRuntimeConfig(event)
  if (!config.public.supabaseUrl || !config.supabaseServiceKey) {
    throw createError({ statusCode: 503, statusMessage: 'Privileged database access is not configured' })
  }
  return createClient(config.public.supabaseUrl, config.supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function audit(
  event: H3Event,
  action: string,
  entity: string,
  entityId: string | null,
  ctx: StaffContext | null,
  oldValue: unknown,
  newValue: unknown,
  remarks?: string,
) {
  const supabase = adminClient(event)
  const { error } = await supabase.from('audit_logs').insert({
    action,
    entity,
    entity_id: entityId,
    user_id: ctx?.userId ?? null,
    user_role: ctx?.role ?? null,
    old_value: oldValue ? JSON.parse(JSON.stringify(oldValue)) : null,
    new_value: newValue ? JSON.parse(JSON.stringify(newValue)) : null,
    remarks: remarks ?? null,
  })
  if (error) throw createError({ statusCode: 500, statusMessage: 'Audit event could not be recorded' })
}
