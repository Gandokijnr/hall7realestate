<script setup lang="ts">
definePageMeta({ middleware: 'workspace', layout: 'workspace' })
const auth = useAuthStore()
if (auth.role !== 'super_admin') throw createError({ statusCode: 403 })

type User = { id: string; first_name: string; last_name: string; email: string; system_role: string }
type TeamMember = Omit<User,'email'>
const request = useErpApi()
const page = ref(1)
const pending = reactive<Record<string, string>>({})
const message = ref('')
const saving = ref(false)
const supervisor = reactive({ advisor: '', manager: '' })
const policy = ref('initial')
const companyBank = reactive({ bank_name:'',account_name:'',account_number:'' })
const { data, status, error, refresh } = await useLazyAsyncData('manage-users-' + auth.profile?.id,
  () => request<{ profiles: User[]; roles: { key: string; name: string }[]; total: number; bank:typeof companyBank | null; team:TeamMember[] }>('/api/users', { query: { page: page.value } }),
  { server: false, watch: [page] })
const investmentAdvisors = computed(() => data.value?.team?.filter(user => user.system_role === 'ia') ?? [])
const supervisors = computed(() => data.value?.team?.filter(user => user.system_role === 'hod') ?? [])
watch(() => data.value?.bank, bank => {
  if (bank && !companyBank.bank_name) Object.assign(companyBank,bank)
})
async function save(profile: User) {
  const role = pending[profile.id]
  if (!role || saving.value || !window.confirm('Apply this role assignment?')) return
  saving.value = true
  message.value = ''
  try {
    await request('/api/users/' + profile.id + '/role', { method: 'PUT', body: { role } })
    delete pending[profile.id]
    await refresh()
    message.value = 'Role updated.'
  } catch {
    message.value = 'Role assignment failed.'
  } finally {
    saving.value = false
  }
}

async function setSupervisor() {
  if (saving.value || !window.confirm('Apply this supervision assignment?')) return
  saving.value = true
  try {
    await request('/api/users/supervision', { method: 'PUT', body: supervisor })
    message.value = 'Supervisor assigned.'
  } catch {
    message.value = 'Supervision assignment failed.'
  } finally {
    saving.value = false
  }
}

async function setPaymentPolicy() {
  if (saving.value || !window.confirm('Apply this payment policy?')) return
  saving.value = true
  try {
    await request('/api/users/payment-policy', { method: 'PUT', body: { policy: policy.value } })
    message.value = 'Payment policy updated.'
  } catch {
    message.value = 'Payment policy update failed.'
  } finally {
    saving.value = false
  }
}

async function saveCompanyBank() {
  if (saving.value || !window.confirm('Use this company account on newly issued offer letters?')) return
  saving.value = true
  try {
    await request('/api/users/offer-bank',{ method:'PUT',body:companyBank })
    message.value = 'Company payment account updated.'
  } catch {
    message.value = 'The company payment account could not be saved.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <h1>Manage users</h1>
  <p v-if="status === 'pending'">Loading users…</p>
  <p v-if="error" role="alert">Users could not be loaded.</p>
  <p v-if="message" role="status">{{ message }}</p>
  <div v-if="data" class="panel table-wrap">
    <table>
      <thead><tr><th>User</th><th>Role</th><th>Action</th></tr></thead>
      <tbody><tr v-for="profile in data.profiles" :key="profile.id">
        <td>{{ profile.first_name }} {{ profile.last_name }}<br>{{ profile.email }}</td>
        <td><select v-model="pending[profile.id]" :aria-label="'Role for ' + profile.email" :disabled="profile.id === auth.profile?.id">
          <option :value="undefined">{{ data.roles.find(role => role.key === profile.system_role)?.name }}</option>
          <option v-for="role in data.roles.filter(role => role.key !== profile.system_role)" :key="role.key" :value="role.key">{{ role.name }}</option>
        </select></td>
        <td><button class="button" :disabled="saving || !pending[profile.id]" @click="save(profile)">Save</button></td>
      </tr></tbody>
    </table>
  </div>
  <nav v-if="data && data.total > 20" class="actions" aria-label="User pages">
    <button type="button" :disabled="page <= 1" @click="page--">Previous</button>
    <span>Page {{ page }}</span>
    <button type="button" :disabled="page * 20 >= data.total" @click="page++">Next</button>
  </nav>
  <form class="panel stack" @submit.prevent="setSupervisor">
    <h2>Advisor supervision</h2>
    <p>The assigned HOD can see the advisor’s prospects and receive registration alerts.</p>
    <label>Investment Advisor
      <select v-model="supervisor.advisor" required>
        <option disabled value="">Choose an advisor</option>
        <option v-for="user in investmentAdvisors" :key="user.id" :value="user.id">{{ user.first_name }} {{ user.last_name }}</option>
      </select>
    </label>
    <label>Head of Marketing and Sales
      <select v-model="supervisor.manager" required>
        <option disabled value="">Choose an HOD</option>
        <option v-for="user in supervisors" :key="user.id" :value="user.id">{{ user.first_name }} {{ user.last_name }}</option>
      </select>
    </label>
    <div><button class="button" :disabled="saving || !investmentAdvisors.length || !supervisors.length">Assign supervisor</button></div>
  </form>
  <form class="panel stack" @submit.prevent="setPaymentPolicy">
    <h2>Sales agreement payment policy</h2>
    <label>Payment requirement
      <select v-model="policy"><option value="full">Full payment verified</option><option value="initial">Initial payment verified</option></select>
    </label>
    <div><button class="button" :disabled="saving">Apply policy</button></div>
  </form>
  <form class="panel stack" @submit.prevent="saveCompanyBank">
    <h2>Offer letter payment account</h2>
    <label>Bank name <input v-model.trim="companyBank.bank_name" required maxlength="100"></label>
    <label>Account name <input v-model.trim="companyBank.account_name" required maxlength="150"></label>
    <label>Company account number <input v-model.trim="companyBank.account_number" required inputmode="numeric" maxlength="10" pattern="[0-9]{10}"></label>
    <div><button class="button" :disabled="saving">Save company account</button></div>
  </form>
</template>
