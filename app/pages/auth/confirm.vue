<script setup lang="ts">
import { companyName } from '~~/shared/branding'
import { homeForRole } from '~/utils/roles'
import type { EmailOtpType } from '@supabase/supabase-js'

const route = useRoute()
const auth = useAuthStore()
const client = useNuxtApp().$supabase
const message = ref('Verifying your link…')
onMounted(async () => {
  try {
    if (!client) throw new Error('Supabase is not configured.')
    const fragment = new URLSearchParams(window.location.hash.slice(1))
    const type = route.query.type ?? fragment.get('type')
    const portalSetup = route.query.portal === 'setup'
    const accessToken = fragment.get('access_token')
    const refreshToken = fragment.get('refresh_token')
    if ((type === 'email' || type === 'signup' || type === 'recovery' || type === 'magiclink') && typeof route.query.token_hash === 'string') {
      const { error } = await client.auth.verifyOtp({ token_hash: route.query.token_hash, type: type as EmailOtpType })
      if (error) throw error
    } else if (portalSetup && accessToken && refreshToken && ['signup', 'magiclink', 'email'].includes(String(type))) {
      const { error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      if (error) throw error
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    } else if (typeof route.query.code === 'string') {
      const { data } = await client.auth.getSession()
      if (!data.session) {
        const { error } = await client.auth.exchangeCodeForSession(route.query.code)
        if (error) throw error
      }
    } else {
      throw new Error('The verification link is incomplete.')
    }
    await auth.loadProfile(client)
    if (!auth.profile) throw new Error('Your account is unavailable.')
    await navigateTo(type === 'recovery' || (portalSetup && auth.role === 'customer') ? '/reset-password' : homeForRole(auth.role), { replace: true })
  } catch (error) {
    message.value = error instanceof Error ? error.message : 'Verification failed.'
  }
})
</script>

<template>
  <main class="auth-card">
    <NuxtLink class="text-lg font-bold" to="/">{{ companyName }}</NuxtLink>
    <h1>Verify your account</h1>
    <p role="status">{{ message }}</p>
    <NuxtLink to="/login">Back to sign in</NuxtLink>
  </main>
</template>
