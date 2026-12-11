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
const actionGuidance: Record<string, string> = {
  accept_standard: 'Confirm that you agree to the listed property price.',
  submit_concession: 'Share the price the client is requesting and why they requested it.',
  resubmit: 'Update the proposed price and send it back for review.',
  customer_accept: 'Confirm that you agree to the approved property price.',
  customer_decline: 'Decline the approved price if you do not want to proceed.',
  customer_counteroffer_accept: 'Accept the latest counteroffer to continue.',
  customer_counteroffer_decline: 'Decline the latest counteroffer.',
  hod_forward: 'Forward the request to the Director for a decision.',
  hod_return: 'Send the request back with the changes needed.',
  director_approve: 'Approve the proposed price after reviewing the request.',
  director_reject: 'Reject the proposed price and return it to the advisor.',
  director_return: 'Return the request with the information still needed.',
  director_counteroffer: 'Propose a different price for the client to consider.',
  application_submit: 'Complete your details and submit the application to continue.',
  application_review: 'Check the client’s submitted information and confirm it is correct.',
  application_return: 'Tell the client what needs correcting in their application.',
  offer_accept: 'Review the offer, then choose how you want to sign it.',
  offer_decline: 'Decline this offer if you do not want to proceed with it.',
  offer_issue: 'Prepare and send the offer letter using the reviewed application.',
  offer_reissue: 'Prepare an updated offer letter for the client.',
  payment_submit: 'Enter the payment amount and upload its receipt.',
  payment_verify: 'Review the receipt and confirm the payment.',
  payment_reject: 'Review the receipt and explain why it cannot be accepted.',
  client_file_open: 'Create the client’s account folder after a verified payment.',
  allocation_map_record: 'Attach the project map showing the client’s allocated plot.',
  agreement_submit: 'Complete the sales agreement details for this transaction.',
  agreement_admin_sign: 'Review and sign the agreement for Administration.',
  agreement_finance_sign: 'Review and sign the agreement for Finance.',
  agreement_admin_return: 'Return the agreement with the changes Administration needs.',
  agreement_finance_return: 'Return the agreement with the changes Finance needs.',
  investment_prepare: 'Upload the investment document for this transaction.',
  investment_ready: 'Mark the prepared investment document ready for issue.',
  investment_issue: 'Issue the investment document to the client.',
  investment_correction: 'Tell the client what needs updating in the legal documents.',
  handover_record: 'Record that the property handover has been completed.',
  transfer_record: 'Record the verified transfer of property ownership.',
}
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
const offerIssueAction = computed(() => choices.value.find(action => action.command === 'offer_issue'))
const offerSignAction = computed(() => choices.value.find(action => action.command === 'offer_accept'))
const applicationHandoff = computed(() => data.value?.identity?.email
  ? choices.value.find(action => action.command === 'application_open') : undefined)
const otherActions = computed(() => choices.value.filter(action =>
  !['director_counteroffer','director_approve'].includes(action.command) && action !== applicationHandoff.value))
const selection = ref('')
const selected = computed(() => choices.value.find(action => (action.recordId ?? '') + action.command === selection.value))
const counterofferOpen = computed(() => selected.value?.command === 'director_counteroffer')
const approvalPrice = computed(() => {
  const item = data.value?.concession
  if (item?.status === 'awaiting_customer_acceptance') return item.approved_amount
  return item?.status === 'counteroffer_proposed' || item?.counteroffer_reply === 'accepted'
    ? item.counteroffer_amount ?? item.proposed_amount
    : item?.proposed_amount
})
const counterofferForm = ref<HTMLFormElement>()
const actionDetails = ref<HTMLFormElement>()
const counterofferButton = ref<HTMLButtonElement>()
const approvalButton = ref<HTMLButtonElement>()
const offerTerms = ref<HTMLTextAreaElement>()
const offerSigner = ref<HTMLInputElement>()
const feedback = ref('')
const busy = ref(false)
const attaching = ref<File>()
const passport = ref<File>()
const paymentId = ref('')
const form = reactive({
  amount: '', reference: '', paymentType: 'installment', reason: '', comment: '', terms: '', title: '',
  address: '', idType: '', idNumber: '', kinName: '', kinPhone: '', kinRelationship: '',
  signature: '', signatureMethod: 'typed_name' as 'typed_name' | 'signed_copy',
  signerName: '', offerSignatureMethod: 'typed_name' as 'typed_name' | 'signed_copy',
  arrangement: '', declaration: false, clientEmail:'', kyc: {} as ApplicationKyc,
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
    signatureMethod: 'typed_name',
    signerName: '',
    offerSignatureMethod: 'typed_name',
    arrangement: data.value?.application?.payment_arrangement ?? data.value?.prospect?.payment_arrangement ?? '',
    clientEmail:data.value?.identity?.email ?? '',
    kyc:{ ...data.value?.application?.kyc_details },
  })
})

