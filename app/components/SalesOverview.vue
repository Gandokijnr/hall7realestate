<script setup lang="ts">
import { formatApprovedDiscount, formatDate, formatNaira } from '~/utils/roles'
import { workspaceOverview } from '~/utils/workspace-overview'
import { saleStages as stages } from '~~/shared/sale-stages'
import { directorApprovalStatuses } from '~~/shared/concession-stages'

const props = defineProps<{ title: string }>()
const NuxtLink = resolveComponent('NuxtLink')
const auth = useAuthStore()
const finance = computed(() => auth.role === 'finance_officer')
const client = useSupabase()
const request = useErpApi()
type Stage = keyof typeof stages
type Sale = {
  id: string; reference_number: string; stage: Stage; standard_price: number
  final_price: number | null; payment_status: string; created_at: string; concession_status: string | null
  approved_amount?: number | null
  customers?: { full_name: string } | null
  property_projects: { name: string; location: string } | null
}
type Workspace = {
  transactions: Sale[]; total: number
  counts: Partial<Record<Stage, number>>
  metrics?: Record<string, number | null>
  notifications: WorkspaceNotification[]
  unreadNotifications?: WorkspaceNotification[]
}
type WorkspaceNotification = { id:string; title:string; body:string | null; link:string | null; is_read:boolean }
const page = ref(1)
const stage = ref('')
const search = ref('')
const searchInput = ref('')
const pipeline = ref(false)
const counteroffers = ref(false)
const overview = computed(() => workspaceOverview[auth.role])
const transactionsHeading = ref<HTMLElement>()
function showTransactions(nextStage = '', showCounteroffers = false) {
  stage.value = nextStage
  counteroffers.value = showCounteroffers
  searchInput.value = ''
  search.value = ''
  pipeline.value = false
  page.value = 1
  transactionsHeading.value?.focus({ preventScroll: true })
  transactionsHeading.value?.scrollIntoView({ block: 'start' })
}
function toggleCounteroffers() {
  showTransactions('', !counteroffers.value)
}
function canCounteroffer(sale: Sale) {
  return auth.role === 'director' && ['pending_director_approval', 'counteroffer_proposed'].includes(sale.concession_status ?? '')
}
const metricKeys = computed(() => ({
  ia: ['new_prospects','active_sales','pending_concessions','approved_concessions','pending_applications','issued_offers','pending_payments','confirmed_payments','pending_agreements','completed_sales','upcoming_inspections'],
  hod: ['advisors','new_prospects','unassigned_enquiries','active_sales','pending_concessions','pending_applications','completed_sales'],
  admin_officer: ['new_prospects','unassigned_enquiries','pending_concessions','approved_concessions','pending_applications','issued_offers','pending_agreements','pending_documentation','upcoming_inspections'],
  finance_officer: ['expected_revenue','approved_concession_value','pending_payments','confirmed_payments','partial_payments','verified_revenue','outstanding','pending_agreements'],
  director: ['director_queue','counteroffers_awaiting_reply','approved_concessions','rejected_concessions','proposed_concession_value','approved_concession_value','expected_revenue','verified_revenue','outstanding'],
  coo: ['active_sales','pending_concessions','pending_applications','pending_payments','pending_agreements','pending_documentation','completed_sales'],
  legal_officer: ['pending_documentation','completed_sales'],
  super_admin: ['active_sales','completed_sales'],
  customer: [],
})[auth.role])
const monetary = new Set(['expected_revenue','proposed_concession_value','approved_concession_value','verified_revenue','outstanding'])
const metricLabels: Record<string,string> = {
  director_queue:'Concessions for Director review',
  counteroffers_awaiting_reply:'Counteroffers awaiting client reply',
  proposed_concession_value:'Total proposed discounts',
  approved_concession_value:'Total approved discounts',
  rejected_concessions:'Prices rejected by Director',
  pending_documentation:'Investment documents pending',
  outstanding:'Outstanding balance',
}
const { data, error, status, refresh } = await useLazyAsyncData('workspace-' + auth.profile?.id, () => request<Workspace>('/api/workspace', {
  query: { page: page.value, stage: stage.value || undefined, search: search.value || undefined, counteroffers: counteroffers.value ? 'true' : undefined },
}), { server: false, watch: [page, stage, search, counteroffers] })
const notificationError = ref('')
const unread = computed(() => data.value?.unreadNotifications ?? (data.value?.notifications ?? []).filter(item => !item.is_read))
function notificationAction(item: WorkspaceNotification) {
  const link = item.link
  if (auth.isStaff && link?.startsWith('/dashboard/memos?thread=')) return 'Open memo'
  if (link?.startsWith('/transactions/')) return item.title === 'New prospect registered' ? 'Open prospect' : 'Open transaction'
  if (link === '/dashboard/intake' || link === '/portal/intake') return 'Open record'
}
const pipelineStages = computed(() => Object.entries(stages).flatMap(([key, name]) => {
  const sales = (data.value?.transactions ?? []).filter(sale => sale.stage === key)
  return sales.length ? [{ key, name, sales }] : []
}))
let removeSubscription: (() => void) | undefined
onMounted(() => {
  const userId = auth.profile?.id
  if (!userId) return
  const channel = client.channel('workspace-notifications-' + userId)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + userId },
      () => { void refresh({ dedupe: 'defer' }) })
    .subscribe()
  removeSubscription = () => { void client.removeChannel(channel) }
})
onBeforeUnmount(() => removeSubscription?.())

