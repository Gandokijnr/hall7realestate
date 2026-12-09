<script setup lang="ts">
import { formatDateTime } from '~/utils/roles'

interface AccessRequestItem {
  id: string
  customerId: string
  customerName: string
  transactionId: string | null
  transactionReference: string | null
  projectName: string | null
  reason: string
  status: 'pending' | 'approved' | 'rejected' | 'revoked'
  isActive: boolean
  reviewRemarks: string | null
  createdAt: string
  reviewedAt: string | null
  expiresAt: string | null
  requesterName: string
  requesterEmail: string | null
  reviewerName: string | null
}

const auth = useAuthStore()
const request = useErpApi()
const primaryButton = 'inline-flex cursor-pointer justify-center rounded-lg bg-brand px-4 py-2 font-semibold text-white! disabled:cursor-wait disabled:opacity-55'
const secondaryButton = 'min-h-10 cursor-pointer rounded-lg border border-[#b9ccc1] px-3.5 py-2 font-semibold text-[#20513d] hover:bg-[#eaf3ed] disabled:opacity-55'
const countBadge = 'inline-block rounded-full bg-[#eaf3ed] px-2 py-0.5 align-middle text-xs text-[#2a614b]'

const { data, status, error, refresh } = await useLazyAsyncData(
  'finance-access-requests-' + auth.profile?.id,
  () => request<{ requests: AccessRequestItem[] }>('/api/finance-access'),
  { server: false },
)

const remarks = reactive<Record<string, string>>({})
const busyId = ref('')
const feedback = ref('')
const feedbackError = ref('')

const pendingRequests = computed(() => (data.value?.requests ?? []).filter(item => item.status === 'pending'))
const activeGrants = computed(() => (data.value?.requests ?? []).filter(item => item.isActive))
const pastRequests = computed(() => (data.value?.requests ?? []).filter(item => item.status !== 'pending' && !item.isActive))

async function review(item: AccessRequestItem, decision: 'approve' | 'reject' | 'revoke') {
  if (busyId.value) return
  feedback.value = ''
  feedbackError.value = ''
  const note = (remarks[item.id] ?? '').trim()
  if (decision === 'reject' && !note) {
    feedbackError.value = 'Enter a reason in the remarks field before declining a request.'
    return
  }
  const confirmMessage = decision === 'approve'
    ? `Approve 24-hour full client access for ${item.requesterName} (${item.customerName})?`
    : decision === 'reject'
      ? `Decline ${item.requesterName}'s request for ${item.customerName}?`
      : `Revoke ${item.requesterName}'s full client access for ${item.customerName}?`
  if (!window.confirm(confirmMessage)) return

  busyId.value = item.id
  try {
    await request('/api/finance-access/' + item.id + '/review', {
      method: 'POST',
      body: {
        decision,
        remarks: note || undefined,
        durationHours: 24,
      },
    })
    delete remarks[item.id]
    await refresh()
    feedback.value = decision === 'approve'
      ? 'Full client access approved for 24 hours.'
      : decision === 'reject'
        ? 'Access request declined.'
        : 'Full client access revoked.'
  } catch (err) {
    const response = err && typeof err === 'object' && 'data' in err
      ? err.data as { data?: { detail?: string } } | undefined
      : undefined
    feedbackError.value = response?.data?.detail ?? 'The access request could not be updated.'
  } finally {
    busyId.value = ''
  }
}
</script>

