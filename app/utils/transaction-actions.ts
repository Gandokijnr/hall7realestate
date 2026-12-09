import type { RoleKey } from './roles'
import type { ApplicationKyc } from '~~/shared/application-kyc'
import { directorApprovalStatuses } from '~~/shared/concession-stages'

export interface TransactionDetail {
  sale: {
    id: string; advisor_id: string; reference_number: string; stage: string; standard_price: number; final_price: number | null
    application_status: string | null; offer_status: string | null; agreement_status: string | null
    property_projects: { name: string; location: string } | null
  }
  prospect: { interested_unit:string | null; area_sqm:number | null; property_type:string | null;
    lead_source?:string; proposed_amount?:number; payment_arrangement?:string | null } | null
  identity: { full_name:string; phone?:string; email?:string | null } | null
  advisor: { first_name: string; last_name: string; email: string; phone: string | null } | null
  concession: { status:string; approved_amount:number | null; proposed_amount?:number; counteroffer_amount?:number
    counteroffer_token?:string; counteroffer_reply?:string; counteroffer_message?:string; reason?:string; hod_remarks?:string } | null
  application: {
    id: string; status: string; full_name: string; email: string; phone: string; address: string; id_type: string; id_number: string
    next_of_kin_name: string; next_of_kin_phone: string; next_of_kin_relationship: string; signature_name: string
    payment_arrangement: string; hasFile: boolean; hasPassport:boolean
    customer_correction?: string
    kyc_details?: ApplicationKyc
    advisor_signed_copy?: boolean
  } | null
  offer: {
    id: string; status: string; issued_at: string; offer_reference: string; version: number; customer_name: string
    customer_address: string; project_name: string; interested_unit: string; agreed_price: number; payment_arrangement: string; terms: string
    hasSignedCopy: boolean; acceptance_method: string | null; area_sqm:number | null
    property_type:string | null; property_location:string | null; unit_count:number | null
    signer_name?:string | null
    payment_account:{ bank_name:string; account_name:string; account_number:string } | null
  } | null
  offerHistory?: { id:string; reference:string; version:number; validity:'CURRENT' | 'INVALID' }[]
  payments: { id: string; status: string; amount: number; created_at: string; hasFile: boolean; rejectionReason?:string | null;
    receipt: string | null }[]
  agreement: { id: string; status: string; version: number; snapshot?: Record<string, string | number | null>
    admin_signed_at: string | null; finance_signed_at: string | null; admin_comments?: string; finance_comments?: string } | null
  documents: { id: string; title: string; issued_at: string | null; status: string }[]
  history: { id?:string; created_at: string; from_stage:string | null; to_stage: string; performed_by_role: string | null }[]
  activity: { action: string; user_role: string | null; created_at: string; comment?: string; amount?: number | null }[]
  verified: number
  balance: number | null
  clientFile:{ id:string; opened_at:string; reference:string | null } | null
  allocationMap?: { id:string; plot:string; street:string; version:number } | null
  financeAccess?: {
    hasFullAccess: boolean
    expiresAt: string | null
    latestRequest: {
      id: string
      status: 'pending' | 'approved' | 'rejected' | 'revoked'
      reason: string
      reviewRemarks: string | null
      createdAt: string
      reviewedAt: string | null
      expiresAt: string | null
    } | null
  }
  financeAccessRequests?: {
    id: string
    status: 'pending' | 'approved' | 'rejected' | 'revoked'
    reason: string
    reviewRemarks: string | null
    createdAt: string
    reviewedAt: string | null
    expiresAt: string | null
    requesterName: string
  }[]
}

interface Action {
  command: string
  label: string
  amount?: boolean
  reason?: boolean
  comment?: boolean
  concession?: boolean
  terms?: boolean
  recordId?: string
  bucket?: string
}

