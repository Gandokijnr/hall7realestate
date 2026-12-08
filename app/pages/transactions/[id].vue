<script setup lang="ts">
import { formatApprovedDiscount, formatDate, formatDateTime, formatNaira } from '~/utils/roles'
import { transactionActions, type TransactionDetail } from '~/utils/transaction-actions'
import { activityTitle, historyRole, stageHistoryTitle, stageName } from '~/utils/transaction-history'
import { saleStages } from '~~/shared/sale-stages'
import { applicationKycFields, type ApplicationKyc } from '~~/shared/application-kyc'

definePageMeta({ middleware: 'workspace', layout: 'workspace', key: route => route.path })
const panel = 'grid gap-3 rounded-xl border border-[#dce7e0] bg-white p-5'
const primaryButton = 'inline-flex cursor-pointer justify-center rounded-lg bg-brand px-4 py-2.5 font-semibold text-white! disabled:cursor-wait disabled:opacity-55'
const cards = 'grid grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))] gap-4'
const passportUpload = 'w-full max-w-sm rounded-lg border border-dashed border-line p-4'
const auth = useAuthStore()
const route = useRoute()
const endpoint = '/api/transactions/' + route.params.id
const request = useErpApi()
const portalDelivery = ref(route.query.portal)
const sendingPortalLink = ref(false)
async function resendPortalLink() {
  if (sendingPortalLink.value) return
  sendingPortalLink.value = true
  try {
    const result = await request<{ portal: 'sent' | 'existing' | 'failed' }>(endpoint + '/portal-invite', { method: 'POST' })
    portalDelivery.value = result.portal
  } catch {
    portalDelivery.value = 'failed'
  } finally {
    sendingPortalLink.value = false
  }
}
const client = useSupabase()
const { data, status, error, refresh } = await useLazyAsyncData(endpoint + '-' + auth.profile?.id,
  () => request<TransactionDetail>(endpoint), { server: false })
const choices = computed(() => data.value ? transactionActions(data.value, auth.role) : [])
const counterofferAction = computed(() => choices.value.find(action => action.command === 'director_counteroffer'))
const directorApproval = computed(() => choices.value.find(action => action.command === 'director_approve'))
const advisorDraft = computed(() => choices.value.find(action => action.command === 'application_save_draft'))
const offerIssueAction = computed(() => choices.value.find(action => action.command === 'offer_issue'))
const offerSignAction = computed(() => choices.value.find(action => action.command === 'offer_accept'))
const applicationHandoff = computed(() => data.value?.identity?.email
  ? choices.value.find(action => action.command === 'application_open') : undefined)
const otherActions = computed(() => choices.value.filter(action =>
  !['director_counteroffer','director_approve','application_save_draft'].includes(action.command) && action !== applicationHandoff.value))
const selection = ref('')
const selected = computed(() => choices.value.find(action => (action.recordId ?? '') + action.command === selection.value))
const counterofferOpen = computed(() => selected.value?.command === 'director_counteroffer')
const advisorDraftOpen = computed(() => selected.value?.command === 'application_save_draft')
const approvalPrice = computed(() => {
  const item = data.value?.concession
  if (item?.status === 'awaiting_customer_acceptance') return item.approved_amount
  return item?.status === 'counteroffer_proposed' || item?.counteroffer_reply === 'accepted'
    ? item.counteroffer_amount ?? item.proposed_amount
    : item?.proposed_amount
})
const counterofferForm = ref<HTMLFormElement>()
const counterofferButton = ref<HTMLButtonElement>()
const approvalButton = ref<HTMLButtonElement>()
const offerTerms = ref<HTMLTextAreaElement>()
const offerSigner = ref<HTMLInputElement>()
const applicationAddress = ref<HTMLInputElement>()
const advisorDraftButton = ref<HTMLButtonElement>()
const feedback = ref('')
const draftFeedback = ref('')
const busy = ref(false)
const attaching = ref<File>()
const passport = ref<File>()
const paymentId = ref('')
const form = reactive({
  amount: '', reference: '', paymentType: 'installment', reason: '', comment: '', terms: '', title: '',
  address: '', idType: '', idNumber: '', kinName: '', kinPhone: '', kinRelationship: '',
  signature: '', signerName: '', arrangement: '', declaration: false, clientEmail:'', kyc: {} as ApplicationKyc,
})

watch(selection, () => {
  feedback.value = ''
  attaching.value = undefined
  passport.value = undefined
  paymentId.value = ''
  Object.assign(form, {
    amount: selected.value?.command === 'submit_concession' && data.value?.prospect?.proposed_amount
      ? Number(data.value.prospect.proposed_amount).toFixed(2) : '',
    reference: '', reason: '', comment: '', terms: '', title: '', declaration: false,
    address: data.value?.application?.address ?? '',
    idType: data.value?.application?.id_type ?? '',
    idNumber: data.value?.application?.id_number ?? '',
    kinName: data.value?.application?.next_of_kin_name ?? '',
    kinPhone: data.value?.application?.next_of_kin_phone ?? '',
    kinRelationship: data.value?.application?.next_of_kin_relationship ?? '',
    signature: data.value?.application?.signature_name ?? '',
    signerName: '',
    arrangement: data.value?.application?.payment_arrangement ?? data.value?.prospect?.payment_arrangement ?? '',
    clientEmail:data.value?.identity?.email ?? '',
    kyc:{ ...data.value?.application?.kyc_details },
  })
})