<template>
  <section
    id="finance-access-requests"
    class="grid min-w-0 scroll-mt-20 gap-3 rounded-xl border border-[#dce7e0] bg-white p-5"
    aria-labelledby="finance-access-requests-heading"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 id="finance-access-requests-heading">
        Finance access requests
        <small v-if="pendingRequests.length" :class="countBadge" class="ms-1">{{ pendingRequests.length }} pending</small>
      </h2>
    </div>
    <p class="text-sm text-[#435c50]">
      Finance only sees payment and agreement records by default. Approve requests here to grant 24-hour access to a client’s full details and investments.
    </p>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <p v-if="feedbackError" role="alert">{{ feedbackError }}</p>
    <p v-if="status === 'pending' && !data" role="status">Loading access requests…</p>
    <p v-else-if="error" role="alert">Access requests could not be loaded.</p>
    <p v-else-if="!pendingRequests.length && !activeGrants.length">No pending or active Finance access requests.</p>

    <ul v-if="pendingRequests.length" class="grid gap-3 divide-y divide-line" aria-label="Pending Finance access requests">
      <li v-for="item in pendingRequests" :key="item.id" class="grid gap-2 pt-3 first:pt-0">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <strong>{{ item.customerName }}</strong>
          <span class="text-sm text-[#456257]">Requested {{ formatDateTime(item.createdAt) }}</span>
        </div>
        <p class="text-sm text-[#435c50]">
          Requested by <strong>{{ item.requesterName }}</strong>
          <template v-if="item.transactionId && item.transactionReference">
            · <NuxtLink :to="'/transactions/' + item.transactionId">{{ item.transactionReference }}</NuxtLink>
          </template>
          <template v-if="item.projectName"> · {{ item.projectName }}</template>
        </p>
        <p class="rounded-lg bg-[#f3f7f4] px-3 py-2 text-sm">Reason · {{ item.reason }}</p>
        <label class="text-sm">
          Remarks (required if declining)
          <input v-model.trim="remarks[item.id]" maxlength="1000" placeholder="Optional approval note or reason for declining">
        </label>
        <div class="flex flex-wrap items-center gap-3">
          <button
            type="button"
            :class="primaryButton"
            :disabled="busyId === item.id"
            @click="review(item, 'approve')"
          >
            Approve (24 hours)
          </button>
          <button
            type="button"
            :class="secondaryButton"
            :disabled="busyId === item.id"
            @click="review(item, 'reject')"
          >
            Decline
          </button>
        </div>
      </li>
    </ul>

    <div v-if="activeGrants.length" class="grid gap-2 border-t border-[#e6eee9] pt-3">
      <h3 class="text-base font-bold">Active grants</h3>
      <ul class="grid gap-2.5" aria-label="Active Finance full access grants">
        <li v-for="item in activeGrants" :key="item.id" class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#dce7e0] bg-[#f7fbf9] p-3">
          <div class="grid gap-0.5 text-sm">
            <strong>{{ item.customerName }} · {{ item.requesterName }}</strong>
            <span class="text-[#456257]">
              Expires {{ formatDateTime(item.expiresAt) }}
              <template v-if="item.transactionId && item.transactionReference">
                · <NuxtLink :to="'/transactions/' + item.transactionId">{{ item.transactionReference }}</NuxtLink>
              </template>
            </span>
          </div>
          <button
            type="button"
            :class="secondaryButton"
            :disabled="busyId === item.id"
            @click="review(item, 'revoke')"
          >
            Revoke access
          </button>
        </li>
      </ul>
    </div>

    <details v-if="pastRequests.length" class="border-t border-[#e6eee9] pt-2">
      <summary class="w-fit cursor-pointer py-1 font-semibold text-[#20513d]">Past access requests ({{ pastRequests.length }})</summary>
      <ul class="mt-2 grid gap-2 text-sm">
        <li v-for="item in pastRequests" :key="item.id" class="border-t border-[#e6eee9] pt-2 first:border-0 first:pt-0">
          <strong>{{ item.customerName }}</strong> · {{ item.requesterName }} ·
          <span class="capitalize">{{ item.status }}</span>
          <span v-if="item.reviewedAt"> · {{ formatDateTime(item.reviewedAt) }}</span>
          <p v-if="item.reviewRemarks" class="text-[#456257]">Remarks · {{ item.reviewRemarks }}</p>
        </li>
      </ul>
    </details>
  </section>
</template>

