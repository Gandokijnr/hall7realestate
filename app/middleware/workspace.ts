import { homeForRole } from '~/utils/roles'

export default defineNuxtRouteMiddleware(async (to) => {
  const auth = useAuthStore()
  const supabase = useNuxtApp().$supabase
  if (import.meta.server) useResponseHeader('Cache-Control').value = 'private, no-store'
  if (!supabase) return navigateTo('/login')
  if (import.meta.server) {
    await auth.loadProfile(supabase)
  } else {
    // getSession reads the local session for a valid token. Validate a new
    // identity before rendering, and refresh a known profile off the click path.
    const { data, error } = await supabase.auth.getSession()
    const userId = data.session?.user.id
    if (error || !userId) return navigateTo('/login')
    if (auth.profile?.id === userId) {
      void auth.refreshProfile(supabase, userId)
    } else {
      await auth.loadProfile(supabase)
    }
  }
  if (!auth.profile) return navigateTo('/login')
  if (to.path === '/dashboard' || (to.path.startsWith('/dashboard') && !auth.isStaff)) {
    return navigateTo(homeForRole(auth.role))
  }
})
