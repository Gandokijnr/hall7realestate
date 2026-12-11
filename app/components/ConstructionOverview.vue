<script setup lang="ts">
import { formatDate } from '~/utils/roles'

const auth = useAuthStore()
type Milestone = { id:string; name:string; sequence:number; status:string; progress:number; planned_completion:string | null }
type Related<T> = T | T[] | null
type RecordRow = {
  id:string; project_id:string; assigned_officer_id:string | null; current_milestone_id:string | null
  property_type:string; property_unit:string | null; status:string; overall_progress:number
  commencement_date:string | null; expected_completion_date:string | null; created_at:string; updated_at:string
  property_projects:Related<{ name:string; location:string }>
  client_accounts:Related<{ account_number:string }>
  customers:Related<{ full_name:string }>
  advisor:Related<{ first_name:string; last_name:string }>
  assigned_officer:Related<{ first_name:string; last_name:string }>
  construction_milestones:Milestone[]
}
type Workspace = { records:RecordRow[]; total:number; page:number; metrics:Record<string,number> }
const request = useErpApi()
const page = ref(1)
const searchInput = ref('')
const search = ref('')
const status = ref('')
const project = ref('')
const officer = ref('')
const milestone = ref('')
const from = ref('')
const to = ref('')
const filterKey = computed(() => [page.value,search.value,status.value,project.value,officer.value,milestone.value,from.value,to.value].join(':'))
const { data,error,status:requestStatus,refresh } = await useLazyAsyncData<Workspace>(
  'construction-workspace-' + auth.profile?.id,
  () => request<Workspace>('/api/construction',{ query:{
    page:page.value, search:search.value || undefined, status:status.value || undefined,
    project:project.value || undefined, officer:officer.value || undefined, milestone:milestone.value || undefined,
    from:from.value || undefined, to:to.value || undefined,
  } }),
  { server:false,watch:[filterKey] },
)
const states:Record<string,string> = {
  awaiting_commencement:'Awaiting commencement',
  in_progress:'In progress',
  delayed:'Delayed',
  on_hold:'On hold',
  construction_completed:'Construction completed',
  awaiting_handover:'Awaiting handover',
  handed_over:'Handed over',
  not_applicable:'Not applicable',
  active:'Active constructions',
  newly_activated:'Newly activated in the last 7 days',
  overdue:'Delayed or overdue',
}
const metrics = computed(() => data.value?.metrics ?? {})
function relation<T>(value:Related<T>):T | null {
  return Array.isArray(value) ? value[0] ?? null : value
}
function name(value:Related<{ first_name:string; last_name:string }>) {
  const person = relation(value)
  return person ? (person.first_name + ' ' + person.last_name).trim() : 'Unassigned'
}
function currentMilestone(record:RecordRow) {
  const milestones = [...record.construction_milestones].sort((a,b) => a.sequence - b.sequence)
  const selected = milestones.find(item => item.id === record.current_milestone_id)
  if (selected) return selected
  return milestones.find(item => ['in_progress','delayed'].includes(item.status))
    ?? milestones.find(item => item.status === 'upcoming')
    ?? milestones[milestones.length - 1]
}
function isOverdue(record:RecordRow) {
  const today = new Date().toISOString().slice(0,10)
  return record.construction_milestones.some(item => item.planned_completion
    && item.planned_completion < today && !['completed','not_applicable'].includes(item.status))
}
function applyFilters() {
  page.value = 1
  search.value = searchInput.value.trim()
}
function selectStatus(value:string) {
  status.value = status.value === value ? '' : value
  page.value = 1
}
const activeCards = [
  { key:'total',label:'Tracked properties',icon:'i-lucide-house' },
  { key:'active',label:'Active constructions',icon:'i-lucide-hammer' },
  { key:'newly_activated',label:'Newly activated (7 days)',icon:'i-lucide-sparkles' },
  { key:'awaiting_commencement',label:'Awaiting commencement',icon:'i-lucide-calendar-clock' },
  { key:'in_progress',label:'In progress',icon:'i-lucide-hammer' },
  { key:'overdue',label:'Delayed / overdue',icon:'i-lucide-triangle-alert' },
  { key:'construction_completed',label:'Construction completed',icon:'i-lucide-circle-check' },
  { key:'awaiting_handover',label:'Awaiting handover',icon:'i-lucide-key-round' },
]
const projects = computed(() => {
  const names = new Map<string,string>()
  for (const record of data.value?.records ?? []) {
    const item = relation(record.property_projects)
    if (item) names.set(record.project_id,item.name)
  }
  return [...names.entries()].map(([id,name]) => ({ id,name }))
})
const officers = computed(() => {
  const entries = new Map<string,string>()
  for (const record of data.value?.records ?? []) {
    const item = relation(record.assigned_officer)
    if (item && record.assigned_officer_id) entries.set(record.assigned_officer_id,item.first_name + ' ' + item.last_name)
  }
  return [...entries.entries()].map(([id,name]) => ({ id,name }))
})
const milestoneOptions = computed(() => [...new Set((data.value?.records ?? [])
  .flatMap(record => record.construction_milestones.map(item => item.name)))].sort())
