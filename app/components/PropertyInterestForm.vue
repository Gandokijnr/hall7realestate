<script setup lang="ts">
const props = defineProps<{ portal?: boolean }>()
const route = useRoute()
const inspection = computed(() => props.portal || route.query.type === 'inspection')
const { data, error } = await useLazyFetch('/api/projects')
const client = useNuxtApp().$supabase
const name = ref('')
const phone = ref('')
const project = ref(typeof route.query.project === 'string' ? route.query.project : '')
const date = ref('')
const time = ref('')
const message = ref('')
const busy = ref(false)
const feedback = ref('')
async function submit() {
  if (busy.value) return
  busy.value = true
  feedback.value = ''
  try {
    const body = { kind: inspection.value ? 'inspection' : 'enquiry', name: name.value, phone: phone.value,
      project: project.value, date: date.value, time: time.value, message: message.value }
    const session = client ? (await client.auth.getSession()).data.session : null
    await $fetch('/api/interest', { method:'POST', body,
      query: props.portal ? { portal:'inspection' } : undefined,
      headers: session ? { Authorization: 'Bearer ' + session.access_token } : {},
    })
    feedback.value = inspection.value ? 'Your inspection request was received. The preferred time is pending confirmation.' : 'Your request was received.'
    message.value = ''
  } catch {
    feedback.value = 'The request could not be submitted. Check the details and try again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="auth-card">
    <h1>{{ inspection ? 'Book an inspection' : 'Make a property enquiry' }}</h1>
    <NuxtLink v-if="portal" to="/portal/intake">View my inspection requests</NuxtLink>
    <p v-if="error">The project catalogue is temporarily unavailable.</p>
    <form v-else class="stack" @submit.prevent="submit">
      <label>Full name <input v-model="name" autocomplete="name" required maxlength="150"></label>
      <label>Phone <input v-model="phone" type="tel" autocomplete="tel" required maxlength="25"></label>
      <label>Project <select v-model="project" required>
        <option disabled value="">Choose a project</option>
        <option v-for="item in data?.projects" :key="item.id" :value="item.id">{{ item.name }}</option>
      </select></label>
      <template v-if="inspection">
        <label>Preferred date <input v-model="date" type="date" required></label>
        <label>Preferred time (Lagos time) <input v-model="time" type="time" required></label>
      </template>
      <label>{{ inspection ? 'Additional remarks' : 'Message' }} <textarea v-model="message" maxlength="2000" /></label>
      <button class="button" :disabled="busy || !data?.projects.length">Submit request</button>
      <p v-if="feedback" role="status">{{ feedback }}</p>
    </form>
  </main>
</template>
