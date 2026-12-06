<script setup lang="ts">
import { formatNaira } from '~/utils/roles'

definePageMeta({ middleware: 'workspace', layout: 'workspace' })
const auth = useAuthStore()
const role = auth.role
if (!['admin_officer','super_admin','director'].includes(role)) throw createError({ statusCode: 403 })
const canApprove = role === 'director'
type Project = {
  id: string; name: string; location: string; category: string; description: string | null
  standard_price: number; status: string; property_types: string[]; image_url: string | null
}
const request = useErpApi()
const page = ref(1)
const { data, status, error, refresh } = await useLazyAsyncData('manage-projects-' + auth.profile?.id, () =>
  request<{ projects: Project[]; total: number }>('/api/projects/manage', { query: { page: page.value } }), { server: false, watch: [page] })
const initial = { id: undefined as string | undefined, name:'', location:'', category:'', description:'',
  standard_price: '', status:'upcoming', property_types:'', image_url:'' }
const form = reactive({ ...initial })
const busy = ref(false)
const feedback = ref('')
function edit(project: Project) {
  Object.assign(form, { ...project, standard_price: Number(project.standard_price).toFixed(2), description: project.description ?? '',
    property_types: project.property_types.join(', '), image_url: project.image_url ?? '' })
}
async function save() {
  if (busy.value) return
  busy.value = true
  try {
    await request('/api/projects/manage', { method:'POST', body: { ...form,
      property_types: form.property_types.split(',').map(item => item.trim()).filter(Boolean), image_url: form.image_url || undefined } })
    await refresh()
    feedback.value = 'Project saved.'
    Object.assign(form, initial)
  } catch (error) {
    const response = error && typeof error === 'object' && 'data' in error
      ? error.data as { statusMessage?:string;data?:{ detail?:string } } | undefined
      : undefined
    feedback.value = response?.data?.detail ?? response?.statusMessage ?? 'Project could not be saved.'
  } finally {
    busy.value = false
  }
}

async function approve(project: Project) {
  if (busy.value || !window.confirm('Approve and publish ' + project.name + '?')) return
  busy.value = true
  try {
    await request('/api/projects/' + project.id + '/approve', { method:'POST' })
    await refresh()
    feedback.value = 'Project approved and published.'
  } catch {
    feedback.value = 'The project could not be approved.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <h1>{{ canApprove ? 'Project approvals' : 'Property projects' }}</h1>
  <p v-if="status === 'pending' && !data" role="status">Loading projects…</p>
  <p v-if="canApprove && feedback" role="status">{{ feedback }}</p>
  <p v-if="error" role="alert">Projects could not be loaded.</p>
  <div class="panel table-wrap">
    <table>
      <thead><tr><th>Project</th><th>Location</th><th>Standard price</th><th>Status</th><th>Action</th></tr></thead>
      <tbody><tr v-for="project in data?.projects" :key="project.id">
        <td>{{ project.name }}</td><td>{{ project.location }}</td><td>{{ formatNaira(project.standard_price) }}</td><td>{{ project.status }}</td>
        <td>
          <button v-if="canApprove && project.status === 'upcoming'" type="button" class="button" :disabled="busy"
            @click="approve(project)">Approve project</button>
          <button v-else-if="!canApprove" type="button" class="button" @click="edit(project)">Edit</button>
        </td>
      </tr></tbody>
    </table>
  </div>
  <nav v-if="data && data.total > 20" class="actions" aria-label="Project pages">
    <button type="button" :disabled="page <= 1" @click="page--">Previous</button><span>Page {{ page }}</span>
    <button type="button" :disabled="page * 20 >= data.total" @click="page++">Next</button>
  </nav>
  <form v-if="!canApprove" class="panel stack" @submit.prevent="save">
    <h2>{{ form.id ? 'Edit project' : 'Add a project' }}</h2>
    <div class="cards">
      <label>Project name <input v-model="form.name" required maxlength="150"></label>
      <label>Location <input v-model="form.location" required maxlength="150"></label>
      <label>Category <input v-model="form.category" required maxlength="100"></label>
      <label>Standard price (₦) <NairaInput v-model="form.standard_price" allow-zero required /></label>
      <label>Property types (comma separated) <input v-model="form.property_types"></label>
      <label>Status <select v-model="form.status"><option>upcoming</option><option>active</option><option>closed</option></select></label>
      <label>Marketing image URL <input v-model="form.image_url" type="url"></label>
    </div>
    <label>Description <textarea v-model="form.description" maxlength="2000" /></label>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <div class="actions">
      <button class="button" :disabled="busy">Save project</button>
      <button v-if="form.id" type="button" @click="Object.assign(form, initial)">Cancel editing</button>
    </div>
  </form>
</template>
