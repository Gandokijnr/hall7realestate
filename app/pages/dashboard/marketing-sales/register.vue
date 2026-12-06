<script setup lang="ts">
import { formatNaira } from '~/utils/roles'
definePageMeta({ middleware: 'workspace', layout: 'workspace' })
if (useAuthStore().role !== 'ia') throw createError({ statusCode: 403 })
const request = useErpApi()
const { data, status:projectsStatus, error:projectsError } = await useLazyFetch('/api/projects')
const route = useRoute()
const error = ref('')
const saving = ref(false)
const enquiryId = typeof route.query.enquiry === 'string' ? route.query.enquiry : undefined
const form = reactive({
  fullName: '', phone: '', email: '',
  projectId: '', propertyType:'', interestedUnit: '', areaSqm: undefined as number | undefined,
  proposedAmount:'',
  address: '', occupation: '', paymentArrangement: '', leadSource: '', remarks: '',
})
const selectedProject = computed(() => data.value?.projects.find(project => project.id === form.projectId))
const propertyTypes = computed(() => selectedProject.value?.property_types ?? [])
watch(() => form.projectId, () => { form.propertyType = '' })
onMounted(async () => {
  if (!enquiryId) return
  try {
    const item = await request<{ contact_name: string | null; contact_phone: string | null; project_id: string }>(
      '/api/intake/' + enquiryId,
    )
    form.fullName ||= item.contact_name ?? ''
    form.phone ||= item.contact_phone ?? ''
    form.projectId ||= item.project_id
  } catch {
    error.value = 'The assigned enquiry could not be loaded.'
  }
})
async function save() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    const result = await request<{ transaction: { id: string }; portal: 'sent' | 'existing' | 'failed' }>('/api/prospects', {
      method: 'POST', body: { ...form,areaSqm:form.areaSqm || undefined,
        proposedAmount:form.proposedAmount || undefined,enquiryId },
    })
    await navigateTo({ path: '/transactions/' + result.transaction.id, query: { portal: result.portal } })
  } catch {
    error.value = 'The prospect could not be registered. Check the details and try again.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <h1>Register lead / prospect</h1>
  <form class="panel stack" @submit.prevent="save">
    <div class="cards">
      <label>Full name <input v-model="form.fullName" required maxlength="150"></label>
      <label>Phone <input v-model="form.phone" type="tel" required maxlength="20"></label>
      <label>Email <input v-model.trim="form.email" type="email" required autocomplete="off">
        <small>The client uses this address to set up their portal login.</small>
      </label>
      <label>Address <input v-model="form.address" maxlength="300"></label>
      <label>Occupation <input v-model="form.occupation" maxlength="120"></label>
      <label>Project <select v-model="form.projectId" :disabled="!data?.projects.length" required>
        <option disabled value="">{{ projectsStatus === 'pending' ? 'Loading projects…' : 'Choose a project' }}</option>
        <option v-for="project in data?.projects" :key="project.id" :value="project.id">{{ project.name }}</option>
      </select></label>
      <label>Property type
        <select v-if="propertyTypes.length" v-model="form.propertyType" required>
          <option disabled value="">Choose a property type</option>
          <option v-for="type in propertyTypes" :key="type">{{ type }}</option>
        </select>
        <input v-else v-model.trim="form.propertyType" required maxlength="100" placeholder="e.g. Land or house">
      </label>
      <label>Interested unit <input v-model="form.interestedUnit" maxlength="200"></label>
      <label>Property size (m²) <input v-model.number="form.areaSqm" type="number" min=".01" max="999999999.99" step=".01"></label>
      <p v-if="selectedProject">Company price · {{ formatNaira(selectedProject.standard_price) }}</p>
      <label>Payment arrangement <input v-model="form.paymentArrangement" maxlength="300"></label>
      <label>Client's proposed price (₦) <NairaInput v-model="form.proposedAmount" /></label>
      <label>Lead source <select v-model="form.leadSource" required>
        <option disabled value="">Choose a source</option>
        <option>Call</option><option>Referral</option><option>Ads</option><option>WhatsApp</option><option>Walk-in</option><option>Other</option>
      </select></label>
    </div>
    <label>Remarks <textarea v-model="form.remarks" maxlength="2000" /></label>
    <p v-if="projectsError" role="alert">Projects could not be loaded.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <div><button class="button" :disabled="saving || !data?.projects.length">Save lead</button></div>
  </form>
</template>