async function openCounteroffer() {
  if (!counterofferAction.value || busy.value) return
  selection.value = counterofferAction.value.command
  await nextTick()
  counterofferForm.value?.querySelector('input')?.focus()
}

async function cancelCounteroffer() {
  selection.value = ''
  await nextTick()
  counterofferButton.value?.focus()
}

async function showAdvisorDraft(open: boolean) {
  if (open) draftFeedback.value = ''
  selection.value = open ? 'application_save_draft' : ''
  await nextTick()
  if (open) applicationAddress.value?.focus()
  else advisorDraftButton.value?.focus()
}

async function openOfferTerms() {
  if (!offerIssueAction.value || busy.value) return
  selection.value = offerIssueAction.value.command
  await nextTick()
  offerTerms.value?.focus()
}

async function openOfferSignature() {
  const action = offerSignAction.value
  if (!action || busy.value) return
  selection.value = (action.recordId ?? '') + action.command
  await nextTick()
  offerSigner.value?.focus()
}

if (route.query.action === 'counteroffer') {
  let openedFromLink = false
  watchEffect(() => {
    if (openedFromLink || !counterofferAction.value) return
    openedFromLink = true
    void openCounteroffer()
  }, { flush: 'post' })
}
if (route.query.action === 'approve') {
  watch(approvalButton, button => button?.focus(), { flush: 'post', once: true })
}

function pickFile(event: Event) {
  attaching.value = (event.target as HTMLInputElement).files?.[0]
}

function pickPassport(event:Event) {
  passport.value = (event.target as HTMLInputElement).files?.[0]
}

async function uploadAttachment(file:File,bucket:string) {
  if (file.size > 3 * 1024 * 1024) throw new Error('Upload a file under 3 MB.')
  const session = (await client.auth.getSession()).data.session
  if (!session) throw new Error('Your session has expired.')
  const body = new FormData()
  body.append('file',file)
  const { path } = await $fetch<{ path:string }>(endpoint + '/upload',{
    method:'POST',query:{ bucket },body,headers:{ Authorization:'Bearer ' + session.access_token },
  })
  return path
}

async function submit() {
  await submitAction(selected.value)
}

async function submitAction(action: typeof selected.value, clientAgreed = false) {
  if (!action || busy.value) return
  const message = action.command === 'application_save_draft' ? draftFeedback : feedback
  const price = action.command === 'director_approve' ? approvalPrice.value
    : ['customer_accept','customer_decline'].includes(action.command) ? data.value?.concession?.approved_amount : undefined
  if (clientAgreed && price == null) return
  const confirmation = clientAgreed
    ? 'Approve ' + formatNaira(price) + ' and move to Application? Confirm that the client has agreed to this price.'
    : action.label + (price == null ? '' : ' of ' + formatNaira(price)) + '?'
  if (action.command !== 'application_save_draft' && !window.confirm(confirmation)) return
  busy.value = true
  message.value = ''
  try {
    if (passport.value && !['image/jpeg','image/png'].includes(passport.value.type)) {
      throw new Error('Choose a JPG or PNG passport photograph.')
    }
    const [path,passportPath] = await Promise.all([
      action.bucket && attaching.value ? uploadAttachment(attaching.value,action.bucket) : undefined,
      passport.value ? uploadAttachment(passport.value,'application-documents') : undefined,
    ])
    const body = {
      comment: form.comment || undefined, amount: price == null ? form.amount || undefined : String(price),
      reason: form.reason || undefined, terms: form.terms || undefined, title: form.title || undefined,
      reference: form.reference || undefined, paymentType: form.paymentType, path, passportPath,
      clientEmail: action.command === 'application_open' ? form.clientEmail || undefined : undefined,
      signerName: action.command === 'offer_accept' ? form.signerName : undefined,
      recordId: ['payment_verify','payment_reject'].includes(action.command) ? paymentId.value : action.recordId, version: data.value?.agreement?.version,
      application: ['application_submit','kyc_record'].includes(action.command) ? form : undefined,
      kyc: ['application_submit','kyc_record','application_save_draft'].includes(action.command) ? form.kyc : undefined,
      applicationDraft: action.command === 'application_save_draft' ? {
        address: form.address, idType: form.idType, idNumber: form.idNumber, kinName: form.kinName,
        kinPhone: form.kinPhone, kinRelationship: form.kinRelationship, arrangement: form.arrangement,
      } : undefined,
    }
    if (action.command === 'submit_concession') {
      await request('/api/concessions', { method: 'POST', body: {
        transactionId: data.value?.sale.id, proposedAmount: form.amount, reason: form.reason, remarks: form.comment,
      } })
    } else if (action.concession) {
      await request('/api/concessions/' + data.value?.sale.id + '/action', {
        method: 'POST', body: { ...body, action: action.command, clientAgreed: clientAgreed || undefined },
      })
    } else {
      await request(endpoint + '/action', { method: 'POST', body: { ...body, command: action.command } })
    }
    selection.value = ''
    await refresh()
    await nextTick()
    message.value = action.command === 'application_save_draft'
      ? 'Application draft saved. The client can review and submit it in their portal.'
      : 'Transaction updated.'
    if (action.command === 'application_save_draft') advisorDraftButton.value?.focus()
  } catch (error) {
    const response = error && typeof error === 'object' && 'data' in error
      ? error.data as { data?:{ detail?:string } } | undefined : undefined
    message.value = response?.data?.detail ?? (error instanceof Error ? error.message : 'The action could not be completed.')
  } finally {
    busy.value = false
  }
}

