<script setup lang="ts">
const auth = useAuthStore()
const request = useErpApi()
const page = ref(1)
const searchInput = ref('')
const search = ref('')
const busyId = ref('')
const savedId = ref('')
const errorMessage = ref('')
const hydrated = ref(false)
const draftStages = reactive<Record<string,string>>({})

type Related<T> = T | T[] | null
type StageOption = { id:string; name:string; sequence:number }
type PaidProspect = {
  id:string
  current_milestone_id:string | null
  property_type?:string
  property_unit?:string | null
  updated_at:string
  customers?:Related<{ full_name:string }>
  client_accounts?:Related<{ account_number:string }>
  property_transactions:Related<{ reference_number:string }>
  property_projects:Related<{ name:string; location:string }>
  milestones:StageOption[]
}
type Workspace = { records:PaidProspect[]; total:number; page:number }

const { data,error,status,refresh } = await useLazyAsyncData(
  'paid-prospects-' + auth.profile?.id,
  () => request<Workspace>('/api/construction/paid-prospects',{
    query:{ page:page.value,search:search.value || undefined },
  }),
  { server:false,watch:[page,search] },
)
onMounted(() => { hydrated.value = true })
watch(() => data.value?.records, records => {
  for (const record of records ?? []) draftStages[record.id] = record.current_milestone_id ?? ''
},{ immediate:true })

function relation<T>(value:Related<T>):T | null {
  return Array.isArray(value) ? value[0] ?? null : value
}
function stageName(record:PaidProspect) {
  return record.milestones.find(stage => stage.id === record.current_milestone_id)?.name ?? 'Not set'
}
function applySearch() {
  page.value = 1
  search.value = searchInput.value.trim()
}
async function saveStage(record:PaidProspect) {
  const milestoneId = draftStages[record.id]
  if (!milestoneId || busyId.value) return
  busyId.value = record.id
  savedId.value = ''
  errorMessage.value = ''
  try {
    await request('/api/construction/'+record.id+'/stage',{ method:'PUT',body:{ milestoneId } })
    await refresh()
    savedId.value = record.id
  } catch (issue) {
    errorMessage.value = issue && typeof issue === 'object' && 'data' in issue
      ? (issue as {data?:{statusMessage?:string}}).data?.statusMessage ?? 'The project stage could not be updated.'
      : 'The project stage could not be updated.'
  } finally {
    busyId.value = ''
  }
}
</script>

<template>
  <div class="grid gap-5">
    <header class="rounded-2xl bg-[#173d31] p-6 text-white">
      <h1>{{ auth.role==='project_officer' ? 'Paid prospects' : 'Construction tracking' }}</h1>
      <p v-if="auth.role==='project_officer'" class="mt-2 text-[#deebe3]">
        Find prospects with a Finance-verified payment and update their current project stage.
      </p>
      <p v-else class="mt-2 text-[#deebe3]">View the latest project stage recorded by the Project Department for each paid prospect.</p>
    </header>

    <section class="grid gap-4 rounded-xl border border-[#dce7e0] bg-white p-5" aria-labelledby="paid-prospects-title">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="paid-prospects-title">Prospects <small v-if="data" class="ms-1 rounded-full bg-[#eaf3ed] px-2 py-1 text-xs">{{ data.total }}</small></h2>
        <form class="flex flex-wrap gap-2" @submit.prevent="applySearch">
          <label class="sr-only" for="paid-prospect-search">Search prospects</label>
          <input id="paid-prospect-search" v-model="searchInput" maxlength="100"
            :placeholder="auth.role==='finance_officer' ? 'Search reference or project' : 'Search reference, name or project'">
          <button class="min-h-11 rounded-lg bg-[#173d31] px-4 font-semibold text-white">Search</button>
          <button v-if="search" type="button" class="min-h-11 rounded-lg border px-3" @click="searchInput='';search='';page=1">Clear</button>
        </form>
      </div>

      <p v-if="!hydrated" role="status">Loading paid prospects…</p>
      <p v-else-if="error" role="alert">Paid prospects could not be loaded. <button type="button" @click="refresh()">Retry</button></p>
      <p v-else-if="status==='pending' && !data" role="status">Loading paid prospects…</p>
      <p v-else-if="data && !data.records.length">No prospects with verified payments found.</p>
      <div v-else-if="data" class="overflow-x-auto">
        <table class="w-full min-w-[42rem] text-left text-sm">
          <thead class="bg-[#f3f7f4] text-[#355246]">
            <tr><th class="p-3">Reference number</th><th v-if="auth.role!=='finance_officer'" class="p-3">Prospect</th>
              <th class="p-3">Project</th><th class="p-3">Current stage</th>
              <th v-if="auth.role==='project_officer'" class="p-3">Action</th></tr>
          </thead>
          <tbody>
            <tr v-for="record in data.records" :key="record.id" class="border-t border-[#e5ece8]">
              <td class="p-3">{{ relation(record.property_transactions)?.reference_number ?? 'Reference unavailable' }}</td>
              <td v-if="auth.role!=='finance_officer'" class="p-3">
                <strong>{{ relation(record.customers)?.full_name ?? 'Unknown prospect' }}</strong><br>
                <span v-if="relation(record.client_accounts)?.account_number" class="text-xs text-[#52675b]">{{ relation(record.client_accounts)?.account_number }}</span>
              </td>
              <td class="p-3">
                {{ relation(record.property_projects)?.name ?? 'Project unavailable' }}<br>
                <span v-if="auth.role!=='finance_officer'" class="text-xs text-[#52675b]">{{ record.property_unit || record.property_type }}</span>
              </td>
              <td class="p-3">
                <select v-if="auth.role==='project_officer' && record.milestones.length"
                  v-model="draftStages[record.id]" :aria-label="'Current stage for '+(relation(record.customers)?.full_name ?? 'prospect')">
                  <option value="" disabled>Select a stage</option>
                  <option v-for="stage in record.milestones" :key="stage.id" :value="stage.id">{{ stage.name }}</option>
                </select>
                <span v-else>{{ record.milestones.length ? stageName(record) : 'Not applicable' }}</span>
              </td>
              <td v-if="auth.role==='project_officer'" class="p-3">
                <button v-if="auth.role==='project_officer' && record.milestones.length"
                  type="button" class="min-h-10 rounded-lg bg-[#173d31] px-3 font-semibold text-white"
                  :disabled="busyId===record.id || !draftStages[record.id] || draftStages[record.id]===record.current_milestone_id"
                  @click="saveStage(record)">
                  {{ busyId===record.id ? 'Saving…' : savedId===record.id ? 'Saved' : 'Update stage' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
      <nav v-if="data && data.total>20" class="flex items-center gap-4" aria-label="Paid prospect pages">
        <button type="button" :disabled="page<=1" @click="page--">Previous</button>
        <span>Page {{ page }}</span>
        <button type="button" :disabled="page*20>=data.total" @click="page++">Next</button>
      </nav>
    </section>
  </div>
</template>
