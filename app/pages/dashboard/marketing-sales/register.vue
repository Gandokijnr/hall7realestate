<script setup lang="ts">
import { formatNaira } from '~/utils/roles'
definePageMeta({ middleware: 'workspace', layout: 'workspace' })
if (useAuthStore().role !== 'ia') throw createError({ statusCode: 403 })
const request = useErpApi()
const companies = [
  { code:'hall_7', name:'Hall 7 Real Estate Company' },
  { code:'step_1', name:'Step 1 Projects Development Limited' },
] as const
type CompanyCode = typeof companies[number]['code']
type ProjectOption = { id:string; name:string; location:string; company_code:CompanyCode;
  standard_price:number; property_types:string[]; status:'active' | 'upcoming' }
const { data, status:projectsStatus, error:projectsError } = await useLazyAsyncData('prospect-project-options',
  () => request<{ projects: ProjectOption[] }>('/api/projects/prospect-options'), { server:false })
const route = useRoute()
const error = ref('')
const saving = ref(false)
const enquiryId = typeof route.query.enquiry === 'string' ? route.query.enquiry : undefined
const sourceId = typeof route.query.source === 'string' ? route.query.source : undefined
const existingTransactionId = ref('')
const clientEmail = ref('')
const lookingUp = ref(false)
const company = ref<CompanyCode | ''>('')
const form = reactive({
  fullName: '', phone: '', email: '',
  projectId: '', propertyType:'', interestedUnit: '', areaSqm: undefined as number | undefined,
  proposedAmount:'',
  address: '', occupation: '', paymentArrangement: '', leadSource: '', remarks: '',
})
const companyProjects = computed(() => data.value?.projects.filter(project => project.company_code === company.value) ?? [])
const selectedProject = computed(() => companyProjects.value.find(project => project.id === form.projectId))
const propertyTypes = computed(() => selectedProject.value?.property_types ?? [])
const projectReady = computed(() => selectedProject.value?.status === 'active')
const canSave = computed(() => projectReady.value && !lookingUp.value && (!sourceId || !!existingTransactionId.value))
function projectLabel(project: ProjectOption) {
  const suffix = ' at ' + project.location
  return project.company_code === 'step_1' && !project.name.toLowerCase().endsWith(suffix.toLowerCase())
    ? project.name + suffix : project.name
}
watch(() => form.projectId, () => { form.propertyType = ''; form.proposedAmount = '' })
const enquiryProject = ref('')
watchEffect(() => {
  if (!enquiryProject.value || company.value || !data.value) return
  const project = data.value.projects.find(option => option.id === enquiryProject.value)
  if (!project) return
  company.value = project.company_code
  form.projectId = project.id
})
async function findClient(query: { source: string } | { email: string }) {
  lookingUp.value = true
  error.value = ''
  try {
    const contact = await request<{ source:string; fullName:string; email:string; phone:string }>('/api/prospects/repeat-purchase', { query })
    existingTransactionId.value = contact.source
    Object.assign(form,{ fullName:contact.fullName, email:contact.email, phone:contact.phone, leadSource:'Existing client' })
  } catch {
    error.value = 'No matching client could be loaded from your transactions.'
  } finally {
    lookingUp.value = false
  }
}

