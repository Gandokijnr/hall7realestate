<script setup lang="ts">
import { companyName } from '~~/shared/branding'
import { z } from 'zod'
import { homeForRole } from '~/utils/roles'

const route = useRoute()
const modes = {
  login: 'Sign in',
  register: 'Create an account',
  'forgot-password': 'Recover your account',
  'reset-password': 'Set a new password',
} as const
const mode = computed(() => route.params.account as keyof typeof modes)
if (!Object.hasOwn(modes,mode.value)) throw createError({ statusCode: 404 })
const client = useNuxtApp().$supabase
const auth = useAuthStore()
const form = reactive({ firstName: '', lastName: '', phone: '', email: '', password: '', confirmation: '' })
const status = ref('')
const errorMessage = ref('')
const busy = ref(false)
const emailSchema = z.string().trim().email()
const registration = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,25}$/),
  email: emailSchema,
  password: z.string().min(8).max(128),
})
async function submit() {
  if (busy.value) return
  busy.value = true
  status.value = ''
  errorMessage.value = ''
  try {
    if (!client) throw new Error('Supabase is not configured.')
    const callback = new URL('/auth/confirm', location.origin)
    if (mode.value === 'register' || mode.value === 'reset-password') {
      if (form.password !== form.confirmation) throw new Error('The passwords must match.')
      if (form.password.length < 8) throw new Error('Use at least eight characters.')
    }
    if (mode.value === 'register') {
      await auth.register(client, registration.parse(form))
      if (auth.profile) await navigateTo(homeForRole(auth.role))
      else status.value = 'Check your email to verify your account.'
    } else if (mode.value === 'forgot-password') {
      callback.searchParams.set('type', 'recovery')
      const { error } = await client.auth.resetPasswordForEmail(emailSchema.parse(form.email), { redirectTo: callback.href })
      if (error) throw error
      status.value = 'If an account exists, a recovery link has been sent.'
    } else if (mode.value === 'reset-password') {
      const { error } = await client.auth.updateUser({ password: form.password })
      if (error) throw error
      await auth.loadProfile(client)
      await navigateTo(homeForRole(auth.role))
    } else {
      await auth.login(client, emailSchema.parse(form.email), form.password)
      if (!auth.profile) throw new Error('Your account is unavailable.')
      await navigateTo(homeForRole(auth.role))
    }
  } catch (error) {
    errorMessage.value = error instanceof z.ZodError ? (error.issues[0]?.message ?? 'Check the form.') :
      error instanceof Error ? error.message : 'The request failed.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="auth-card">
    <NuxtLink class="brand" to="/">{{ companyName }}</NuxtLink>
    <h1>{{ modes[mode] }}</h1>
    <form class="stack" @submit.prevent="submit">
      <template v-if="mode === 'register'">
        <label>First name <input v-model="form.firstName" autocomplete="given-name" required></label>
        <label>Last name <input v-model="form.lastName" autocomplete="family-name" required></label>
        <label>Phone number <input v-model="form.phone" type="tel" autocomplete="tel" required></label>
      </template>
      <label v-if="mode !== 'reset-password'">Email address
        <input v-model="form.email" type="email" autocomplete="email" required>
      </label>
      <label v-if="mode !== 'forgot-password'">Password
        <input v-model="form.password" type="password" :autocomplete="mode === 'login' ? 'current-password' : 'new-password'" required>
      </label>
      <label v-if="mode === 'register' || mode === 'reset-password'">Confirm password
        <input v-model="form.confirmation" type="password" autocomplete="new-password" required>
      </label>
      <p v-if="errorMessage" role="alert" class="error">{{ errorMessage }}</p>
      <p v-if="status" role="status">{{ status }}</p>
      <button class="button" :disabled="busy">{{ busy ? 'Please wait…' : modes[mode] }}</button>
    </form>
    <nav class="actions">
      <NuxtLink v-if="mode !== 'login'" to="/login">Sign in</NuxtLink>
      <NuxtLink v-if="mode !== 'register'" to="/register">Register</NuxtLink>
      <NuxtLink v-if="mode === 'login'" to="/forgot-password">Forgot password?</NuxtLink>
    </nav>
  </main>
</template>
