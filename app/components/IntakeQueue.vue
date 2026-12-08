<script setup lang="ts">
import { formatDate } from '~/utils/roles'
type Row = {
  id: string; status: string; contact_name: string | null; contact_phone: string | null; message: string | null
  project_id: string | null; property_projects: { name: string } | null
}
type Inspection = {
  id: string; status: string; full_name: string; phone: string; preferred_date: string; preferred_time: string
  remarks: string | null; property_projects: { name: string } | null
}
type Queue = {
  enquiries: Row[]; inspections: Inspection[]; total: number
  advisors: { profile_id: string; profiles: { first_name: string; last_name: string; system_role: string; status: string } | null }[]
}
const auth = useAuthStore()
const request = useErpApi()
const page = ref(1)
const { data, status, error, refresh } = await useLazyAsyncData('intake-' + auth.profile?.id, () =>
  request<Queue>('/api/intake', { query: { page: page.value } }), { server: false, watch: [page] })
const advisors = computed(() => data.value?.advisors.filter(item => item.profiles?.system_role === 'ia' && item.profiles.status === 'active') ?? [])
const assignment = reactive<Record<string,string>>({})
const nextStatus = reactive<Record<string,string>>({})
const nextDate = reactive<Record<string,string>>({})
const nextTime = reactive<Record<string,string>>({})
const feedback = ref('')
const busy = ref(false)
async function save(id: string, kind: string, status: string) {
  if (busy.value) return
  busy.value = true
  try {
    await request('/api/intake/' + id, { method: 'PUT', body: {
      kind,status,advisor:assignment[id] || undefined,date:nextDate[id] || undefined,time:nextTime[id] || undefined,
    } })
    await refresh()
    feedback.value = 'Request updated.'
  } catch {
    feedback.value = 'The request could not be updated.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <h1>Enquiries and inspections</h1>
  <p v-if="status === 'pending'">Loading requests…</p>
  <p v-if="error" role="alert">The intake queue could not be loaded.</p>
  <p v-if="feedback" role="status">{{ feedback }}</p>
  <section class="panel stack">
    <h2>Enquiries</h2>
    <p v-if="data && !data.enquiries.length">No enquiries on this page.</p>
    <article v-for="row in data?.enquiries" :key="row.id" class="panel stack">
      <h3>{{ row.contact_name || row.property_projects?.name || 'Property enquiry' }}</h3>
      <p>{{ row.contact_phone }} · {{ row.property_projects?.name }} · {{ row.status }}</p>
      <p v-if="row.message">{{ row.message }}</p>
      <form v-if="auth.role === 'hod' && ['unassigned','assigned'].includes(row.status)" class="actions" @submit.prevent="save(row.id,'enquiry','assigned')">
        <label>Assign advisor <select v-model="assignment[row.id]" required>
          <option v-for="advisor in advisors" :key="advisor.profile_id" :value="advisor.profile_id">{{ advisor.profiles?.first_name }} {{ advisor.profiles?.last_name }}</option>
        </select></label>
        <button class="button" :disabled="busy || !advisors.length">Assign</button>
      </form>
      <NuxtLink v-if="auth.role === 'ia' && row.status === 'assigned'" :to="{ path: '/dashboard/marketing-sales/register',
        query: { enquiry: row.id } }">Register prospect</NuxtLink>
    </article>
  </section>
  <section class="panel stack">
    <h2>Inspections</h2>
    <div v-if="auth.role === 'customer'"><NuxtLink class="button" to="/portal/inspection">Book an inspection</NuxtLink></div>
    <p v-if="data && !data.inspections.length">No inspections on this page.</p>
    <article v-for="row in data?.inspections" :key="row.id" class="panel stack">
      <h3>{{ row.full_name }}</h3>
      <p>{{ row.phone }} · {{ row.property_projects?.name }} ·
        {{ row.status === 'completed' ? 'Inspection conducted' : row.status === 'confirmed' ? 'Inspection booked' : row.status }}</p>
      <p>{{ formatDate(row.preferred_date) }} · {{ row.preferred_time }} Lagos time</p>
      <p v-if="row.remarks">{{ row.remarks }}</p>
      <form v-if="['ia','hod','admin_officer'].includes(auth.role) && !['completed','cancelled'].includes(row.status)"
        class="actions" @submit.prevent="save(row.id,'inspection',nextStatus[row.id] || row.status)">
        <label v-if="auth.role === 'hod'">Assign advisor <select v-model="assignment[row.id]">
          <option value="">Keep current assignment</option>
          <option v-for="advisor in advisors" :key="advisor.profile_id" :value="advisor.profile_id">{{ advisor.profiles?.first_name }} {{ advisor.profiles?.last_name }}</option>
        </select></label>
        <label>Update status <select v-model="nextStatus[row.id]">
          <option :value="undefined">{{ row.status }}</option>
          <option v-for="value in ['requested','confirmed','rescheduled','completed','cancelled'].filter(value => value !== row.status)" :key="value">{{ value }}</option>
        </select></label>
        <template v-if="nextStatus[row.id] === 'rescheduled'">
          <label>New date <input v-model="nextDate[row.id]" type="date" required></label>
          <label>New time (Lagos time) <input v-model="nextTime[row.id]" type="time" required></label>
        </template>
        <button class="button" :disabled="busy">Update inspection</button>
      </form>
    </article>
  </section>
  <nav v-if="data && data.total > 20" class="actions" aria-label="Request pages">
    <button type="button" :disabled="page <= 1" @click="page--">Previous</button>
    <span>Page {{ page }}</span>
    <button type="button" :disabled="page * 20 >= data.total" @click="page++">Next</button>
  </nav>
</template>
