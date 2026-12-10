<script setup lang="ts">
import { formatDate } from '~/utils/roles'

definePageMeta({ middleware:'workspace',layout:'workspace' })
const auth = useAuthStore()
if (auth.role !== 'customer') throw createError({ statusCode:403 })
const route = useRoute()
const id = String(route.params.id)
const request = useErpApi()
type Progress = {
  id:string; clientReference:string; project:string; location:string; propertyType:string; propertyUnit:string | null
  trackingType:string; status:string; progress:number; currentStage:string | null; commencementDate:string | null
  expectedCompletionDate:string | null; updatedAt:string
  advisor:{ name:string;email:string | null;phone:string | null } | null
  milestones:{ sequence:number;name:string;description:string;plannedCompletion:string | null;progress:number;status:string;updatedAt:string }[]
  reports:{ periodStart:string;periodEnd:string;progress:number;summary:string;publishedAt:string }[]
  media:{ id:string;title:string;category:string;createdAt:string }[]
}
const { data,error,status,refresh } = await useLazyAsyncData(
  'client-construction-' + id,
  () => request<Progress>('/api/construction/client',{ query:{ id } }),
  { server:false },
)
const pageError = computed(() => error.value ? 'Published property progress could not be loaded.' : '')
const statuses:Record<string,string> = {
  awaiting_commencement:'Awaiting commencement',in_progress:'In progress',delayed:'Delayed',
  on_hold:'On hold',construction_completed:'Construction completed',awaiting_handover:'Awaiting handover',
  handed_over:'Handed over',not_applicable:'Construction tracking not applicable',
}
async function openMedia(documentId:string) {
  try {
    const result = await request<{url:string}>('/api/construction/'+id+'/documents/'+documentId)
    window.open(result.url,'_blank','noopener,noreferrer')
  } catch {
    mediaError.value = 'This published item could not be opened.'
  }
}
const mediaError = ref('')
</script>

<template>
  <div class="grid gap-5">
    <NuxtLink to="/portal/progress" class="w-fit font-semibold text-[#20513d] underline">← My property progress</NuxtLink>
    <p v-if="status==='pending' && !data" role="status">Loading property update…</p>
    <section v-else-if="pageError" class="rounded-xl border border-[#e5c7c2] bg-white p-5" role="alert">
      {{ pageError }} <button type="button" @click="refresh()">Retry</button>
    </section>
    <template v-else-if="data">
      <header class="grid gap-4 rounded-2xl bg-[#173d31] p-6 text-white md:grid-cols-[minmax(0,1fr)_12rem] md:items-end">
        <div>
          <p class="text-sm font-semibold text-[#e2c76f]">{{ data.clientReference }}</p>
          <h1 class="mt-2">{{ data.project }}</h1>
          <p class="mt-1 text-[#deebe3]">{{ data.location }} · {{ data.propertyType }} · {{ data.propertyUnit || 'Unit pending' }}</p>
          <p class="mt-3 text-sm text-[#deebe3]">{{ statuses[data.status] }}</p>
          <p v-if="data.currentStage" class="mt-1 text-sm text-[#deebe3]">Current stage: {{ data.currentStage }}</p>
        </div>
        <div class="grid gap-2">
          <strong class="text-4xl tabular-nums">{{ Math.round(data.progress) }}%</strong>
          <div class="h-3 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label="Published overall construction progress" :aria-valuenow="Math.round(data.progress)" aria-valuemin="0" aria-valuemax="100">
            <div class="h-full rounded-full bg-[#d7b442]" :style="{width:Math.round(data.progress)+'%'}" />
          </div>
        </div>
      </header>

      <div class="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(17rem,.65fr)]">
        <section class="grid content-start gap-4 rounded-xl border border-[#dce7e0] bg-white p-5">
          <h2>Construction timeline</h2>
          <p v-if="data.trackingType==='not_applicable'" class="text-sm text-[#52675b]">
            This property is not configured for building construction tracking.
          </p>
          <p v-else-if="!data.milestones.length" class="text-sm text-[#52675b]">
            Project updates will appear here after the Project Department publishes them.
          </p>
          <ConstructionTimeline v-else :milestones="data.milestones" :overall-progress="data.progress" readonly />
          <dl class="grid gap-3 sm:grid-cols-2">
            <div class="rounded-lg bg-[#f3f7f4] p-3"><dt class="text-sm text-[#52675b]">Commencement</dt><dd class="font-semibold">{{ formatDate(data.commencementDate) }}</dd></div>
            <div class="rounded-lg bg-[#f3f7f4] p-3"><dt class="text-sm text-[#52675b]">Estimated completion</dt><dd class="font-semibold">{{ formatDate(data.expectedCompletionDate) }}</dd></div>
            <div class="rounded-lg bg-[#f3f7f4] p-3"><dt class="text-sm text-[#52675b]">Last update</dt><dd class="font-semibold">{{ formatDate(data.updatedAt) }}</dd></div>
            <div class="rounded-lg bg-[#f3f7f4] p-3"><dt class="text-sm text-[#52675b]">Handover</dt><dd class="font-semibold">{{ data.status==='handed_over' ? 'Handed over' : data.status==='awaiting_handover' ? 'Awaiting handover' : 'Not ready' }}</dd></div>
          </dl>
        </section>
        <aside class="grid content-start gap-4">
          <section v-if="data.advisor" class="grid gap-2 rounded-xl border border-[#dce7e0] bg-white p-5">
            <h2>Your Investment Advisor</h2><strong>{{ data.advisor.name }}</strong>
            <a v-if="data.advisor.phone" :href="'tel:'+data.advisor.phone">Call {{ data.advisor.phone }}</a>
            <a v-if="data.advisor.email" :href="'mailto:'+data.advisor.email">{{ data.advisor.email }}</a>
          </section>
          <section class="grid gap-3 rounded-xl border border-[#dce7e0] bg-white p-5">
            <h2>Published weekly reports</h2>
            <p v-if="!data.reports.length" class="text-sm text-[#52675b]">No weekly reports have been published yet.</p>
            <article v-for="report in data.reports" :key="report.periodStart" class="grid gap-1 border-t border-[#e6eee9] pt-3">
              <strong>{{ formatDate(report.periodStart) }} – {{ formatDate(report.periodEnd) }}</strong>
              <p>{{ report.summary }}</p><small>{{ Math.round(report.progress) }}% overall · Published {{ formatDate(report.publishedAt) }}</small>
            </article>
          </section>
          <section class="grid gap-3 rounded-xl border border-[#dce7e0] bg-white p-5">
            <h2>Published photos and videos</h2>
            <p v-if="mediaError" role="alert">{{ mediaError }}</p>
            <p v-if="!data.media.length" class="text-sm text-[#52675b]">No media has been published yet.</p>
            <button v-for="item in data.media" :key="item.id" type="button" class="flex min-h-11 items-center justify-between gap-2 border-t border-[#e6eee9] pt-2 text-left font-semibold text-[#20513d] underline"
              @click="openMedia(item.id)">{{ item.title }} <span class="text-xs">{{ item.category.replaceAll('_',' ') }}</span></button>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>