</script>

<template>
  <div class="grid gap-5">
    <header class="flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-[#173d31] p-6 text-white">
      <div><h1>Construction tracking</h1>
        <p class="mt-2 max-w-[60ch] text-[#deebe3]">Monitor eligible property subscriptions, manage construction timelines and publish approved progress.</p>
      </div>
      <span class="rounded-full bg-white/10 px-3 py-1 text-sm">{{ auth.role === 'project_officer' ? 'Project Department' : 'Read-only monitoring' }}</span>
    </header>
    <ConstructionTemplateSettings v-if="['project_officer','super_admin'].includes(auth.role)" />

    <section class="grid grid-cols-[repeat(auto-fit,minmax(min(12rem,100%),1fr))] gap-3" aria-label="Construction summary">
      <button v-for="card in activeCards" :key="card.key" type="button"
        class="grid min-h-28 content-between gap-3 rounded-xl border bg-white p-4 text-left hover:border-[#c79a24]"
        :class="status === card.key ? 'border-[#c79a24] ring-2 ring-[#c79a24]/30' : 'border-[#dce7e0]'"
        :aria-pressed="status === card.key" @click="selectStatus(card.key === 'total' ? '' : card.key)">
        <span class="flex items-center justify-between gap-2 text-sm font-semibold text-[#496358]">{{ card.label }} <UIcon :name="card.icon" aria-hidden="true" /></span>
        <strong class="text-2xl tabular-nums text-[#173b2e]">{{ metrics[card.key] ?? 0 }}</strong>
      </button>
      <article class="grid min-h-28 content-between gap-3 rounded-xl border border-[#dce7e0] bg-white p-4">
        <span class="flex items-center justify-between gap-2 text-sm font-semibold text-[#496358]">Outstanding draft reports <UIcon name="i-lucide-file-clock" aria-hidden="true" /></span>
        <strong class="text-2xl tabular-nums text-[#173b2e]">{{ metrics.outstandingReports ?? 0 }}</strong>
      </article>
    </section>

    <section class="grid gap-4 rounded-xl border border-[#dce7e0] bg-white p-5" aria-labelledby="construction-list-title">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="construction-list-title">Property subscriptions</h2><p class="text-sm text-[#52675b]">Search client references, names or subscribed units.</p></div>
        <span v-if="data" class="rounded-full bg-[#eaf3ed] px-3 py-1 text-sm font-semibold">{{ data.total }} records</span>
      </div>
      <form class="grid gap-3 rounded-lg bg-[#f3f7f4] p-3 md:grid-cols-3 xl:grid-cols-4" @submit.prevent="applyFilters">
        <label class="grid gap-1 text-sm font-semibold">Client / unit search
          <input v-model="searchInput" maxlength="100" placeholder="H7-000… or client name">
        </label>
        <label class="grid gap-1 text-sm font-semibold">Construction status
          <select v-model="status" @change="page=1">
            <option value="">All statuses</option>
            <option value="active">Active constructions</option>
            <option value="newly_activated">Newly activated (7 days)</option>
            <option value="overdue">Delayed / overdue</option>
            <option v-for="(label,key) in states" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
        <label class="grid gap-1 text-sm font-semibold">Estate / project
          <select v-model="project" @change="page=1">
            <option value="">All projects</option>
            <option v-for="item in projects" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
        <label class="grid gap-1 text-sm font-semibold">Assigned officer
          <select v-model="officer" @change="page=1">
            <option value="">All officers</option>
            <option v-for="item in officers" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
        <label class="grid gap-1 text-sm font-semibold">Milestone
          <select v-model="milestone" @change="page=1">
            <option value="">All milestones</option>
            <option v-for="item in milestoneOptions" :key="item" :value="item">{{ item }}</option>
          </select>
        </label>
        <label class="grid gap-1 text-sm font-semibold">Commenced after
          <input v-model="from" type="date" @change="page=1">
        </label>
        <label class="grid gap-1 text-sm font-semibold">Expected completion before
          <input v-model="to" type="date" @change="page=1">
        </label>
        <div class="flex flex-wrap items-end gap-2">
          <button class="min-h-11 rounded-lg bg-[#173d31] px-4 font-semibold text-white">Search</button>
          <button v-if="status || search || project || officer || milestone || from || to" type="button"
            class="min-h-11 rounded-lg border border-[#b9ccc1] px-3 font-semibold" @click="status='';search='';searchInput='';project='';officer='';milestone='';from='';to='';page=1">
            Clear filters
          </button>
        </div>
      </form>

      <p v-if="requestStatus==='pending' && !data" role="status">Loading construction records…</p>
      <p v-else-if="error" role="alert">Construction records could not be loaded. <button type="button" @click="refresh()">Retry</button></p>
      <p v-else-if="!data?.records.length">No construction records match these filters.</p>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[70rem] text-left text-sm">
          <thead class="bg-[#f3f7f4] text-[#355246]">
            <tr><th class="p-3">Client / reference</th><th class="p-3">Estate / unit</th><th class="p-3">Advisor / officer</th>
              <th class="p-3">Current milestone</th><th class="p-3">Progress</th><th class="p-3">Dates / status</th><th class="p-3">Updated</th><th class="p-3">Action</th></tr>
          </thead>
          <tbody>
            <tr v-for="record in data.records" :key="record.id" class="border-t border-[#e5ece8] align-top">
              <td class="p-3"><strong>{{ relation(record.customers)?.full_name ?? 'Client' }}</strong><br>
                <span class="text-xs text-[#5b6d62]">{{ relation(record.client_accounts)?.account_number }}</span></td>
              <td class="p-3">{{ relation(record.property_projects)?.name }}<br>
                <span class="text-xs text-[#5b6d62]">{{ record.property_type }} · {{ record.property_unit || 'Unit not specified' }}</span></td>
              <td class="p-3">{{ name(record.advisor) }}<br><span class="text-xs text-[#5b6d62]">{{ name(record.assigned_officer) }}</span></td>
              <td class="p-3">{{ currentMilestone(record)?.name ?? states[record.status] }}
                <span v-if="isOverdue(record)" class="mt-1 block text-xs font-semibold text-[#9d3026]">Overdue</span></td>
              <td class="p-3"><strong>{{ Number(record.overall_progress).toFixed(0) }}%</strong>
                <div class="mt-1 h-2 w-24 rounded bg-[#e7ece9]"><div class="h-2 rounded bg-[#c79a24]" :style="{width:record.overall_progress+'%'}" /></div></td>
              <td class="p-3">{{ record.commencement_date ? formatDate(record.commencement_date) : 'Not commenced' }}<br>
                <span class="text-xs text-[#5b6d62]">{{ states[record.status] }}</span></td>
              <td class="p-3">{{ formatDate(record.updated_at) }}</td>
              <td class="p-3"><NuxtLink class="font-semibold text-[#20513d] underline underline-offset-2" :to="'/dashboard/construction/'+record.id">Open record</NuxtLink></td>
            </tr>
          </tbody>
        </table>
      </div>
      <nav v-if="data && data.total > 20" class="flex items-center gap-4" aria-label="Construction pages">
        <button type="button" :disabled="page<=1" @click="page--">Previous</button><span>Page {{ page }}</span>
        <button type="button" :disabled="page*20>=data.total" @click="page++">Next</button>
      </nav>
    </section>
  </div>
</template>