async function markRead(id: string) {
  notificationError.value = ''
  try {
    await request('/api/notifications/' + id, { method: 'PUT' })
    await refresh()
  } catch {
    notificationError.value = 'The notification could not be marked as read.'
  }
}
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(searchInput, (value) => {
  clearTimeout(searchTimer)
  if (value && !/^[\w-]{1,40}$/.test(value)) return
  searchTimer = setTimeout(() => filter(), 300)
})
onBeforeUnmount(() => clearTimeout(searchTimer))
function filter() {
  clearTimeout(searchTimer)
  page.value = 1
  search.value = searchInput.value.trim()
}
</script>

<template>
  <header class="overview-banner">
    <div>
      <h1>{{ props.title }}</h1>
      <p>{{ overview.description }}</p>
    </div>
    <nav class="overview-jump" aria-label="On this page">
      <a href="#workspace-transactions">{{ auth.role === 'customer' ? 'My purchases' : 'Find transactions' }}</a>
      <a :href="unread.length ? '#workspace-unread' : '#workspace-notifications'">Notifications <span v-if="unread.length">(unread)</span></a>
    </nav>
  </header>
  <section v-if="unread.length" id="workspace-unread" class="panel stack notice-unread" aria-labelledby="workspace-unread-title">
    <h2 id="workspace-unread-title"><UIcon name="i-lucide-bell" aria-hidden="true" /> Unread notifications</h2>
    <p v-if="notificationError" role="alert">{{ notificationError }}</p>
    <ul class="unread-list stack" tabindex="0" aria-label="Unread updates">
      <li v-for="item in unread" :key="item.id" class="overview-heading">
        <div>
          <strong>{{ item.title }}</strong>
          <p v-if="item.body">{{ item.body }}</p>
        </div>
        <div class="actions">
          <NuxtLink v-if="item.link && notificationAction(item)" :to="item.link">{{ notificationAction(item) }}</NuxtLink>
          <button type="button" @click="markRead(item.id)">Mark as read</button>
        </div>
      </li>
    </ul>
  </section>
  <section class="stack" aria-label="Quick actions">
    <h2>Quick actions</h2>
    <div class="work-grid">
      <component :is="'to' in item ? NuxtLink : 'button'" v-for="item in overview.items" :key="item.label"
        :to="'to' in item ? item.to : undefined" :type="'to' in item ? undefined : 'button'"
        class="panel work-item" @click="'stage' in item ? showTransactions(item.stage) : 'counteroffers' in item ? showTransactions('', true) : undefined">
        <span class="work-icon"><UIcon :name="'i-lucide-' + item.icon" aria-hidden="true" /></span>
        <span class="work-copy"><strong>{{ item.label }}</strong><span>{{ item.detail }}</span></span>
        <UIcon name="i-lucide-arrow-right" class="work-arrow" aria-hidden="true" />
      </component>
    </div>
  </section>
  <section v-if="data?.metrics && metricKeys.length" class="panel stack overview-summary" aria-label="Workspace summary">
    <h2>At a glance</h2>
    <dl class="overview-metrics">
      <div v-for="key in metricKeys.slice(0, 3)" :key="key" class="overview-metric">
        <dt>{{ metricLabels[key] ?? key.replaceAll('_',' ').replace(/^[a-z]/, letter => letter.toUpperCase()) }}</dt>
        <dd>{{ monetary.has(key) ? formatNaira(data.metrics[key]) : (data.metrics[key] ?? 0) }}</dd>
      </div>
    </dl>
    <details v-if="metricKeys.length > 3">
      <summary>More workspace metrics</summary>
      <dl class="overview-metrics">
        <div v-for="key in metricKeys.slice(3)" :key="key" class="overview-metric">
          <dt>{{ metricLabels[key] ?? key.replaceAll('_',' ').replace(/^[a-z]/, letter => letter.toUpperCase()) }}</dt>
          <dd>{{ monetary.has(key) ? formatNaira(data.metrics[key]) : (data.metrics[key] ?? 0) }}</dd>
        </div>
      </dl>
    </details>
  </section>
  <section class="panel stack" aria-label="Transactions">
    <div class="overview-heading">
      <h2 id="workspace-transactions" ref="transactionsHeading" tabindex="-1">Transactions <small v-if="data" class="overview-count">{{ data.total }}</small></h2>
      <button v-if="auth.role === 'director'" type="button" class="overview-search" :aria-pressed="counteroffers" @click="toggleCounteroffers">
        {{ counteroffers ? 'Show all transactions' : 'Find concessions to counter' }}
      </button>
      <div class="view-controls" role="group" aria-label="Transaction view">
        <button type="button" :aria-pressed="!pipeline" @click="pipeline = false">
          <UIcon name="i-lucide-list" aria-hidden="true" /> Table
        </button>
        <button type="button" :aria-pressed="pipeline" @click="pipeline = true">
          <UIcon name="i-lucide-columns-3" aria-hidden="true" /> Pipeline
        </button>
      </div>
    </div>
    <form class="actions overview-filters" @submit.prevent="filter">
      <label>Stage
        <select v-model="stage" @change="page = 1; counteroffers = false">
          <option value="">All stages</option>
          <option v-for="(name, key) in stages" :key="key" :value="key">{{ name }}</option>
        </select>
      </label>
      <label>Transaction reference <input v-model.trim="searchInput" name="reference" maxlength="40" pattern="[a-zA-Z0-9_-]*" placeholder="e.g. TRX-2026-01"></label>
      <button class="overview-search">Search</button>
      <button v-if="stage || search || counteroffers" type="button" class="overview-search" @click="showTransactions()">Clear filters</button>
    </form>
    <p v-if="counteroffers || stage" class="overview-filter-status">
      {{ counteroffers ? 'Showing concessions for Director review and counteroffers awaiting a response.' : 'Showing stage: ' + stages[stage as Stage] }}
    </p>
    <details v-if="data && auth.isStaff" class="overview-stage-counts">
      <summary>View sales by stage</summary>
      <div class="view-controls stage-controls">
        <button v-for="(name,key) in stages" :key="key" type="button" :aria-pressed="stage === key"
          @click="showTransactions(stage === key ? '' : key)">
          {{ name }} <span class="overview-count">{{ data.counts[key] ?? 0 }}</span>
        </button>
      </div>
    </details>
    <p v-if="status === 'pending'" role="status">Loading transactions…</p>
    <p v-else-if="error" role="alert">The workspace could not be loaded. <button type="button" @click="refresh()">Retry</button></p>
    <p v-else-if="!data?.transactions.length">{{ counteroffers && !search && !stage
      ? 'No concessions are ready for a counteroffer. The HOD must forward a negotiation for Director review first.'
      : 'No transactions match this view.' }}</p>
    <div v-else-if="pipeline" class="cards">
      <article v-for="group in pipelineStages" :key="group.key" class="panel stack">
        <h3>{{ group.name }}</h3>
        <NuxtLink v-for="sale in group.sales" :key="sale.id" :to="'/transactions/' + sale.id">
          {{ sale.reference_number }} · {{ finance ? sale.customers?.full_name || sale.property_projects?.name : sale.property_projects?.name }}
        </NuxtLink>
      </article>
    </div>
    <div v-else class="table-wrap">
      <table>
        <thead><tr><th>Reference</th><th v-if="finance">Prospect or client</th><th>Project</th><th>Stage</th>
          <template v-if="finance"><th>Listed price</th><th>Expected payment</th><th>Approved discount</th></template>
          <th v-else>Price</th><th>Opened</th><th v-if="auth.role === 'director'">Concession</th></tr></thead>
        <tbody>
          <tr v-for="sale in data.transactions" :key="sale.id">
            <td class="record-reference"><NuxtLink :to="'/transactions/' + sale.id">{{ sale.reference_number }}</NuxtLink></td>
            <td v-if="finance" class="record-customer">{{ sale.customers?.full_name || '—' }}</td>
            <td class="record-project">{{ sale.property_projects?.name }}</td>
            <td><span class="stage-pill">{{ stages[sale.stage] }}</span></td>
            <template v-if="finance">
              <td class="record-price finance-price"><span>Listed price</span>{{ formatNaira(sale.standard_price) }}</td>
              <td class="record-price finance-price"><span>Expected payment</span>{{ sale.final_price == null ? 'Pending agreement' : formatNaira(sale.final_price) }}</td>
              <td class="record-price finance-price"><span>Approved discount</span>{{ formatApprovedDiscount(sale.standard_price, sale.approved_amount) }}</td>
            </template>
            <td v-else class="record-price">{{ formatNaira(sale.final_price ?? sale.standard_price) }}</td>
            <td class="record-date">{{ formatDate(sale.created_at) }}</td>
            <td v-if="auth.role === 'director'" class="record-action">
              <NuxtLink v-if="sale.stage === 'concession' && directorApprovalStatuses.has(sale.concession_status ?? '')"
                :to="{ path: '/transactions/' + sale.id, query: { action: 'approve' } }" class="button">
                Approve price
              </NuxtLink>
              <NuxtLink v-if="canCounteroffer(sale)" :to="{ path: '/transactions/' + sale.id, query: { action: 'counteroffer' } }" class="button">
                Counter concession
              </NuxtLink>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <nav v-if="data && data.total > 20" aria-label="Transaction pages" class="actions">
      <button type="button" :disabled="page <= 1" @click="page--">Previous</button>
      <span>Page {{ page }}</span>
      <button type="button" :disabled="page * 20 >= data.total" @click="page++">Next</button>
    </nav>
  </section>
  <section class="panel stack" aria-labelledby="workspace-notifications">
    <h2 id="workspace-notifications">Notifications</h2>
    <p v-if="notificationError && !unread.length" role="alert">{{ notificationError }}</p>
    <p v-if="!data?.notifications.length">No recent notifications.</p>
    <article v-for="item in data?.notifications" :key="item.id" class="overview-notification" :class="{ 'is-unread': !item.is_read }">
      <strong>{{ item.title }}</strong>
      <p>{{ item.body }}</p>
      <div class="actions">
        <NuxtLink v-if="item.link && notificationAction(item)" :to="item.link">{{ notificationAction(item) }}</NuxtLink>
        <button v-if="!item.is_read" type="button" @click="markRead(item.id)">Mark as read</button>
      </div>
    </article>
  </section>
