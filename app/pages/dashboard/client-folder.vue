<script setup lang="ts">
import { saleStages } from '~~/shared/sale-stages'

definePageMeta({ middleware:'workspace', layout:'workspace' })
if (useAuthStore().role !== 'admin_officer') throw createError({ statusCode:403 })

interface ClientFolder {
  reference: string | null
  clientName: string
  transactions: { id:string; reference:string; stage:keyof typeof saleStages; project:string; company:string }[]
}

const route = useRoute()
const api = useErpApi()
const clientId = ref(typeof route.query.clientId === 'string' ? route.query.clientId : '')
const folder = ref<ClientFolder>()
const loading = ref(false)
const error = ref('')

async function lookup() {
  loading.value = true
  folder.value = undefined
  error.value = ''
  try {
    folder.value = await api<ClientFolder>('/api/client-folder', { query:{ clientId:clientId.value } })
  } catch (failure) {
    error.value = (failure as { data?: { statusMessage?: string } }).data?.statusMessage ?? 'Client folder could not be loaded.'
  } finally {
    loading.value = false
  }
}

onMounted(() => { if (clientId.value) void lookup() })
</script>

<template>
  <div class="stack">
    <NuxtLink to="/dashboard/administration">Back to Administration</NuxtLink>
    <section class="panel stack">
      <h1>Client folder</h1>
      <form class="stack" @submit.prevent="lookup">
        <label>Offer reference <input v-model.trim="clientId" required maxlength="80" placeholder="H7/ADMS/ADM/OFFER/12/2026/0042"></label>
        <div><button class="button" :disabled="loading">{{ loading ? 'Searching…' : 'Find client' }}</button></div>
      </form>
      <p v-if="error" role="alert">{{ error }}</p>
    </section>
    <section v-if="folder" class="panel stack">
      <h2>{{ folder.clientName }}<template v-if="folder.reference"> · {{ folder.reference }}</template></h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Transaction</th><th>Company</th><th>Project</th><th>Stage</th></tr></thead>
          <tbody>
            <tr v-for="transaction in folder.transactions" :key="transaction.id">
              <td><NuxtLink :to="'/transactions/' + transaction.id">{{ transaction.reference }}</NuxtLink></td>
              <td>{{ transaction.company === 'step_1' ? 'StepOne' : 'Hall7' }}</td>
              <td>{{ transaction.project }}</td>
              <td>{{ saleStages[transaction.stage] }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