async function download(kind: string, recordId: string) {
  try {
    const result = await request<{ url: string }>(endpoint + '/document', { query: { kind, recordId } })
    window.location.assign(result.url)
  } catch {
    feedback.value = 'The document could not be downloaded.'
  }
}

async function copyApplicationLink() {
  try {
    await navigator.clipboard.writeText(window.location.origin + route.path + '#client-kyc')
    feedback.value = 'Application link copied.'
  } catch {
    feedback.value = 'The application link could not be copied.'
  }
}

const applicationPreview = ref<HTMLDialogElement>()
const applicationPreviewUrl = ref('')
const previewLoading = ref(false)
const previewError = ref('')
const previewTitles = { application:'Saved application preview', offer:'Offer letter preview', signed_offer:'Signed offer copy preview', allocation_map:'Allocation map preview' }
const previewKind = ref<keyof typeof previewTitles>('application')
const allocationMapSection = ref<HTMLElement>()
watch([allocationMapSection, () => route.hash], ([section, hash]) => {
  if (section && hash === '#client-project-map') section.scrollIntoView({ block:'start' })
}, { flush:'post' })

async function pdfFile(kind: string, recordId: string) {
  const { data } = await client.auth.getSession()
  if (!data.session) throw new Error('Your session has expired.')
  return $fetch<Blob>(endpoint + (kind === 'signed_offer' ? '/document' : '/pdf'), {
    query: { kind, recordId }, responseType: 'blob',
    headers: { Authorization: 'Bearer ' + data.session.access_token },
  })
}

function releaseApplicationPreview() {
  if (applicationPreviewUrl.value) URL.revokeObjectURL(applicationPreviewUrl.value)
  applicationPreviewUrl.value = ''
}
onBeforeUnmount(releaseApplicationPreview)

async function previewDocument(kind: keyof typeof previewTitles, recordId: string) {
  if (previewLoading.value) return
  previewLoading.value = true
  previewKind.value = kind
  previewError.value = ''
  try {
    const pdf = await pdfFile(kind,recordId)
    if (!applicationPreview.value) return
    releaseApplicationPreview()
    applicationPreviewUrl.value = URL.createObjectURL(pdf)
    applicationPreview.value.showModal()
  } catch {
    releaseApplicationPreview()
    previewError.value = 'The document could not be previewed.'
  } finally {
    previewLoading.value = false
  }
}

async function downloadPdf(kind: string, recordId: string) {
  try {
    const pdf = await pdfFile(kind,recordId)
    const url = URL.createObjectURL(pdf)
    const link = document.createElement('a')
    link.href = url
    link.download = kind + '.pdf'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    feedback.value = 'The PDF could not be downloaded.'
  }
}

function label(value: string) {
  return value.replaceAll('_', ' ')
}
</script>