onMounted(async () => {
  if (sourceId) return findClient({ source:sourceId })
  if (!enquiryId) return
  try {
    const item = await request<{ contact_name: string | null; contact_phone: string | null; project_id: string }>(
      '/api/intake/' + enquiryId,
    )
    form.fullName ||= item.contact_name ?? ''
    form.phone ||= item.contact_phone ?? ''
    enquiryProject.value = item.project_id || ''
  } catch {
    error.value = 'The assigned enquiry could not be loaded.'
  }
})
async function save() {
  if (saving.value || !canSave.value) return
  saving.value = true
  error.value = ''
  try {
    const result = await request<{ transaction: { id: string }; portal: 'sent' | 'existing' | 'failed' }>('/api/prospects', {
      method: 'POST', body: { ...form,areaSqm:form.areaSqm || undefined,
        proposedAmount:form.proposedAmount || undefined, enquiryId:existingTransactionId.value ? undefined : enquiryId,
        existingTransactionId:existingTransactionId.value || undefined },
    })
    await navigateTo({ path: '/transactions/' + result.transaction.id, query: { portal: result.portal } })
  } catch {
    error.value = existingTransactionId.value ? 'The new purchase could not be started. Check the property details and try again.'
      : 'The prospect could not be registered. Check the details and try again.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <h1>{{ sourceId || existingTransactionId ? 'Start another purchase' : 'Register prospect' }}</h1>
  <form v-if="!sourceId && !enquiryId && !existingTransactionId" class="panel stack" @submit.prevent="findClient({ email:clientEmail })">
    <h2>Buying again?</h2>
    <label>Existing client email <input v-model.trim="clientEmail" required type="email"></label>
    <div><button class="button" :disabled="lookingUp || saving">Find existing client</button></div>
  </form>
  <form class="panel stack" @submit.prevent="save">
    <p v-if="lookingUp" role="status">Loading existing client…</p>
    <p v-if="existingTransactionId">The new property will be added to this client's existing portal account.</p>
    <div class="cards">
      <label>Full name <input v-model="form.fullName" :readonly="!!existingTransactionId" required maxlength="150"></label>
      <label>Phone <input v-model="form.phone" :readonly="!!existingTransactionId" type="tel" required maxlength="20"></label>
      <label>Email <input v-model.trim="form.email" :readonly="!!existingTransactionId" type="email" required autocomplete="off">
        <small v-if="!existingTransactionId">The client uses this address to set up their portal login.</small>
      </label>
      <label v-if="!existingTransactionId">Address <input v-model="form.address" maxlength="300"></label>
      <label v-if="!existingTransactionId">Occupation <input v-model="form.occupation" maxlength="120"></label>
      <label>Company <select v-model="company" required @change="form.projectId = ''">
        <option disabled value="">Choose a company</option>
        <option v-for="item in companies" :key="item.code" :value="item.code">{{ item.name }}</option>
      </select></label>
      <label>Project <select v-model="form.projectId" :disabled="!companyProjects.length" required>
        <option disabled value="">{{ !company ? 'Choose a company first' : projectsStatus === 'pending' ? 'Loading projects…' : companyProjects.length ? 'Choose a project' : 'No projects available' }}</option>
        <option v-for="project in companyProjects" :key="project.id" :value="project.id">
          {{ projectLabel(project) }}
        </option>
      </select></label>
      <label>Property type
        <select v-if="propertyTypes.length" v-model="form.propertyType" required>
          <option disabled value="">Choose a property type</option>
          <option v-for="type in propertyTypes" :key="type">{{ type }}</option>
        </select>
        <input v-else v-model.trim="form.propertyType" :disabled="!selectedProject" required maxlength="100" placeholder="e.g. Land or house">
      </label>
      <label>Interested unit <input v-model="form.interestedUnit" maxlength="200"></label>
      <label>Property size (m²) <input v-model.number="form.areaSqm" type="number" min=".01" max="999999999.99" step=".01"></label>
      <p v-if="selectedProject && projectReady">Company price · {{ formatNaira(selectedProject.standard_price) }}</p>
      <p v-else-if="selectedProject" role="status">A project manager must set the price and activate this project before you can register prospects.</p>
      <PaymentPlanSelect v-model="form.paymentArrangement" />
      <label>Client's proposed price (₦) <NairaInput v-model="form.proposedAmount" /></label>
      <label v-if="!existingTransactionId">Lead source <select v-model="form.leadSource" required>
        <option disabled value="">Choose a source</option>
        <option>Call</option><option>Referral</option><option>Ads</option><option>WhatsApp</option><option>Walk-in</option><option>Other</option>
      </select></label>
    </div>
    <label>Remarks <textarea v-model="form.remarks" maxlength="2000" /></label>
    <p v-if="projectsError" role="alert">Projects could not be loaded.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <div><button class="button" :disabled="saving || !canSave">{{ existingTransactionId ? 'Start new purchase' : 'Save prospect' }}</button></div>
  </form>
</template>
