<script setup lang="ts">
import { formatApprovedDiscount, formatDate, formatNaira } from '~/utils/roles'
import { workspaceOverview } from '~/utils/workspace-overview'
import { saleStages as stages } from '~~/shared/sale-stages'
import { directorApprovalStatuses } from '~~/shared/concession-stages'

const props = defineProps<{ title: string }>()
const NuxtLink = resolveComponent('NuxtLink')
const countBadge = 'inline-block rounded-full bg-[#eaf3ed] px-2 py-0.5 align-middle text-xs text-[#2a614b]'
const filterButton = 'min-h-11 cursor-pointer rounded-lg border border-[#b9ccc1] px-3.5 py-2 font-semibold text-[#20513d] hover:bg-[#eaf3ed]'
const viewButton = 'flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-semibold text-[#476357] aria-pressed:bg-white aria-pressed:text-[#163e2f] aria-pressed:shadow-sm'
const metricGrid = 'grid grid-cols-[repeat(auto-fit,minmax(min(10rem,100%),1fr))] gap-2.5'
const metricCard = 'grid min-w-0 content-start gap-1 rounded-lg bg-[#f2f7f4] px-3.5 [&>dt]:text-sm [&>dt]:font-semibold [&>dt] [&>dd]:font-bold [&>dd]:text-[#173b2e] [&>dd]:tabular-nums'
const disclosure = 'w-fit cursor-pointer py-1 font-semibold text-[#20513d]'
const financeCell = 'tabular-nums @max-[40rem]:col-span-full @max-[40rem]:flex! @max-[40rem]:justify-between @max-[40rem]:gap-2 [&>span]:hidden @max-[40rem]:[&>span]:inline @max-[40rem]:[&>span]:text-sm @max-[40rem]:[&>span]:text-[#456257]'
const auth = useAuthStore()
const finance = computed(() => auth.role === 'finance_officer')
const client = useSupabase()
const request = useErpApi()
type Stage = keyof typeof stages
type Sale = {
  id: string; reference_number: string; stage: Stage; standard_price: number
  final_price: number | null; payment_status: string; created_at: string; concession_status: string | null
  approved_amount?: number | null
  hasAllocationMap?: boolean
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
  admin_officer: ['pending_applications','pending_agreements','pending_documentation','new_prospects','unassigned_enquiries','pending_concessions','approved_concessions','issued_offers','upcoming_inspections'],
  finance_officer: ['pending_payments','verified_revenue','outstanding','expected_revenue','approved_concession_value','confirmed_payments','partial_payments','pending_agreements'],
  director: ['director_queue','counteroffers_awaiting_reply','approved_concessions','rejected_concessions','proposed_concession_value','approved_concession_value','expected_revenue','verified_revenue','outstanding'],
  coo: ['active_sales','pending_concessions','pending_applications','pending_payments','pending_agreements','pending_documentation','completed_sales'],
  legal_officer: ['pending_documentation','completed_sales'],
  project_officer: [],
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
const recentNotifications = computed(() => {
  const unreadIds = new Set(unread.value.map(item => item.id))
  return (data.value?.notifications ?? []).filter(item => !unreadIds.has(item.id))
})
function notificationAction(item: WorkspaceNotification) {
  const link = item.link
  if (auth.isStaff && link?.startsWith('/dashboard/memos?thread=')) return 'Open memo'
  if (link?.startsWith('/dashboard/administration#finance-access-requests')) return 'Review access request'
  if (link?.startsWith('/transactions/') && link.endsWith('#client-project-map')) return 'View allocation map'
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
  <div class="@container grid min-w-0 gap-4 lg:gap-6">
  <header class="flex flex-wrap items-end justify-between gap-5 rounded-2xl bg-[#173d31] p-[clamp(1.25rem,3vw,2.25rem)] text-white">
    <div>
      <h1>{{ props.title }}</h1>
      <p class="mt-2 max-w-[46ch] text-[#deebe3]">{{ overview.description }}</p>
    </div>
    <nav class="flex flex-wrap gap-x-4 gap-y-2 [&>a]:py-2 [&>a]:text-sm [&>a]:text-white! [&>a]:underline [&>a]:underline-offset-4" aria-label="On this page">
      <a href="#workspace-actions">Quick actions</a>
      <a href="#workspace-transactions">{{ auth.role === 'customer' ? 'My purchases' : 'Find transactions' }}</a>
      <a :href="unread.length ? '#workspace-unread' : '#workspace-notifications-heading'">Notifications <span v-if="unread.length">({{ unread.length }} unread)</span></a>
    </nav>
  </header>
  <section v-if="unread.length" id="workspace-unread" class="grid scroll-mt-20 gap-3 rounded-xl border border-[#dce7e0] border-s-4 border-s-brand bg-white p-5" aria-labelledby="workspace-unread-title">
    <h2 id="workspace-unread-title" class="flex items-center gap-2 text-brand"><UIcon name="i-lucide-bell" aria-hidden="true" /> Unread notifications</h2>
    <p v-if="notificationError" role="alert">{{ notificationError }}</p>
    <ul class="grid max-h-[min(16rem,45vh)] gap-3 divide-y divide-line overflow-auto py-1 pe-2 [&>li+li]:pt-3 [&_p]:wrap-anywhere" tabindex="0" aria-label="Unread updates">
      <li v-for="item in unread" :key="item.id" class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <strong>{{ item.title }}</strong>
          <p v-if="item.body">{{ item.body }}</p>
        </div>
        <div class="flex flex-wrap items-center gap-4">
          <NuxtLink v-if="item.link && notificationAction(item)" :to="item.link">{{ notificationAction(item) }}</NuxtLink>
          <button type="button" @click="markRead(item.id)">Mark as read</button>
        </div>
      </li>
    </ul>
  </section>
  <div class="grid min-w-0 items-start gap-4 lg:gap-6" :class="{ '@min-[60rem]:grid-cols-[minmax(0,1fr)_minmax(16rem,.48fr)]': data?.metrics && metricKeys.length }">
  <section id="workspace-actions" class="grid min-w-0 scroll-mt-20 gap-3" aria-label="Quick actions">
    <h2>Quick actions</h2>
    <div class="grid grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))] gap-3">
      <component :is="'to' in item ? NuxtLink : 'button'" v-for="item in overview.items" :key="item.label"
        :to="'to' in item ? item.to : undefined" :type="'to' in item ? undefined : 'button'"
        class="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-4 text-left text-[#193f32]! hover:border-[#79aa95] hover:bg-[#f7fbf9] hover:no-underline!" @click="'stage' in item ? showTransactions(item.stage) : 'counteroffers' in item ? showTransactions('', true) : undefined">
        <span class="grid size-8 place-items-center rounded-lg bg-[#e7f2eb]"><UIcon :name="'i-lucide-' + item.icon" aria-hidden="true" /></span>
        <span class="grid gap-1 [&>span]:text-sm [&>span]:text-[#456257]"><strong>{{ item.label }}</strong><span>{{ item.detail }}</span></span>
        <UIcon name="i-lucide-arrow-right" class="mt-1" aria-hidden="true" />
      </component>
    </div>
  </section>
  <section v-if="data?.metrics && metricKeys.length" class="grid min-w-0 gap-3 rounded-xl border border-[#dce7e0] bg-white p-5" aria-label="Workspace summary">
    <h2>At a glance</h2>
    <dl :class="metricGrid">
      <div v-for="key in metricKeys.slice(0, 3)" :key="key" :class="metricCard">
        <dt>{{ metricLabels[key] ?? key.replaceAll('_',' ').replace(/^[a-z]/, letter => letter.toUpperCase()) }}</dt>
        <dd>{{ monetary.has(key) ? formatNaira(data.metrics[key]) : (data.metrics[key] ?? 0) }}</dd>
      </div>
    </dl>
    <details v-if="metricKeys.length > 3">
      <summary :class="disclosure">More workspace metrics</summary>
      <dl :class="metricGrid" class="mt-2.5">
        <div v-for="key in metricKeys.slice(3)" :key="key" :class="metricCard">
          <dt>{{ metricLabels[key] ?? key.replaceAll('_',' ').replace(/^[a-z]/, letter => letter.toUpperCase()) }}</dt>
          <dd>{{ monetary.has(key) ? formatNaira(data.metrics[key]) : (data.metrics[key] ?? 0) }}</dd>
        </div>
      </dl>
    </details>
  </section>
  </div>
  <FinanceAccessRequests v-if="auth.role === 'admin_officer'" />
  <section class="grid min-w-0 gap-3 rounded-xl border border-[#dce7e0] bg-white p-5" aria-labelledby="workspace-transactions-title">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 id="workspace-transactions" ref="transactionsHeading" tabindex="-1" class="scroll-mt-20"><span id="workspace-transactions-title">Transactions</span> <small v-if="data" :class="countBadge" class="ms-1">{{ data.total }}</small></h2>
      <button v-if="auth.role === 'director'" type="button" :class="filterButton" :aria-pressed="counteroffers" @click="toggleCounteroffers">
        {{ counteroffers ? 'Show all transactions' : 'Find concessions to counter' }}
      </button>
      <div v-if="!finance" class="flex gap-1 rounded-lg border border-[#deebe3] bg-[#f3f7f4] p-1" role="group" aria-label="Transaction view">
        <button type="button" :class="viewButton" :aria-pressed="!pipeline" @click="pipeline = false">
          <UIcon class="size-4" name="i-lucide-list" aria-hidden="true" /> Table
        </button>
        <button type="button" :class="viewButton" :aria-pressed="pipeline" @click="pipeline = true">
          <UIcon class="size-4" name="i-lucide-columns-3" aria-hidden="true" /> Pipeline
        </button>
      </div>
    </div>
    <form class="flex flex-wrap items-end gap-3 rounded-lg bg-[#f3f7f4] p-3 [&>label]:min-w-0 @max-[40rem]:[&>label]:basis-full" @submit.prevent="filter">
      <label v-if="!finance">Stage
        <select v-model="stage" @change="page = 1; counteroffers = false">
          <option value="">All stages</option>
          <option v-for="(name, key) in stages" :key="key" :value="key">{{ name }}</option>
        </select>
      </label>
      <label class="grow basis-52">Transaction reference <input v-model.trim="searchInput" name="reference" maxlength="40" pattern="[a-zA-Z0-9_-]*" placeholder="e.g. TRX-2026-01"></label>
      <button :class="filterButton">Search</button>
      <button v-if="stage || search || counteroffers" type="button" :class="filterButton" @click="showTransactions()">Clear filters</button>
    </form>
    <p v-if="counteroffers || stage" class="text-sm text-[#435c50]">
      {{ counteroffers ? 'Showing concessions for Director review and counteroffers awaiting a response.' : 'Showing stage: ' + stages[stage as Stage] }}
    </p>
    <details v-if="data && auth.isStaff && !finance && auth.role !== 'project_officer'">
      <summary :class="disclosure">View sales by stage</summary>
      <div class="mt-2.5 flex flex-wrap gap-1 rounded-lg border border-[#deebe3] bg-[#f3f7f4] p-1">
        <button v-for="(name,key) in stages" :key="key" type="button" :class="viewButton" :aria-pressed="stage === key"
          @click="showTransactions(stage === key ? '' : key)">
          {{ name }} <span :class="countBadge">{{ data.counts[key] ?? 0 }}</span>
        </button>
      </div>
    </details>
    <p v-if="status === 'pending'" role="status">Loading transactions…</p>
    <p v-else-if="error" role="alert">The workspace could not be loaded. <button type="button" @click="refresh()">Retry</button></p>
    <p v-else-if="!data?.transactions.length">{{ counteroffers && !search && !stage
      ? 'No concessions are ready for a counteroffer. The HOD must forward a negotiation for Director review first.'
      : 'No transactions match this view.' }}</p>
    <div v-else-if="pipeline" class="grid grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))] gap-4">
      <article v-for="group in pipelineStages" :key="group.key" class="grid gap-3 rounded-xl border border-[#dce7e0] bg-white p-5">
        <h3>{{ group.name }}</h3>
        <div v-for="sale in group.sales" :key="sale.id" class="grid gap-1">
          <NuxtLink :to="'/transactions/' + sale.id">
            {{ sale.reference_number }} · {{ finance ? sale.customers?.full_name || sale.property_projects?.name : sale.property_projects?.name }}
          </NuxtLink>
          <NuxtLink v-if="sale.hasAllocationMap" :to="'/transactions/' + sale.id + '#client-project-map'" class="text-sm font-semibold underline">View allocation map</NuxtLink>
        </div>
      </article>
    </div>
    <div v-else class="overflow-x-auto">
      <table class="@max-[40rem]:block">
        <thead class="@max-[40rem]:sr-only"><tr><th>Reference</th><th v-if="finance">Prospect or client</th><th>Project</th><th>Stage</th>
          <template v-if="finance"><th>Listed price</th><th>Expected payment</th><th>Approved discount</th></template>
          <th v-else>Price</th><th>Opened</th><th v-if="auth.role === 'director'">Concession</th></tr></thead>
        <tbody class="@max-[40rem]:block">
          <tr v-for="sale in data.transactions" :key="sale.id"
            class="@max-[40rem]:mb-2 @max-[40rem]:grid @max-[40rem]:grid-cols-[minmax(0,1fr)_auto] @max-[40rem]:gap-x-3 @max-[40rem]:gap-y-1 @max-[40rem]:rounded-lg @max-[40rem]:border @max-[40rem]:border-[#dce7e0] @max-[40rem]:p-3
              @max-[40rem]:[&>td]:block @max-[40rem]:[&>td]:border-0! @max-[40rem]:[&>td]:p-0!">
            <td class="wrap-anywhere [&>a]:font-bold [&>a]:underline [&>a]:underline-offset-3 @max-[40rem]:text-sm">
              <NuxtLink :to="'/transactions/' + sale.id">{{ sale.reference_number }}</NuxtLink>
              <NuxtLink v-if="sale.hasAllocationMap" :to="'/transactions/' + sale.id + '#client-project-map'" class="mt-1 block text-sm">View allocation map</NuxtLink>
            </td>
            <td v-if="finance" class="wrap-anywhere @max-[40rem]:col-span-full @max-[40rem]:font-semibold">{{ sale.customers?.full_name || '—' }}</td>
            <td class="wrap-anywhere @max-[40rem]:col-span-full @max-[40rem]:row-start-1 @max-[40rem]:font-bold">{{ sale.property_projects?.name }}</td>
            <td><span class="inline-block rounded-lg bg-[#ebf4ef] px-2 py-1 text-xs font-semibold whitespace-nowrap text-[#295644]">{{ stages[sale.stage] }}</span></td>
            <template v-if="finance">
              <td :class="financeCell"><span>Listed price</span>{{ formatNaira(sale.standard_price) }}</td>
              <td :class="financeCell"><span>Expected payment</span>{{ sale.final_price == null ? 'Pending agreement' : formatNaira(sale.final_price) }}</td>
              <td :class="financeCell"><span>Approved discount</span>{{ formatApprovedDiscount(sale.standard_price, sale.approved_amount) }}</td>
            </template>
            <td v-else class="tabular-nums">{{ formatNaira(sale.final_price ?? sale.standard_price) }}</td>
            <td class="@max-[40rem]:text-sm">{{ formatDate(sale.created_at) }}</td>
            <td v-if="auth.role === 'director'" class="@max-[40rem]:col-span-full @max-[40rem]:empty:hidden">
              <NuxtLink v-if="sale.stage === 'concession' && directorApprovalStatuses.has(sale.concession_status ?? '')"
                :to="{ path: '/transactions/' + sale.id, query: { action: 'approve' } }" class="inline-flex cursor-pointer justify-center rounded-lg bg-brand px-4 py-2.5 font-semibold text-white! disabled:cursor-wait disabled:opacity-55">
                Approve price
              </NuxtLink>
              <NuxtLink v-if="canCounteroffer(sale)" :to="{ path: '/transactions/' + sale.id, query: { action: 'counteroffer' } }" class="inline-flex cursor-pointer justify-center rounded-lg bg-brand px-4 py-2.5 font-semibold text-white! disabled:cursor-wait disabled:opacity-55">
                Counter concession
              </NuxtLink>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <nav v-if="data && data.total > 20" aria-label="Transaction pages" class="flex flex-wrap items-center gap-4">
      <button type="button" :disabled="page <= 1" @click="page--">Previous</button>
      <span>Page {{ page }}</span>
      <button type="button" :disabled="page * 20 >= data.total" @click="page++">Next</button>
    </nav>
  </section>
  <section class="grid gap-3 rounded-xl border border-[#dce7e0] bg-white p-5" aria-labelledby="workspace-notifications-heading">
    <h2 id="workspace-notifications-heading" class="scroll-mt-20">Recent notifications</h2>
    <p v-if="notificationError && !unread.length" role="alert">{{ notificationError }}</p>
    <p v-if="status === 'pending' && !data" role="status">Loading notifications…</p>
    <p v-else-if="!recentNotifications.length">{{ unread.length ? 'No other recent notifications.' : 'No recent notifications.' }}</p>
    <article v-for="item in recentNotifications" :key="item.id" class="border-t border-[#e6eee9] py-2.5" :class="{ 'rounded-md bg-[#f1f7f3] px-3': !item.is_read }">
      <strong>{{ item.title }}</strong>
      <p>{{ item.body }}</p>
      <div class="flex flex-wrap items-center gap-4">
        <NuxtLink v-if="item.link && notificationAction(item)" :to="item.link">{{ notificationAction(item) }}</NuxtLink>
        <button v-if="!item.is_read" type="button" @click="markRead(item.id)">Mark as read</button>
      </div>
    </article>
  </section>
  </div>
</template>