async function selectAction(action: (typeof otherActions.value)[number]) {
  selection.value = (action.recordId ?? '') + action.command
  await nextTick()
  actionDetails.value?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select, button')?.focus()
}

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

async function openOfferTerms() {
  if (!offerIssueAction.value || busy.value) return
  selection.value = offerIssueAction.value.command
  await nextTick()
  offerTerms.value?.focus()
}

async function openOfferSignature() {
  const action = offerSignAction.value
  if (!action || busy.value) return
  applicationPreview.value?.close()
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
  const limit = ['application-documents','signed-offer-letters'].includes(bucket) ? 12 : 3
  if (file.size > limit * 1024 * 1024) throw new Error('Upload a file under ' + limit + ' MB.')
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
  const command = action.command === 'offer_accept' && form.offerSignatureMethod === 'signed_copy'
    ? 'offer_record_signature' : action.command
  const message = feedback
  const price = action.command === 'director_approve' ? approvalPrice.value
    : ['customer_accept','customer_decline'].includes(action.command) ? data.value?.concession?.approved_amount : undefined
  if (clientAgreed && price == null) return
  const confirmation = clientAgreed
    ? 'Approve ' + formatNaira(price) + ' and move to Application? Confirm that the client has agreed to this price.'
    : action.label + (price == null ? '' : ' of ' + formatNaira(price)) + '?'
  if (!window.confirm(confirmation)) return
  busy.value = true
  message.value = ''
  try {
    if (passport.value && !['image/jpeg','image/png','image/webp'].includes(passport.value.type)) {
      throw new Error('Choose a JPG, PNG or WebP passport photograph.')
    }
    const uploadBucket = command === 'offer_record_signature' ? 'signed-offer-letters'
      : action.command === 'application_submit' && form.signatureMethod === 'signed_copy' ? 'application-documents'
        : action.bucket
    const [path,passportPath] = await Promise.all([
      uploadBucket && attaching.value ? uploadAttachment(attaching.value,uploadBucket) : undefined,
      passport.value ? uploadAttachment(passport.value,'application-documents') : undefined,
    ])
    const body = {
      comment: form.comment || undefined, amount: price == null ? form.amount || undefined : String(price),
      reason: form.reason || undefined, terms: form.terms || undefined, title: form.title || undefined,
      reference: form.reference || undefined, paymentType: form.paymentType, path, passportPath,
      clientEmail: action.command === 'application_open' ? form.clientEmail || undefined : undefined,
      signerName: command === 'offer_accept' ? form.signerName : undefined,
      recordId: ['payment_verify','payment_reject'].includes(action.command) ? paymentId.value : action.recordId, version: data.value?.agreement?.version,
      application: action.command === 'application_submit' ? form : undefined,
      kyc: action.command === 'application_submit' ? form.kyc : undefined,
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
      await request(endpoint + '/action', { method: 'POST', body: { ...body, command } })
    }
    selection.value = ''
    await refresh()
    await nextTick()
    message.value = 'Transaction updated.'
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
    if (kind === 'signed_offer' || kind === 'signed_application') {
      const file = await pdfFile(kind,recordId)
      saveBlob(file,kind === 'signed_offer' ? 'signed-offer-copy' : 'signed-application-copy')
      return
    }
    const result = await request<{ url: string }>(endpoint + '/document', { query: { kind, recordId } })
    window.location.assign(result.url)
  } catch {
    feedback.value = 'The document could not be downloaded.'
  }
}

function saveBlob(file: Blob, filename: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = filename + (file.type === 'application/pdf' ? '.pdf' : '.webp')
  link.click()
  URL.revokeObjectURL(url)
}

async function downloadPdf(kind: 'application' | 'offer', recordId: string) {
  try {
    const file = await pdfFile(kind,recordId)
    saveBlob(file,kind === 'application' ? 'application-form' : 'offer-letter')
  } catch {
    feedback.value = 'The document could not be downloaded.'
  }
}