<template>
  <p v-if="error" role="alert">The transaction is unavailable.</p>
  <p v-else-if="status === 'pending'">Loading transaction…</p>
  <template v-if="data">
    <header :class="panel" class="p-[clamp(1.1rem,3vw,1.8rem)]!">
      <p class="text-sm font-bold text-brand">{{ data.sale.reference_number }}</p>
      <h1>{{ data.sale.property_projects?.name || 'Property transaction' }}</h1>
      <p>{{ [data.sale.property_projects?.location, data.prospect?.interested_unit, data.prospect?.area_sqm && data.prospect.area_sqm + ' m²'].filter(Boolean).join(' · ') }}</p>
      <p class="flex flex-wrap items-center gap-2 text-[#435c50]">Current stage <strong class="rounded-md bg-[#e7f2eb] px-2 py-0.5 text-[#234d3c]">{{ saleStages[data.sale.stage as keyof typeof saleStages] || label(data.sale.stage) }}</strong></p>
      <nav v-if="otherActions.length || counterofferAction || directorApproval || advisorDraft || data.application || data.offer || data.payments.length || data.allocationMap || data.agreement || data.documents.length || data.history.length" class="flex flex-wrap items-center gap-x-4 gap-y-2 [&>a]:font-semibold [&>a]:underline [&>a]:underline-offset-4" aria-label="Transaction sections">
        <a v-if="otherActions.length && !counterofferOpen && !advisorDraftOpen" href="#transaction-actions">Available actions</a>
        <a v-if="counterofferAction || directorApproval" href="#transaction-concession">Concession decision</a>
        <a v-if="data.application || advisorDraft" href="#client-kyc">Application and KYC</a>
        <a v-if="data.offer" href="#client-offer">Offer letter</a>
        <a v-if="data.payments.length" href="#client-payments">Payments and receipts</a>
        <a v-if="data.allocationMap" href="#client-project-map">Project map</a>
        <a v-if="data.agreement" href="#transaction-agreement">Sales agreement</a>
        <a v-if="data.documents.length" href="#transaction-documents">Investment documents</a>
        <a v-if="data.history.length" href="#transaction-history">Stage history</a>
      </nav>
      <details>
        <summary class="w-fit cursor-pointer font-semibold text-[#20513d]">View transaction progress</summary>
        <ol class="mt-2.5 flex flex-wrap gap-1.5" aria-label="Transaction progress">
          <li v-for="(name,stage) in saleStages" :key="stage" :aria-current="stage === data.sale.stage ? 'step' : undefined"
            class="rounded-md border border-[#dce7e0] px-2 py-1 text-sm aria-[current=step]:bg-brand aria-[current=step]:text-white">
            {{ stage === 'concession' ? 'Concession (optional)' : name }}
          </li>
        </ol>
      </details>
    </header>
    <section v-if="offerIssueAction && !data.offer" :class="panel" aria-label="Issue offer letter">
      <h2>Next step · Offer letter</h2>
      <p>The client application has been submitted. The offer uses the saved client, property and payment details. Add any project-specific terms before issuing it.</p>
      <div><button type="button" :class="primaryButton" :disabled="busy" @click="openOfferTerms">Prepare offer letter</button></div>
    </section>
    <section v-if="applicationHandoff" :class="panel" aria-label="Send application">
      <h2>Next step · Application</h2>
      <p>Send the form to the client’s portal so they can complete their details and upload their documents.</p>
      <div><button type="button" :class="primaryButton" :disabled="busy" @click="submitAction(applicationHandoff)">Send application form</button></div>
    </section>
    <section v-if="auth.role === 'ia' && data.sale.advisor_id === auth.profile?.id && data.identity?.email" :class="panel" aria-label="Client portal access">
      <p v-if="portalDelivery === 'sent'" role="status">A portal setup link was sent to {{ data.identity.email }}.</p>
      <p v-else-if="portalDelivery === 'existing'" role="status">The client can use their existing portal login.</p>
      <p v-else-if="portalDelivery === 'failed'" role="alert">The prospect is saved, but the portal setup link could not be sent. Try sending it again here.</p>
      <div v-if="portalDelivery !== 'existing'">
        <button type="button" :disabled="sendingPortalLink" @click="resendPortalLink">
          {{ sendingPortalLink ? 'Sending…' : 'Send client portal setup link' }}
        </button>
      </div>
    </section>
    <div :class="cards">
      <section :class="panel">
        <h2>{{ data.verified > 0 ? 'Client and advisor' : 'Prospect and advisor' }}</h2>
        <p>{{ data.identity?.full_name }}</p>
        <p>{{ data.identity?.phone }}</p>
        <p v-if="data.prospect?.property_type">{{ data.prospect.property_type }}</p>
        <p v-if="data.prospect?.lead_source">Lead source · {{ data.prospect.lead_source }}</p>
        <p>Advisor · {{ data.advisor?.first_name }} {{ data.advisor?.last_name }}</p>
        <p>{{ data.advisor?.email }} {{ data.advisor?.phone }}</p>
      </section>
      <section :class="panel">
        <h2>Price and balance</h2>
        <p>Standard price · {{ formatNaira(data.sale.standard_price) }}</p>
        <p v-if="data.prospect?.proposed_amount">Prospect’s proposed price · {{ formatNaira(data.prospect.proposed_amount) }}</p>
        <p v-if="data.sale.final_price !== null">Agreed price · {{ formatNaira(data.sale.final_price) }}</p>
        <p v-if="auth.role === 'finance_officer' && data.concession?.approved_amount != null">
          Approved discount · {{ formatApprovedDiscount(data.sale.standard_price, data.concession.approved_amount) }}
        </p>
        <p>Verified payments · {{ formatNaira(data.verified) }}</p>
        <p v-if="data.balance !== null">Outstanding · {{ formatNaira(data.balance) }}</p>
      </section>
      <section v-if="auth.role === 'director' && !data.concession && data.sale.stage === 'prospect'" :class="panel">
        <h2>Concession</h2>
        <p>The assigned advisor can start a negotiation. The HOD then forwards it for Director review.</p>
      </section>
      <section v-if="data.concession && (auth.role !== 'customer' || data.concession.approved_amount || data.concession.counteroffer_token)" id="transaction-concession" :class="panel" class="scroll-mt-20">
        <h2>Concession</h2>
        <p class="capitalize">{{ label(data.concession.status) }}</p>
        <p v-if="data.concession.proposed_amount">Proposed · {{ formatNaira(data.concession.proposed_amount) }}</p>
        <p v-if="data.concession.counteroffer_amount">Counteroffer · {{ formatNaira(data.concession.counteroffer_amount) }}</p>
        <p v-if="data.concession.counteroffer_message" class="whitespace-pre-wrap">{{ data.concession.counteroffer_message }}</p>
        <p v-if="data.concession.counteroffer_reply">Client reply · {{ data.concession.counteroffer_reply }}</p>
        <p v-if="data.concession.approved_amount">Approved · {{ formatNaira(data.concession.approved_amount) }}</p>
        <p v-if="data.concession.reason">{{ data.concession.reason }}</p>
        <p v-if="data.concession.hod_remarks">HOD remarks · {{ data.concession.hod_remarks }}</p>
        <p v-if="auth.role === 'director' && ['submitted_to_hod', 'under_hod_review'].includes(data.concession.status)">
          You can approve the proposed price now. The HOD must forward this concession before you can send a counteroffer.
        </p>
        <p v-if="directorApproval && approvalPrice != null && !counterofferOpen">
          Price for approval <strong>{{ formatNaira(approvalPrice) }}</strong>
        </p>
        <div v-if="(counterofferAction || directorApproval) && !counterofferOpen" class="flex flex-wrap items-center gap-4">
          <button v-if="directorApproval && approvalPrice != null" ref="approvalButton" type="button" :class="primaryButton" :disabled="busy"
            @click="submitAction(directorApproval, true)">Approve price and move to application</button>
          <button v-if="counterofferAction" ref="counterofferButton" :class="primaryButton" type="button" :disabled="busy" @click="openCounteroffer">
            Counter concession
          </button>
        </div>
        <form v-if="counterofferOpen" ref="counterofferForm" class="grid gap-3" aria-label="Counter concession" @submit.prevent="submit">
          <label>Counteroffer amount (₦) <NairaInput v-model="form.amount" required /></label>
          <label>Message to the client <textarea v-model="form.comment" maxlength="2000" /></label>
          <div class="flex flex-wrap items-center gap-4">
            <button :class="primaryButton" :disabled="busy || !form.amount">Send counteroffer to client</button>
            <button type="button" :disabled="busy" @click="cancelCounteroffer">Cancel</button>
          </div>
        </form>
      </section>
    </div>

    <section v-if="data.clientFile" :class="panel">
      <h2>Digital client folder</h2>
      <p v-if="data.clientFile.client_accounts"><strong>Hall 7 client account {{ data.clientFile.client_accounts.account_number }}</strong></p>
      <NuxtLink v-if="auth.role === 'admin_officer' && data.clientFile.client_accounts"
        :to="{ path:'/dashboard/client-folder', query:{ clientId:data.clientFile.client_accounts.account_number } }">View all client transactions</NuxtLink>
      <p>Opened {{ formatDateTime(data.clientFile.opened_at) }}</p>
      <nav class="flex flex-wrap items-center gap-4" aria-label="Client folder records">
        <a v-if="data.offer" href="#client-offer">Offer letter</a>
        <a v-if="data.application" href="#client-kyc">Client KYC</a>
        <a v-if="data.payments.length" href="#client-payments">Payments and receipts</a>
      </nav>
    </section>
    <section v-if="otherActions.length && !counterofferOpen && !advisorDraftOpen" id="transaction-actions" :class="panel" class="scroll-mt-20">
      <h2>Available actions</h2>
      <p>Choose what you want to do at this stage.</p>
      <form class="grid gap-3" @submit.prevent="submit">
        <label>Action <select v-model="selection" required>
          <option value="">Choose an action</option>
          <option v-for="action in otherActions" :key="(action.recordId ?? '') + action.command"
            :value="(action.recordId ?? '') + action.command">{{ action.label }}</option>
        </select></label>
        <template v-if="selected">
          <label v-if="selected.amount">Amount (₦) <NairaInput :key="selection" v-model="form.amount" required /></label>
          <label v-if="selected.reason">Reason <textarea v-model="form.reason" maxlength="2000" required /></label>
          <label v-if="selected.comment">{{ selected.command === 'application_return' ? 'Correction request for the customer'
            : selected.command === 'payment_reject' ? 'Reason for rejection'
            : selected.command === 'agreement_submit' ? 'Agreement details and special terms'
            : ['record_standard_acceptance','record_approved_price_acceptance'].includes(selected.command) ? 'How and when the client accepted' : 'Comments' }}
            <textarea v-model="form.comment" maxlength="2000" :required="['application_return','investment_correction','payment_reject',
              'record_standard_acceptance','record_approved_price_acceptance','handover_record','transfer_record'].includes(selected.command)" />
          </label>
          <label v-if="selected.terms">Additional offer terms (optional) <textarea ref="offerTerms" v-model="form.terms" maxlength="4000" /></label>
          <label v-if="selected.command === 'offer_accept'">Full name to sign the offer
            <input ref="offerSigner" v-model.trim="form.signerName" required maxlength="150" autocomplete="name">
            <small>Entering your name and submitting records your acceptance of this offer.</small>
          </label>
          <label v-if="selected.command === 'application_open'">Client email for portal access
            <input v-model.trim="form.clientEmail" :readonly="!!data.identity?.email" type="email" maxlength="254">
          </label>
          <label v-if="selected.command === 'investment_prepare'">Document title <input v-model="form.title" required maxlength="150"></label>
          <template v-if="selected.command === 'allocation_map_record'">
            <label>Assigned plot or slot <input v-model.trim="form.title" required maxlength="150"></label>
            <label>Street <input v-model.trim="form.reference" required maxlength="120"></label>
          </template>
          <template v-if="selected.command === 'payment_submit'">
            <label>Bank transfer reference <input v-model="form.reference" required maxlength="120"></label>
            <label>Payment type <select v-model="form.paymentType"><option value="full">Full</option><option value="installment">Installment</option></select></label>
          </template>
          <label v-if="['payment_verify','payment_reject'].includes(selected.command)">Payment to review
            <select v-model="paymentId" required>
              <option value="" disabled>Choose a payment</option>
              <option v-for="payment in data.payments.filter(item => item.status === 'pending')" :key="payment.id" :value="payment.id">
                {{ payment.bank_transfer_reference }} · {{ formatNaira(payment.amount) }}
              </option>
            </select>
          </label>
          <template v-if="['application_submit','kyc_record'].includes(selected.command)">
            <ApplicationKycFields v-model="form.kyc" />
            <div :class="cards">
              <label>Residential address <input v-model="form.address" required maxlength="300"></label>
              <IdentificationTypeSelect v-model="form.idType" :saved-type="data.application?.id_type" required />
              <label>Identification number <input v-model="form.idNumber" required maxlength="100"></label>
              <label>Next of kin <input v-model="form.kinName" required maxlength="150"></label>
              <label>Next of kin phone <input v-model="form.kinPhone" required maxlength="30"></label>
              <label>Relationship <input v-model="form.kinRelationship" required maxlength="100"></label>
              <PaymentPlanSelect v-if="data.sale.stage === 'application'" v-model="form.arrangement" :saved-plan="data.application?.payment_arrangement" />
              <label>{{ selected.command === 'kyc_record' ? 'Client name on the signed KYC' : 'Signature (full name)' }}
                <input v-model="form.signature" required maxlength="150"></label>
            </div>
            <label :class="passportUpload">Passport photograph (JPG or PNG, up to 3 MB)
              <input :key="selection + '-passport'" type="file" accept="image/png,image/jpeg"
                :required="!data.application?.hasPassport" @change="pickPassport">
            </label>
            <label class="grid cursor-pointer grid-cols-[1.15rem_minmax(0,1fr)] items-start gap-3 rounded-lg border border-line bg-paper p-4">
              <input class="mt-0.5! size-[1.15rem]! p-0! accent-brand" v-model="form.declaration" type="checkbox" required>
              <span class="grid gap-1"><strong>Declaration</strong>
                <span class="font-normal">{{ selected.command === 'kyc_record' ? 'I confirm that I entered these details from the signed client copy.' : 'I confirm that the information in this application is accurate.' }}</span>
              </span>
            </label>
          </template>
          <label v-if="selected.bucket">Attachment (up to 3 MB)
            <input :key="selection" type="file" :accept="['investment-documents','allocation-maps'].includes(selected.bucket) ? 'application/pdf' : 'application/pdf,image/png,image/jpeg'"
              required @change="pickFile">
          </label>
          <div><button :class="primaryButton" :disabled="busy">{{ selected.label }}</button></div>
        </template>
      </form>
    </section>
    <p v-if="feedback" role="status">{{ feedback }}</p>

    <section v-if="data.application || advisorDraft" id="client-kyc" :class="panel" class="scroll-mt-20">
      <h2>Application and KYC</h2>
      <p v-if="draftFeedback" role="status">{{ draftFeedback }}</p>
      <div v-if="advisorDraft && !advisorDraftOpen">
        <button ref="advisorDraftButton" :class="primaryButton" type="button" :disabled="busy" @click="showAdvisorDraft(true)">
          Fill application for client
        </button>
      </div>
      <form v-if="advisorDraftOpen" class="grid gap-3" aria-label="Client application draft" @submit.prevent="submit">
        <p>Enter the KYC details and attach the client’s passport photograph if available. The client can review and submit the draft in their portal.</p>
        <div :class="cards">
          <label>Residential address <input ref="applicationAddress" v-model="form.address" maxlength="300"></label>
          <IdentificationTypeSelect v-model="form.idType" :saved-type="data.application?.id_type" />
          <label>Identification number <input v-model="form.idNumber" maxlength="100"></label>
          <label>Next of kin <input v-model="form.kinName" maxlength="150"></label>
          <label>Next of kin phone <input v-model="form.kinPhone" maxlength="30"></label>
          <label>Relationship <input v-model="form.kinRelationship" maxlength="100"></label>
          <PaymentPlanSelect v-model="form.arrangement" :saved-plan="data.application?.payment_arrangement ?? data.prospect?.payment_arrangement" />
        </div>
        <ApplicationKycFields v-model="form.kyc" />
        <label :class="passportUpload">Passport photograph (JPG or PNG, up to 3 MB)
          <input type="file" accept="image/png,image/jpeg" @change="pickPassport">
          <small v-if="data.application?.hasPassport">A photograph is already saved.</small>
        </label>
        <div class="flex flex-wrap items-center gap-4">
          <button :class="primaryButton" :disabled="busy">Save application draft</button>
          <button type="button" :disabled="busy" @click="showAdvisorDraft(false)">Cancel</button>
        </div>
      </form>
      <template v-if="data.application">
      <div v-if="auth.role === 'ia' && data.identity?.email">
        <button :class="primaryButton" type="button" @click="copyApplicationLink">Copy application link</button>
      </div>
      <p class="capitalize">{{ label(data.application.status) }}</p>
      <p v-if="data.application.status === 'correction_requested' && data.application.customer_correction">{{ data.application.customer_correction }}</p>
      <p>{{ data.application.full_name }} · {{ data.application.email }} · {{ data.application.phone }}</p>
      <p v-if="data.application.address">{{ data.application.address }}</p>
      <dl v-if="data.application.kyc_details" :class="cards">
        <div v-for="field in applicationKycFields.filter(item => data?.application?.kyc_details?.[item.key])" :key="field.key">
          <dt>{{ field.label }}</dt><dd>{{ data.application.kyc_details[field.key] }}</dd>
        </div>
      </dl>
      <dl v-if="data.application.id_type" :class="cards">
        <div><dt>Identification</dt><dd>{{ data.application.id_type }} · {{ data.application.id_number }}</dd></div>
        <div><dt>Next of kin</dt><dd>{{ data.application.next_of_kin_name }} · {{ data.application.next_of_kin_phone }}</dd></div>
        <div><dt>Customer acknowledgement</dt><dd>{{ data.application.signature_name }}</dd></div>
      </dl>
      <div v-if="['customer','ia','admin_officer','legal_officer'].includes(auth.role)" class="flex flex-wrap items-center gap-4">
        <button :class="primaryButton" type="button" :disabled="previewLoading" @click="previewDocument('application',data.application.id)">
          {{ previewLoading ? 'Loading preview…' : 'Preview application' }}
        </button>
        <button v-if="auth.role === 'admin_officer' && data.application.hasPassport" type="button"
          @click="download('passport',data.application.id)">Download passport photograph</button>
        <button v-if="auth.role === 'admin_officer' && data.application.hasFile" type="button"
          @click="download('application',data.application.id)">Download supporting KYC document</button>
      </div>
      </template>
    </section>

    <section v-if="data.offer" id="client-offer" :class="panel" class="scroll-mt-20">
      <h2>Offer letter</h2>
      <p>{{ data.offer.offer_reference }} · Version {{ data.offer.version }} · {{ formatDate(data.offer.issued_at) }}</p>
      <p>{{ data.offer.customer_name }} · {{ data.offer.customer_address }}</p>
      <p>{{ data.offer.project_name }} · {{ data.offer.interested_unit }} · {{ formatNaira(data.offer.agreed_price) }}</p>
      <p v-if="data.offer.property_location">{{ data.offer.property_location }} · {{ data.offer.property_type }}
        <template v-if="data.offer.unit_count"> · {{ data.offer.unit_count }} unit(s)</template>
      </p>
      <p v-if="data.offer.area_sqm">{{ data.offer.area_sqm }} m²</p>
      <p>{{ data.offer.payment_arrangement }}</p>
      <p class="whitespace-pre-wrap">{{ data.offer.terms }}</p>
      <p v-if="data.offer.payment_account"><strong>Company payment account</strong> · {{ data.offer.payment_account.bank_name }}
        · {{ data.offer.payment_account.account_name }} · {{ data.offer.payment_account.account_number }}</p>
      <p v-if="data.offer.signer_name"><strong>Signed by</strong> · {{ data.offer.signer_name }}</p>
      <div class="flex flex-wrap items-center gap-4">
        <button :class="primaryButton" type="button" :disabled="previewLoading" @click="previewDocument('offer',data.offer.id)">Preview offer letter</button>
        <button v-if="offerSignAction" :class="primaryButton" type="button" @click="openOfferSignature">Sign offer</button>
      </div>
      <div v-if="data.offer.hasSignedCopy && ['customer','ia','admin_officer','finance_officer','legal_officer'].includes(auth.role)">
        <button :class="primaryButton" type="button" :disabled="previewLoading" @click="previewDocument('signed_offer',data.offer.id)">Preview signed offer copy</button>
      </div>
      <div v-if="data.offerHistory?.length" class="grid gap-3">
        <h3>Offer letter versions</h3>
        <ul>
          <li v-for="letter in data.offerHistory" :key="letter.id">
            <button type="button" :disabled="previewLoading" @click="previewDocument('offer',letter.id)">Preview {{ letter.reference }} · Version {{ letter.version }} · {{ letter.validity }}</button>
          </li>
        </ul>
      </div>
    </section>

    <p v-if="previewError" role="alert">{{ previewError }}</p>
    <section v-if="data.allocationMap" id="client-project-map" ref="allocationMapSection" :class="panel" class="scroll-mt-20" aria-labelledby="allocation-map-heading">
      <h2 id="allocation-map-heading">Allocation map</h2>
      <p>{{ data.sale.property_projects?.name }} · {{ data.allocationMap.plot }} · {{ data.allocationMap.street }}</p>
      <div class="flex flex-wrap items-center gap-4">
        <button :class="primaryButton" type="button" :disabled="previewLoading" @click="previewDocument('allocation_map',data.allocationMap.id)">Preview allocation map</button>
        <button type="button" class="font-semibold text-brand underline" @click="download('allocation_map',data.allocationMap.id)">Download allocation map</button>
      </div>
    </section>
    <dialog ref="applicationPreview" class="fixed inset-0 m-auto max-h-[95dvh] w-[min(68rem,96vw)] max-w-none rounded-xl border border-line bg-white p-4 text-ink backdrop:bg-black/60" aria-labelledby="application-preview-title" @close="releaseApplicationPreview">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-4">
        <h2 id="application-preview-title">{{ previewTitles[previewKind] }}</h2>
        <button :class="primaryButton" type="button" autofocus @click="applicationPreview?.close()">Close preview</button>
      </div>
      <iframe class="block h-[72dvh] w-full border border-line" v-if="applicationPreviewUrl" :src="applicationPreviewUrl" :title="previewTitles[previewKind] + ' PDF'"></iframe>
    </dialog>

    <section v-if="data.payments.length" id="client-payments" :class="panel" class="scroll-mt-20">
      <h2>Payment history</h2>
      <div class="overflow-x-auto"><table>
        <thead><tr><th>Bank reference</th><th>Amount</th><th>Status</th><th>Receipt</th><th>Evidence</th></tr></thead>
        <tbody><tr v-for="payment in data.payments" :key="payment.id">
          <td>{{ payment.bank_transfer_reference }}</td><td>{{ formatNaira(payment.amount) }}</td>
          <td>{{ payment.status }}<p v-if="payment.rejectionReason">{{ payment.rejectionReason }}</p></td>
          <td><button v-if="payment.receipt" type="button" @click="downloadPdf('receipt', payment.id)">{{ payment.receipt }}</button><span v-else>—</span></td>
          <td><button v-if="payment.hasFile && ['customer','finance_officer','ia','admin_officer','legal_officer'].includes(auth.role)"
            type="button" @click="download('payment', payment.id)">Download</button></td>
        </tr></tbody>
      </table></div>
    </section>

    <section v-if="data.agreement" id="transaction-agreement" :class="panel" class="scroll-mt-20">
      <h2>Sales agreement</h2>
      <p>Version {{ data.agreement.version }} · {{ label(data.agreement.status) }}</p>
      <dl :class="cards">
        <div v-for="(value, key) in data.agreement.snapshot" :key="key">
          <dt class="capitalize">{{ label(key) }}</dt>
          <dd>{{ ['price','initial_deposit','paid','balance','outstanding_balance'].includes(key) ? formatNaira(String(value)) : value }}</dd>
        </div>
      </dl>
      <p v-if="data.agreement.admin_signed_at">Signed by Administration · {{ formatDate(data.agreement.admin_signed_at) }}</p>
      <p v-if="data.agreement.finance_signed_at">Signed by Finance · {{ formatDate(data.agreement.finance_signed_at) }}</p>
      <p v-if="['submitted','admin_signed','finance_signed'].includes(data.agreement.status)">Administration and Finance must both sign this version.</p>
      <p v-if="data.agreement.admin_comments">Administration comments · {{ data.agreement.admin_comments }}</p>
      <p v-if="data.agreement.finance_comments">Finance comments · {{ data.agreement.finance_comments }}</p>
      <div><button :class="primaryButton" type="button" @click="downloadPdf('agreement', data.agreement.id)">Download agreement PDF</button></div>
    </section>

    <section v-if="data.documents.length" id="transaction-documents" :class="panel" class="scroll-mt-20">
      <h2>Investment documents</h2>
      <div v-for="document in data.documents" :key="document.id" class="flex flex-wrap items-center gap-4">
        <strong>{{ document.title }}</strong><span class="capitalize">{{ label(document.status) }}</span>
        <span v-if="document.issued_at">{{ formatDate(document.issued_at) }}</span>
        <button v-if="document.status === 'issued' || auth.role === 'legal_officer'"
          :class="primaryButton" type="button" @click="download('investment', document.id)">Download</button>
      </div>
    </section>

    <section v-if="data.history.length" id="transaction-history" :class="panel" class="scroll-mt-20" aria-labelledby="transaction-history-heading">
      <h2 id="transaction-history-heading">Stage history</h2>
      <ol class="ms-1.5 border-s-2 border-line ps-5">
        <li v-for="(entry, index) in data.history" :key="entry.id ?? index" class="relative pb-4 last:pb-0 before:absolute before:-start-[1.38rem] before:top-1.5 before:size-2 before:rounded-full before:bg-brand before:content-['']">
          <strong>{{ stageHistoryTitle(entry.from_stage, entry.to_stage) }}</strong>
          <p v-if="entry.from_stage && entry.from_stage !== entry.to_stage">{{ stageName(entry.from_stage) }} → {{ stageName(entry.to_stage) }}</p>
          <p class="text-sm text-[#456257] tabular-nums">
            <time :datetime="entry.created_at">{{ formatDateTime(entry.created_at) }}</time>
            <span v-if="entry.performed_by_role"> · {{ historyRole(entry.performed_by_role) }}</span>
          </p>
        </li>
      </ol>
    </section>
    <section v-if="data.activity.length" :class="panel">
      <h2 id="recent-activity-heading">Recent activity</h2>
      <div class="max-h-[min(22rem,50vh)] overflow-auto pe-3 wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" role="region" aria-labelledby="recent-activity-heading" tabindex="0">
        <ol class="grid gap-3">
          <li v-for="(entry, index) in data.activity" :key="index">
            <strong>{{ activityTitle(entry.action) }}</strong>
            <p class="text-sm text-[#456257] tabular-nums">
              <time :datetime="entry.created_at">{{ formatDateTime(entry.created_at) }}</time>
              <span v-if="entry.user_role"> · {{ historyRole(entry.user_role) }}</span>
            </p>
            <p v-if="entry.amount != null">{{ formatNaira(entry.amount) }}</p>
            <p v-if="entry.comment">{{ entry.comment }}</p>
          </li>
        </ol>
      </div>
    </section>
  </template>
</template>
