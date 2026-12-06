import { defineStore } from 'pinia'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Profile, RoleKey } from '~/utils/roles'

interface AuthState {
  profile: Profile | null
  loading: boolean
  initialised: boolean
  profileCheckedAt: number
  refreshingProfile: boolean
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    profile: null,
    loading: false,
    initialised: false,
    profileCheckedAt: 0,
    refreshingProfile: false,
  }),
  getters: {
    isAuthenticated: (state) => !!state.profile,
    role: (state): RoleKey => state.profile?.system_role ?? 'customer',
    isStaff: (state) => !!state.profile && state.profile.system_role !== 'customer',
    fullName: (state) =>
      state.profile ? `${state.profile.first_name} ${state.profile.last_name}`.trim() : '',
  },
  actions: {
    async loadProfile(supabase: SupabaseClient, cachedUserId?: string) {
      const { data: userData, error: authError } = await supabase.auth.getUser()
      if (cachedUserId && this.profile?.id !== cachedUserId) return
      if (cachedUserId && authError?.name === 'AuthRetryableFetchError') return
      if (!userData.user?.email_confirmed_at) {
        this.profile = null
        this.initialised = true
        this.profileCheckedAt = Date.now()
        return
      }
      if (cachedUserId && userData.user.id !== cachedUserId) return
      const { data, error, status } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userData.user.id)
        .maybeSingle()
      if (cachedUserId && this.profile?.id !== cachedUserId) return
      if (cachedUserId && error && (status === 0 || status >= 500)) return
      if (error || !data || data.status !== 'active') {
        this.profile = null
      } else {
        this.profile = data as Profile
      }
      this.initialised = true
      this.profileCheckedAt = Date.now()
    },
    async refreshProfile(supabase: SupabaseClient, cachedUserId: string) {
      if (this.refreshingProfile || Date.now() - this.profileCheckedAt < 60_000) return
      this.refreshingProfile = true
      try {
        await this.loadProfile(supabase, cachedUserId)
      } catch {
        // The current page can load while the next navigation retries the profile check.
      } finally {
        this.refreshingProfile = false
      }
    },
    async login(supabase: SupabaseClient, email: string, password: string) {
      this.loading = true
      try {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        await this.loadProfile(supabase)
      } finally {
        this.loading = false
      }
    },
    async register(
      supabase: SupabaseClient,
      input: { firstName: string; lastName: string; email: string; phone: string; password: string },
    ) {
      this.loading = true
      try {
        const { error } = await supabase.auth.signUp({
          email: input.email,
          password: input.password,
          options: {
            emailRedirectTo: new URL('/auth/confirm', location.origin).href,
            data: { first_name: input.firstName, last_name: input.lastName, phone: input.phone },
          },
        })
        if (error) throw error
        await this.loadProfile(supabase)
      } finally {
        this.loading = false
      }
    },
    async logout(supabase: SupabaseClient) {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      this.profile = null
      this.profileCheckedAt = 0
    },
  },
})