async function downloadApplicationForSigning() {
  if (!data.value?.application) return
  try {
    await request(endpoint + '/application-draft', {
      method:'PUT',
      body:{ application:{
        address:form.address, idType:form.idType, idNumber:form.idNumber,
        kinName:form.kinName, kinPhone:form.kinPhone, kinRelationship:form.kinRelationship,
        arrangement:form.arrangement,
      } },
    })
    const file = await pdfFile('application',data.value.application.id)
    saveBlob(file,'application-form')
    await refresh()
    feedback.value = 'Application details saved. Sign the downloaded form and upload it here.'
  } catch (error) {
    const response = error && typeof error === 'object' && 'data' in error
      ? error.data as { data?:{ detail?:string } } | undefined : undefined
    feedback.value = response?.data?.detail ?? (error instanceof Error ? error.message : 'The application form could not be downloaded.')
  }
}

async function downloadOfferForSigning() {
  if (!data.value?.offer) return
  await downloadPdf('offer',data.value.offer.id)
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
const previewTitles = { application:'Saved application preview', signed_application:'Signed application copy preview', offer:'Offer letter preview', signed_offer:'Signed offer copy preview', agreement:'Sales agreement preview', allocation_map:'Allocation map preview', payment:'Transaction receipt preview', receipt:'Company receipt preview' }
const previewIsImage = ref(false)
const previewKind = ref<keyof typeof previewTitles>('application')
const previewRecordId = ref('')
const canPreviewApplication = computed(() =>
  ['customer','ia','admin_officer','legal_officer'].includes(auth.role)
  || (auth.role === 'finance_officer' && !!data.value?.financeAccess?.hasFullAccess),
)
const financeRestricted = computed(() => auth.role === 'finance_officer' && !data.value?.financeAccess?.hasFullAccess)

const accessFormOpen = ref(false)
const accessReason = ref('')
const accessBusy = ref(false)
const accessFeedback = ref('')
const accessError = ref('')
const accessReasonInput = ref<HTMLTextAreaElement>()

async function openAccessForm() {
  accessError.value = ''
  accessFeedback.value = ''
  accessFormOpen.value = true
  await nextTick()
  accessReasonInput.value?.focus()
}

async function submitAccessRequest() {
  if (accessBusy.value) return
  const trimmed = accessReason.value.trim()
  if (trimmed.length < 5) {
    accessError.value = 'Enter a reason (at least 5 characters).'
    return
  }
  accessBusy.value = true
  accessError.value = ''
  accessFeedback.value = ''
  try {
    await request(endpoint + '/access-request', { method: 'POST', body: { reason: trimmed } })
    accessReason.value = ''
    accessFormOpen.value = false
    await refresh()
    accessFeedback.value = 'Access request sent to Administration for approval.'
  } catch (err) {
    const response = err && typeof err === 'object' && 'data' in err
      ? err.data as { data?: { detail?: string } } | undefined
      : undefined
    accessError.value = response?.data?.detail ?? 'The access request could not be submitted.'
  } finally {
    accessBusy.value = false
  }
}

const adminAccessRemarks = reactive<Record<string, string>>({})
const adminAccessBusy = ref('')
const adminAccessMessage = ref('')
const adminAccessError = ref('')

async function reviewFinanceAccess(requestId: string, decision: 'approve' | 'reject' | 'revoke') {
  if (adminAccessBusy.value) return
  adminAccessMessage.value = ''
  adminAccessError.value = ''
  const remarks = (adminAccessRemarks[requestId] ?? '').trim()
  if (decision === 'reject' && !remarks) {
    adminAccessError.value = 'Enter a reason before declining the access request.'
    return
  }
  const promptText = decision === 'approve'
    ? 'Approve 24-hour full client access for Finance?'
    : decision === 'reject'
      ? 'Decline this Finance access request?'
      : 'Revoke Finance’s full client access?'
  if (!window.confirm(promptText)) return
  adminAccessBusy.value = requestId
  try {
    await request('/api/finance-access/' + requestId + '/review', {
      method: 'POST',
      body: { decision, remarks: remarks || undefined, durationHours: 24 },
    })
    delete adminAccessRemarks[requestId]
    await refresh()
    adminAccessMessage.value = decision === 'approve'
      ? 'Full client access approved for 24 hours.'
      : decision === 'reject'
        ? 'Access request declined.'
        : 'Full client access revoked.'
  } catch (err) {
    const response = err && typeof err === 'object' && 'data' in err
      ? err.data as { data?: { detail?: string } } | undefined
      : undefined
    adminAccessError.value = response?.data?.detail ?? 'Could not update the access request.'
  } finally {
    adminAccessBusy.value = ''
  }
}
const allocationMapSection = ref<HTMLElement>()
watch([allocationMapSection, () => route.hash], ([section, hash]) => {
  if (section && hash === '#client-project-map') section.scrollIntoView({ block:'start' })
}, { flush:'post' })

async function pdfFile(kind: string, recordId: string) {
  const { data } = await client.auth.getSession()
  if (!data.session) throw new Error('Your session has expired.')
  return $fetch<Blob>(endpoint + (kind === 'signed_offer' || kind === 'signed_application' ? '/document' : '/pdf'), {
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
  const dialog = applicationPreview.value
  if (!dialog) return
  const replacingPreview = dialog.open
  const isPayment = kind === 'payment'
  previewLoading.value = true
  previewError.value = ''
  try {
    if (isPayment) {
      releaseApplicationPreview()
      previewKind.value = kind
      if (!dialog.open) dialog.showModal()
    }
    const file = isPayment
      ? await request<{ url: string }>(endpoint + '/document',{ query:{ kind,recordId } })
        .then(({ url }) => $fetch<Blob>(url,{ responseType:'blob', cache:'no-store', referrerPolicy:'no-referrer' }))
      : await pdfFile(kind,recordId)
    if (applicationPreview.value !== dialog || ((replacingPreview || isPayment) && !dialog.open)) return
    releaseApplicationPreview()
    previewKind.value = kind
    previewIsImage.value = file.type.startsWith('image/')
    previewRecordId.value = recordId
    applicationPreviewUrl.value = URL.createObjectURL(file)
    if (!dialog.open) dialog.showModal()
  } catch {
    previewError.value = 'The document could not be previewed.'
  } finally {
    previewLoading.value = false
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
      <nav v-if="otherActions.length || counterofferAction || directorApproval || data.application || data.offer || data.payments.length || data.allocationMap || data.agreement || data.documents.length || data.history.length" class="flex flex-wrap items-center gap-x-4 gap-y-2 [&>a]:font-semibold [&>a]:underline [&>a]:underline-offset-4" aria-label="Transaction sections">
        <a v-if="otherActions.length && !counterofferOpen" href="#transaction-actions">Available actions</a>
        <a v-if="counterofferAction || directorApproval" href="#transaction-concession">Concession decision</a>
        <a v-if="data.application && canPreviewApplication" href="#client-kyc">Application and KYC</a>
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
      <div><NuxtLink :class="primaryButton" :to="{ path:'/dashboard/marketing-sales/register', query:{ source:data.sale.id } }">Start another purchase</NuxtLink></div>
    </section>
    <div :class="cards">
      <section :class="panel">
        <h2>{{ financeRestricted ? (data.verified > 0 ? 'Client' : 'Prospect') : (data.verified > 0 ? 'Client and advisor' : 'Prospect and advisor') }}</h2>
        <p>{{ data.identity?.full_name }}</p>
        <p v-if="data.identity?.phone">{{ data.identity.phone }}</p>
        <p v-if="data.identity?.email && !financeRestricted">{{ data.identity.email }}</p>
        <p v-if="data.prospect?.property_type">{{ data.prospect.property_type }}</p>
        <p v-if="data.prospect?.lead_source">Lead source · {{ data.prospect.lead_source }}</p>
        <template v-if="data.advisor">
          <p>Advisor · {{ data.advisor.first_name }} {{ data.advisor.last_name }}</p>
          <p v-if="data.advisor.email || data.advisor.phone">{{ data.advisor.email }} {{ data.advisor.phone }}</p>
        </template>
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
      <section v-if="data.concession && !financeRestricted && (auth.role !== 'customer' || data.concession.approved_amount || data.concession.counteroffer_token)" id="transaction-concession" :class="panel" class="scroll-mt-20">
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

    <section v-if="auth.role === 'finance_officer' && data.financeAccess" :class="panel" aria-label="Full client details access">
      <h2>Full client details access</h2>
      <template v-if="data.financeAccess.hasFullAccess">
        <p role="status" class="rounded-lg bg-[#e7f2eb] px-3 py-2 text-sm font-semibold text-[#1b4a37]">
          Full client access is active until {{ formatDateTime(data.financeAccess.expiresAt) }}.
        </p>
      </template>
      <template v-else>
        <p class="text-sm text-[#435c50]">
          Finance only views payment, pricing and sales agreement details by default. Request access from Administration if you need to see full client and investment details.
        </p>
        <p v-if="accessFeedback" role="status">{{ accessFeedback }}</p>
        <p v-if="accessError" role="alert">{{ accessError }}</p>
        <div v-if="data.financeAccess.latestRequest?.status === 'pending'" class="grid gap-1 rounded-lg border border-[#dce7e0] bg-[#f7fbf9] p-3 text-sm">
          <strong>Access request pending Administration approval</strong>
          <span>Requested {{ formatDateTime(data.financeAccess.latestRequest.createdAt) }}</span>
          <span>Reason · {{ data.financeAccess.latestRequest.reason }}</span>
        </div>
        <template v-else>
          <p v-if="data.financeAccess.latestRequest?.status === 'rejected'" class="text-sm text-[#7a2e22]">
            Previous request was declined{{ data.financeAccess.latestRequest.reviewRemarks ? ': ' + data.financeAccess.latestRequest.reviewRemarks : '.' }}
          </p>
          <p v-else-if="data.financeAccess.latestRequest?.status === 'revoked'" class="text-sm text-[#435c50]">
            Previous full access was revoked by Administration{{ data.financeAccess.latestRequest.reviewRemarks ? ': ' + data.financeAccess.latestRequest.reviewRemarks : '.' }}
          </p>
          <p v-else-if="data.financeAccess.latestRequest?.status === 'approved'" class="text-sm text-[#435c50]">
            Previous full access expired on {{ formatDateTime(data.financeAccess.latestRequest.expiresAt) }}.
          </p>
          <div v-if="!accessFormOpen">
            <button type="button" :class="primaryButton" :disabled="accessBusy" @click="openAccessForm">
              Request full client access
            </button>
          </div>
          <form v-else class="grid gap-3" aria-label="Request full client access" @submit.prevent="submitAccessRequest">
            <label>
              Reason for requesting full client details
              <textarea ref="accessReasonInput" v-model="accessReason" required minlength="5" maxlength="1000" placeholder="Explain why Finance needs to view non-financial client or investment details" />
            </label>
            <div class="flex flex-wrap items-center gap-3">
              <button :class="primaryButton" :disabled="accessBusy">{{ accessBusy ? 'Submitting…' : 'Submit access request' }}</button>
              <button type="button" :disabled="accessBusy" @click="accessFormOpen = false">Cancel</button>
            </div>
          </form>
        </template>
      </template>
    </section>

    <section v-if="auth.role === 'admin_officer' && data.financeAccessRequests?.length" :class="panel" aria-label="Finance client access requests">
      <h2>Finance access requests</h2>
      <p v-if="adminAccessMessage" role="status">{{ adminAccessMessage }}</p>
      <p v-if="adminAccessError" role="alert">{{ adminAccessError }}</p>
      <ul class="grid gap-3 divide-y divide-line">
        <li v-for="req in data.financeAccessRequests" :key="req.id" class="grid gap-2 pt-3 first:pt-0">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <strong>{{ req.requesterName }}</strong>
            <span class="rounded-md bg-[#e7f2eb] px-2 py-0.5 text-xs font-semibold capitalize text-[#234d3c]">{{ req.status }}</span>
          </div>
          <p class="text-sm text-[#456257]">
            Requested {{ formatDateTime(req.createdAt) }}
            <template v-if="req.status === 'approved' && req.expiresAt"> · Expires {{ formatDateTime(req.expiresAt) }}</template>
          </p>
          <p class="text-sm">Reason · {{ req.reason }}</p>
          <p v-if="req.reviewRemarks" class="text-sm text-[#456257]">Remarks · {{ req.reviewRemarks }}</p>
          <template v-if="req.status === 'pending'">
            <label class="text-sm">Remarks (required if declining)
              <input v-model.trim="adminAccessRemarks[req.id]" maxlength="1000" placeholder="Optional approval note or decline reason">
            </label>
            <div class="flex flex-wrap items-center gap-3">
              <button type="button" :class="primaryButton" :disabled="adminAccessBusy === req.id" @click="reviewFinanceAccess(req.id, 'approve')">Approve (24 hours)</button>
              <button type="button" :disabled="adminAccessBusy === req.id" @click="reviewFinanceAccess(req.id, 'reject')">Decline</button>
            </div>
          </template>
          <div v-else-if="req.status === 'approved' && req.expiresAt && Date.parse(req.expiresAt) > Date.now()">
            <button type="button" :disabled="adminAccessBusy === req.id" @click="reviewFinanceAccess(req.id, 'revoke')">Revoke access</button>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="data.clientFile" :class="panel">
      <h2>Digital client folder</h2>
      <p v-if="data.clientFile.reference"><strong>{{ data.clientFile.reference }}</strong></p>
      <NuxtLink v-if="auth.role === 'admin_officer' && data.clientFile.reference"
        :to="{ path:'/dashboard/client-folder', query:{ clientId:data.clientFile.reference } }">View all client transactions</NuxtLink>
      <p>Opened {{ formatDateTime(data.clientFile.opened_at) }}</p>
      <nav class="flex flex-wrap items-center gap-4" aria-label="Client folder records">
        <a v-if="data.offer" href="#client-offer">Offer letter</a>
        <a v-if="data.application && canPreviewApplication" href="#client-kyc">Client KYC</a>
        <a v-if="data.payments.length" href="#client-payments">Payments and receipts</a>
      </nav>
    </section>
    <section v-if="otherActions.length && !counterofferOpen" id="transaction-actions" :class="panel" class="scroll-mt-20">
      <div class="grid gap-2">
        <span class="w-fit rounded-full bg-[#fff3d5] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#694900]">Action needed</span>
        <h2 id="transaction-actions-heading">Choose your next step</h2>
        <p>{{ otherActions.length === 1 ? 'There is one step ready for you.' : 'Choose the step you want to complete. Select a card to see what you need to do.' }}</p>
      </div>
      <div class="grid gap-3 sm:grid-cols-2" role="group" aria-labelledby="transaction-actions-heading">
        <button v-for="action in otherActions" :key="(action.recordId ?? '') + action.command" type="button"
          class="group flex min-h-24 items-start gap-3 rounded-xl border p-4 text-left transition hover:-translate-y-0.5 hover:border-[#759b84] hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          :class="selection === (action.recordId ?? '') + action.command
            ? 'border-brand bg-[#edf6f0] ring-2 ring-brand/20'
            : 'border-[#dce7e0] bg-white hover:bg-[#f8fbf9]'"
          :aria-pressed="selection === (action.recordId ?? '') + action.command"
          @click="selectAction(action)">
          <span class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-[#e7f2eb] font-bold text-[#234d3c]" aria-hidden="true">
            {{ selection === (action.recordId ?? '') + action.command ? '✓' : '>' }}
          </span>
          <span class="grid flex-1 gap-1">
            <strong>{{ action.label }}</strong>
            <small class="font-normal text-[#53665c]">{{ actionGuidance[action.command] ?? 'Complete this step to move the transaction forward.' }}</small>
          </span>
          <span v-if="selection === (action.recordId ?? '') + action.command" class="rounded-full bg-brand px-2 py-1 text-xs font-bold text-white">Selected</span>
        </button>
      </div>
      <form v-if="selected" ref="actionDetails" class="grid gap-3 rounded-xl border border-[#dce7e0] bg-[#f8fbf9] p-4" aria-labelledby="selected-action-title" @submit.prevent="submit">
        <h3 id="selected-action-title">{{ selected.label }}</h3>
        <p v-if="actionGuidance[selected.command]" class="-mt-2 text-sm text-[#53665c]">{{ actionGuidance[selected.command] }}</p>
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
          <fieldset v-if="selected.command === 'offer_accept'" class="grid gap-3">
            <legend>How would you like to sign the offer?</legend>
            <label class="flex items-center gap-2">
              <input v-model="form.offerSignatureMethod" type="radio" value="typed_name">
              Type your full name
            </label>
            <label class="flex items-center gap-2">
              <input v-model="form.offerSignatureMethod" type="radio" value="signed_copy">
              Download, sign and upload a copy
            </label>
            <label v-if="form.offerSignatureMethod === 'typed_name'">Full name to sign the offer
              <input ref="offerSigner" v-model.trim="form.signerName" required maxlength="150" autocomplete="name">
              <small>Entering your name and submitting records your acceptance of this offer.</small>
            </label>
            <template v-else>
              <button type="button" class="w-fit font-semibold text-brand underline" @click="downloadOfferForSigning">
                Download offer letter to sign
              </button>
              <label>Signed offer copy (PDF up to 3 MB; images up to 12 MB and compressed automatically)
                <input :key="selection + '-signed-offer'" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required @change="pickFile">
              </label>
            </template>
          </fieldset>
          <label v-if="selected.command === 'application_open'">Client email for portal access
            <input v-model.trim="form.clientEmail" :readonly="!!data.identity?.email" type="email" maxlength="254">
          </label>
          <label v-if="selected.command === 'investment_prepare'">Document title <input v-model="form.title" required maxlength="150"></label>
          <template v-if="selected.command === 'allocation_map_record'">
            <label>Assigned plot or slot <input v-model.trim="form.title" required maxlength="150"></label>
            <label>Street <input v-model.trim="form.reference" required maxlength="120"></label>
          </template>
          <template v-if="selected.command === 'payment_submit'">
            <label>Payment type <select v-model="form.paymentType"><option value="full">Full</option><option value="installment">Installment</option></select></label>
          </template>
          <label v-if="['payment_verify','payment_reject'].includes(selected.command)">Payment to review
            <select v-model="paymentId" required>
              <option value="" disabled>Choose a payment</option>
              <option v-for="payment in data.payments.filter(item => item.status === 'pending')" :key="payment.id" :value="payment.id">
                {{ formatDate(payment.created_at) }} · {{ formatNaira(payment.amount) }}
              </option>
            </select>
          </label>
          <button v-if="['payment_verify','payment_reject'].includes(selected.command) && data.payments.some(payment => payment.id === paymentId && payment.hasFile)"
            :class="primaryButton" type="button" :disabled="previewLoading" @click="previewDocument('payment',paymentId)">View transaction receipt</button>
          <template v-if="selected.command === 'application_submit'">
            <ApplicationKycFields v-model="form.kyc" />
            <div :class="cards">
              <label>Residential address <input v-model="form.address" required maxlength="300"></label>
              <IdentificationTypeSelect v-model="form.idType" :saved-type="data.application?.id_type" required />
              <label>Identification number <input v-model="form.idNumber" required maxlength="100"></label>
              <label>Next of kin <input v-model="form.kinName" required maxlength="150"></label>
              <label>Next of kin phone <input v-model="form.kinPhone" required maxlength="30"></label>
              <label>Relationship <input v-model="form.kinRelationship" required maxlength="100"></label>
              <PaymentPlanSelect v-if="data.sale.stage === 'application'" v-model="form.arrangement" :saved-plan="data.application?.payment_arrangement" />
            </div>
            <fieldset class="grid gap-3">
              <legend>How would you like to sign the application?</legend>
              <label class="flex items-center gap-2">
                <input v-model="form.signatureMethod" type="radio" value="typed_name">
                Type your full name
              </label>
              <label class="flex items-center gap-2">
                <input v-model="form.signatureMethod" type="radio" value="signed_copy">
                Download, sign and upload a copy
              </label>
              <label v-if="form.signatureMethod === 'typed_name'">Signature (full name)
                <input v-model="form.signature" required maxlength="150"></label>
              <template v-else>
                <button type="button" class="w-fit font-semibold text-brand underline" @click="downloadApplicationForSigning">
                  Save details and download application form
                </button>
                <label>Signed application copy (PDF up to 3 MB; images up to 12 MB and compressed automatically)
                  <input :key="selection + '-signed-application'" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required @change="pickFile">
                </label>
              </template>
            </fieldset>
            <label :class="passportUpload">Passport photograph (JPG, PNG or WebP, up to 12 MB; compressed automatically)
              <input :key="selection + '-passport'" type="file" accept="image/png,image/jpeg,image/webp"
                :required="!data.application?.hasPassport" @change="pickPassport">
            </label>
            <label class="grid cursor-pointer grid-cols-[1.15rem_minmax(0,1fr)] items-start gap-3 rounded-lg border border-line bg-paper p-4">
              <input class="mt-0.5! size-[1.15rem]! p-0! accent-brand" v-model="form.declaration" type="checkbox" required>
              <span class="grid gap-1"><strong>Declaration</strong>
                <span class="font-normal">I confirm that the information in this application is accurate.</span>
              </span>
            </label>
          </template>
          <label v-if="selected.bucket">{{ selected.command === 'payment_submit' ? 'Transaction receipt image (JPG, PNG or WebP, up to 3 MB)' : 'Attachment (up to 3 MB)' }}
            <input :key="selection" type="file" :accept="selected.bucket === 'payment-evidence' ? 'image/png,image/jpeg,image/webp' : ['investment-documents','allocation-maps'].includes(selected.bucket) ? 'application/pdf' : 'application/pdf,image/png,image/jpeg,image/webp'"
              required @change="pickFile">
          </label>
        <div class="flex flex-wrap gap-3">
          <button :class="primaryButton" :disabled="busy">{{ selected.label }}</button>
          <button type="button" class="rounded-lg border border-[#b8c9bf] px-4 py-2.5 font-semibold text-[#435c50] hover:bg-white"
            :disabled="busy" @click="selection = ''">Choose a different action</button>
        </div>
      </form>
    </section>
    <p v-if="feedback" role="status">{{ feedback }}</p>

    <section v-if="data.application && canPreviewApplication" id="client-kyc" :class="panel" class="scroll-mt-20">
      <h2>Application and KYC</h2>
      <div v-if="data.application && canPreviewApplication">
        <div class="flex flex-wrap gap-3">
          <button :class="primaryButton" type="button" :disabled="previewLoading" @click="previewDocument('application',data.application.id)">
            Preview application form
          </button>
          <button type="button" class="font-semibold text-brand underline" @click="downloadPdf('application',data.application.id)">
            Download application form
          </button>
          <button v-if="data.application.hasSignedCopy" type="button" class="font-semibold text-brand underline"
            :disabled="previewLoading" @click="previewDocument('signed_application',data.application.id)">Preview signed application copy</button>
          <button v-if="data.application.hasSignedCopy" type="button" class="font-semibold text-brand underline"
            @click="download('signed_application',data.application.id)">Download signed application copy</button>
        </div>
      </div>
    </section>

    <section v-if="data.offer" id="client-offer" :class="panel" class="scroll-mt-20">
      <button :class="primaryButton" type="button" :disabled="previewLoading" @click="previewDocument('offer',data.offer.id)">
        Preview offer letter
      </button>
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
      <div v-if="previewKind === 'application' && data.application" class="mb-3 grid gap-2">
        <p v-if="data.application.status === 'correction_requested' && data.application.customer_correction">{{ data.application.customer_correction }}</p>
        <div v-if="auth.role === 'ia' && data.identity?.email">
          <button type="button" @click="applicationPreview?.close(); copyApplicationLink()">Copy application link</button>
        </div>
      </div>
      <div v-if="['offer','signed_offer'].includes(previewKind) && data.offer" class="mb-3 flex flex-wrap items-center gap-3">
        <button v-if="previewKind === 'offer' && previewRecordId === data.offer.id && offerSignAction"
          :class="primaryButton" type="button" :disabled="busy || previewLoading" @click="openOfferSignature">Sign offer</button>
        <button v-if="previewKind === 'offer' && previewRecordId === data.offer.id"
          type="button" class="font-semibold text-brand underline" @click="downloadPdf('offer',data.offer.id)">Download offer letter</button>
        <button v-if="previewKind === 'offer' && data.offer.hasSignedCopy && (['customer','ia','admin_officer','legal_officer'].includes(auth.role) || (auth.role === 'finance_officer' && !!data.financeAccess?.hasFullAccess))"
          type="button" :disabled="previewLoading" @click="previewDocument('signed_offer',data.offer.id)">Preview signed offer copy</button>
        <button v-if="previewKind === 'signed_offer'" type="button" @click="download('signed_offer',data.offer.id)">Download signed offer copy</button>
        <button v-if="previewKind === 'signed_offer'" type="button" :disabled="previewLoading" @click="previewDocument('offer',data.offer.id)">Back to offer letter</button>
        <details v-if="data.offerHistory?.some(letter => letter.id !== data?.offer?.id)">
          <summary>Offer letter versions</summary>
          <ul>
            <li v-for="letter in data.offerHistory" :key="letter.id">
              <button type="button" :disabled="previewLoading || (previewKind === 'offer' && previewRecordId === letter.id)"
                @click="previewDocument('offer',letter.id)">{{ letter.reference }} · Version {{ letter.version }} · {{ letter.validity }}</button>
            </li>
          </ul>
        </details>
      </div>
      <p v-if="previewLoading && !applicationPreviewUrl" role="status" class="py-8 text-center">Loading transaction receipt…</p>
      <p v-if="previewError" role="alert">{{ previewError }}</p>
      <img v-if="applicationPreviewUrl && previewIsImage" class="mx-auto max-h-[72dvh] max-w-full object-contain" :src="applicationPreviewUrl" alt="Uploaded transaction receipt">
      <iframe v-else-if="applicationPreviewUrl" class="block h-[72dvh] w-full border border-line" :src="applicationPreviewUrl" :title="previewTitles[previewKind] + ' PDF'"></iframe>
    </dialog>

    <section v-if="data.payments.length" id="client-payments" :class="panel" class="scroll-mt-20">
      <h2>Payment history</h2>
      <div class="overflow-x-auto"><table>
        <thead><tr><th>Submitted</th><th>Amount</th><th>Status</th><th>Company receipt</th><th>Transaction receipt</th></tr></thead>
        <tbody><tr v-for="payment in data.payments" :key="payment.id">
          <td>{{ formatDate(payment.created_at) }}</td><td>{{ formatNaira(payment.amount) }}</td>
          <td>{{ payment.status }}<p v-if="payment.rejectionReason">{{ payment.rejectionReason }}</p></td>
          <td><button v-if="payment.receipt" type="button" :disabled="previewLoading" @click="previewDocument('receipt',payment.id)">Preview company receipt</button><span v-else>—</span></td>
          <td><button v-if="payment.hasFile" :class="primaryButton" type="button" :disabled="previewLoading"
            @click="previewDocument('payment',payment.id)">View transaction receipt</button><span v-else>—</span></td>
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
      <div><button :class="primaryButton" type="button" :disabled="previewLoading" @click="previewDocument('agreement',data.agreement.id)">Preview sales agreement</button></div>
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