export function transactionActions(data: TransactionDetail, role: RoleKey): Action[] {
  const { sale, concession, application, offer, payments, agreement } = data
  const actions: Action[] = []
  const canAcceptStandard = sale.stage === 'prospect'
  const canSubmitKyc = !!application && ['draft','correction_requested'].includes(application.status)
    && (sale.stage === 'application' || !!offer?.issued_at)
  if (role === 'ia') {
    if (canAcceptStandard) actions.push({ command:'record_standard_acceptance',label:'Record agreement to company price',comment:true })
    if (concession?.status === 'awaiting_customer_acceptance') {
      actions.push({ command:'record_approved_price_acceptance',label:'Record client acceptance of the approved price',comment:true })
    }
    if ((sale.stage === 'prospect' && !concession)
      || (sale.stage === 'application' && sale.application_status === 'draft')
      || (sale.stage === 'offer_letter' && !offer)) {
      actions.push({ command: 'submit_concession', label: 'Start customer-requested negotiation', amount: true, reason: true, comment: true })
    }
    if (sale.stage === 'concession' && ['returned_for_clarification','counteroffer_proposed'].includes(concession?.status ?? '')) {
      actions.push({ command: 'resubmit', label: 'Send a revised price to the HOD', concession: true, amount: true, reason: true, comment: true })
    }
    if (sale.stage === 'application' && !application) actions.push({ command:'application_open',label:'Send application form to client' })
    if (sale.stage === 'offer_letter' && ['submitted','resubmitted','reviewed'].includes(application?.status ?? '')) {
      actions.push({ command:offer ? 'offer_reissue' : 'offer_issue',label:offer ? 'Generate revised offer letter' : 'Generate offer letter',terms:true })
    }
    if (sale.stage === 'application' && (canSubmitKyc || (!application && sale.application_status === 'draft'))) {
      actions.push({ command:'application_save_draft',label:'Save application draft' })
    }
    if (canSubmitKyc) actions.push({ command:'kyc_record',label:'Submit application from signed client copy' })
    if (sale.stage === 'sales_agreement' && (!agreement || ['draft','returned'].includes(agreement.status))) {
      actions.push({ command: 'agreement_submit', label: 'Complete and submit sales agreement form', comment: true })
    }
  }
  if (role === 'hod' && ['submitted_to_hod','under_hod_review'].includes(concession?.status ?? '')) {
    actions.push({ command: 'hod_forward', label: 'Forward to Director', concession: true, comment: true },
      { command: 'hod_return', label: 'Return for clarification', concession: true, comment: true })
  }
  if (role === 'director' && sale.stage === 'concession') {
    const status = concession?.status ?? ''
    if (directorApprovalStatuses.has(status)) {
      actions.push({ command:'director_approve',label:'Give final price approval',concession:true,comment:true })
    }
    if (['pending_director_approval','counteroffer_proposed'].includes(status)) {
      actions.push({ command: 'director_reject', label: 'Reject this price and return to the advisor', concession: true, comment: true },
        { command: 'director_counteroffer', label: 'Send counteroffer to client', concession: true, amount: true, comment: true },
        { command: 'director_return', label: 'Return for clarification', concession: true, comment: true })
    }
  }
  if (role === 'customer') {
    if (canAcceptStandard) {
      actions.push({ command: 'accept_standard', label: 'Accept standard price' })
    }
    if (concession?.status === 'awaiting_customer_acceptance') {
      actions.push({ command: 'customer_accept', label: 'Accept approved price', concession: true },
        { command: 'customer_decline', label: 'Decline approved price', concession: true })
    }
    if (concession?.status === 'counteroffer_proposed' && concession.counteroffer_token) {
      actions.push({ command:'customer_counteroffer_accept',label:'Accept counteroffer',concession:true,recordId:concession.counteroffer_token },
        { command:'customer_counteroffer_decline',label:'Decline counteroffer',concession:true,recordId:concession.counteroffer_token })
    }
    if (canSubmitKyc) {
      actions.push({ command:'application_submit',label:'Submit application and KYC' })
    }
    if (sale.stage === 'offer_letter' && offer?.status === 'issued') {
      actions.push({ command: 'offer_accept', label: 'Sign and accept offer letter', recordId: offer.id },
        { command: 'offer_decline', label: 'Decline offer letter', recordId: offer.id })
    }
  }
  if (role === 'admin_officer') {
    if (data.clientFile) actions.push({ command:'allocation_map_record', label:'Record project allocation map', bucket:'allocation-maps' })
    if (!data.clientFile && payments.some(payment => !!payment.receipt)) {
      actions.push({ command:'client_file_open',label:'Generate client account and open folder' })
    }
    if (['submitted','resubmitted'].includes(application?.status ?? '')) {
      actions.push({ command: 'application_review', label: 'Verify client KYC', comment: true },
        { command: 'application_return', label: 'Request KYC corrections', comment: true })
    }
    if (sale.stage === 'handover') actions.push({ command:'handover_record',label:'Record completed handover',comment:true })
    if (sale.stage === 'ownership_transfer') actions.push({ command:'transfer_record',label:'Record ownership transfer',comment:true })
  }
  if (['ia','customer'].includes(role) && sale.offer_status === 'customer_accepted' && (data.balance ?? 0) > 0) {
    actions.push({ command: 'payment_submit', label: 'Submit payment evidence', amount: true, bucket: 'payment-evidence' })
  }
  if (role === 'finance_officer' && payments.some(payment => payment.status === 'pending')) {
    actions.push({ command: 'payment_verify', label: 'Verify payment', comment: true })
    actions.push({ command: 'payment_reject', label: 'Reject payment evidence', comment: true })
  }
  if (agreement && (role === 'admin_officer' || (role === 'finance_officer' && !!agreement.admin_signed_at))
    && ['submitted','admin_signed','finance_signed'].includes(agreement.status)) {
    const department = role === 'admin_officer' ? 'admin' : 'finance'
    if (!(role === 'admin_officer' ? agreement.admin_signed_at : agreement.finance_signed_at)) {
      actions.push({ command: 'agreement_' + department + '_sign', label: 'Sign agreement', comment: true })
    }
    actions.push({ command: 'agreement_' + department + '_return', label: 'Return agreement for correction', comment: true })
  }
  if (role === 'legal_officer' && ['documentation','completed'].includes(sale.stage)) {
    actions.push({ command: 'investment_prepare', label: 'Upload investment document', bucket: 'investment-documents' })
    if (sale.stage === 'documentation') actions.push({ command: 'investment_correction', label: 'Request legal corrections', comment: true })
    for (const document of data.documents) {
      if (document.status === 'in_progress') actions.push({
        command: 'investment_ready', label: 'Mark ready · ' + document.title, recordId: document.id,
      })
      if (document.status === 'ready') actions.push({
        command: 'investment_issue', label: 'Issue · ' + document.title, recordId: document.id,
      })
    }
  }
  return actions
}