</template>

<style scoped>
.overview-banner { display:flex; flex-wrap:wrap; align-items:end; justify-content:space-between; gap:1.15rem; padding:clamp(1.25rem,3vw,2.25rem); border-radius:1rem; background:#173d31; color:#fff; }
.overview-banner p { margin-top:.45rem; color:#deebe3; max-width:46ch; }
.overview-jump { display:flex; flex-wrap:wrap; gap:.45rem 1rem; }
.overview-jump a { padding-block:.35rem; color:#fff; text-decoration:underline; text-underline-offset:.2em; font-size:.88rem; }
.work-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(16rem,100%),1fr)); gap:.75rem; }
.work-grid .work-item { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:start; gap:.75rem; padding:1rem; text-align:left; color:#193f32; cursor:pointer; }
.work-grid .work-item:hover { border-color:#79aa95; background:#f7fbf9; text-decoration:none; }
.work-icon { display:grid; place-items:center; width:2.1rem; height:2.1rem; border-radius:.55rem; background:#e7f2eb; }
.work-copy { display:grid; gap:.25rem; }
.work-copy span { color:#456257; font-size:.875rem; line-height:1.4; }
.work-arrow { margin-top:.2rem; }
.overview-heading { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:.8rem; }
.overview-metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(10rem,100%),1fr)); gap:.65rem; }
.overview-metric { display:grid; align-content:start; gap:.2rem; min-width:0; padding:.7rem .85rem; border-radius:.55rem; background:#f2f7f4; }
.overview-metric dt { color:#456257; font-size:.85rem; font-weight:600; }
.overview-metric dd { color:#173b2e; font-size:clamp(1.3rem,2.1vw,1.8rem); font-weight:700; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.overview-summary summary, .overview-stage-counts summary { width:fit-content; padding:.2rem 0; color:#20513d; font-weight:650; cursor:pointer; }
.overview-summary details[open] > dl, .overview-stage-counts[open] .stage-controls { margin-top:.65rem; }
#workspace-transactions, #workspace-notifications { scroll-margin-top:5rem; }
.overview-count { display:inline-block; margin-left:.3rem; padding:.18rem .5rem; border-radius:1rem; background:#eaf3ed; color:#2a614b; vertical-align:middle; font-size:.75rem; }
.view-controls { display:flex; gap:.22rem; padding:.2rem; border:1px solid #deebe3; border-radius:.55rem; background:#f3f7f4; }
.view-controls button { display:flex; align-items:center; gap:.35rem; padding:.4rem .6rem; border-radius:.4rem; color:#476357; font-size:.84rem; font-weight:600; cursor:pointer; }
.view-controls button > span { width:.95rem; height:.95rem; }
.view-controls button[aria-pressed="true"] { background:#fff; color:#163e2f; box-shadow:0 1px 3px #122f261a; }
.stage-controls { flex-wrap:wrap; }
.stage-controls button > .overview-count { width:auto; height:auto; }
.overview-filters { align-items:end; gap:.75rem; }
.overview-filter-status { color:#435c50; font-size:.9rem; }
.overview-search { min-height:2.65rem; padding:.45rem .85rem; border:1px solid #b9ccc1; border-radius:.45rem; color:#20513d; font-weight:650; cursor:pointer; }
.overview-search:hover { background:#eaf3ed; }
.stage-pill { display:inline-block; padding:.2rem .5rem; border-radius:.45rem; background:#ebf4ef; color:#295644; font-size:.77rem; font-weight:650; white-space:nowrap; }
.record-reference a { font-weight:700; text-decoration:underline; text-underline-offset:.18em; }
.record-price { font-variant-numeric:tabular-nums; }
.finance-price span { display:none; }
.overview-notification { padding-block:.65rem; border-top:1px solid #e6eee9; }
.overview-notification.is-unread { padding-inline:.75rem; border-radius:.4rem; background:#f1f7f3; }
.notice-unread { border-left:.25rem solid var(--brand); scroll-margin-top:5rem; }
.notice-unread h2 { display:flex; align-items:center; gap:.5rem; color:var(--brand); }
.unread-list { max-height:min(16rem,45vh); overflow:auto; padding:.2rem .35rem .2rem 0; }
.unread-list li + li { border-top:1px solid var(--line); padding-top:.65rem; }
.unread-list li p { overflow-wrap:anywhere; }
@media (max-width: 640px) {
  .overview-filters label { flex:1 1 100%; }
  .table-wrap thead { position:absolute; width:1px; height:1px; clip-path:inset(50%); overflow:hidden; }
  .table-wrap table, .table-wrap tbody, .table-wrap td { display:block; }
  .table-wrap tr { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:.3rem .65rem; padding:.8rem; margin-bottom:.55rem; border:1px solid #dce7e0; border-radius:.55rem; }
  .table-wrap td { border:0; padding:0; }
  .record-reference, .record-date { font-size:.85rem; }
  .record-project { grid-row:1; grid-column:1 / -1; font-weight:700; }
  .record-customer { grid-column:1 / -1; font-weight:650; }
  .table-wrap .finance-price { grid-column:1 / -1; display:flex; justify-content:space-between; gap:.5rem; }
  .finance-price span { display:inline; color:var(--ink-muted); font-size:.85rem; }
  .record-action { grid-column:1 / -1; }
  .record-action:empty { display:none; }
}
</style>
