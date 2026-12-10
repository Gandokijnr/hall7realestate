<script setup lang="ts">
definePageMeta({ middleware:'workspace',layout:'workspace' })
const auth = useAuthStore()
if (auth.role !== 'customer') throw createError({ statusCode:403 })
type PropertyProgress = {
  id:string; clientReference:string; project:string; location:string; propertyType:string
  propertyUnit:string | null; trackingType:string; status:string; progress:number
  expectedCompletionDate:string | null; updatedAt:string
}
const request = useErpApi()
const search = ref('')
const { data,error,status,refresh } = await useLazyAsyncData(
  'client-construction-list-' + auth.profile?.id,
  () => request<{ records:PropertyProgress[] }>('/api/construction/client-list',{ query:{ search:search.value || undefined } }),
  { server:false,watch:[search] },
)
const statusNames:Record<string,string> = {
  awaiting_commencement:'Awaiting commencement',in_progress:'In progress',delayed:'Delayed',
  on_hold:'On hold',construction_completed:'Construction completed',awaiting_handover:'Awaiting handover',
  handed_over:'Handed over',not_applicable:'Not applicable',
}
</script>

<template>
  <div class="grid gap-5">
    <header class="rounded-2xl bg-[#173d31] p-6 text-white">
      <h1>My property progress</h1>
      <p class="mt-2 max-w-[55ch] text-[#deebe3]">Follow published construction updates for your property subscriptions.</p>
    </header>
    <label class="grid max-w-xl gap-1 font-semibold">Find a property
      <input v-model.trim="search" maxlength="100" placeholder="Search by project, client reference or unit">
    </label>
    <p v-if="status==='pending' && !data" role="status">Loading property progress…</p>
    <p v-else-if="error" role="alert">Published progress could not be loaded. <button type="button" @click="refresh()">Retry</button></p>
    <p v-else-if="!data?.records.length" class="rounded-xl border border-[#dce7e0] bg-white p-5">
      Construction progress will appear here after the required deposit is verified and tracking is activated.
    </p>
    <section v-else class="grid gap-3 md:grid-cols-2">
      <article v-for="record in data.records" :key="record.id" class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div><h2 class="text-xl">{{ record.project }}</h2><p class="text-sm text-[#52675b]">{{ record.location }}</p></div>
          <span class="rounded-full bg-[#f7f1df] px-3 py-1 text-xs font-semibold text-[#725614]">{{ statusNames[record.status] }}</span>
        </div>
        <dl class="grid grid-cols-2 gap-3 text-sm">
          <div><dt class="text-[#52675b]">Client reference</dt><dd class="font-semibold">{{ record.clientReference }}</dd></div>
          <div><dt class="text-[#52675b]">Property</dt><dd class="font-semibold">{{ record.propertyType }} · {{ record.propertyUnit || 'Unit pending' }}</dd></div>
          <div><dt class="text-[#52675b]">Progress</dt><dd class="font-semibold">{{ Math.round(record.progress) }}%</dd></div>
          <div><dt class="text-[#52675b]">Expected completion</dt><dd class="font-semibold">{{ record.expectedCompletionDate || 'To be confirmed' }}</dd></div>
        </dl>
        <NuxtLink class="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#173d31] px-4 font-semibold text-white" :to="'/portal/progress/'+record.id">
          View property progress
        </NuxtLink>
      </article>
    </section>
  </div>
</template>
