import { saleStages } from '~~/shared/sale-stages'
import { roleLabel, type RoleKey } from './roles'

const milestones: Record<keyof typeof saleStages, string> = {
  prospect: 'Prospect registered',
  concession: 'Price negotiation started',
  application: 'Application stage opened',
  offer_letter: 'Ready for offer preparation',
  payment: 'Payment stage opened',
  client_account: 'Ready for client account setup',
  sales_agreement: 'Ready for sales agreement preparation',
  documentation: 'Ready for Legal to prepare documents',
  handover: 'Property handover can be recorded',
  ownership_transfer: 'Ready to record ownership transfer',
  completed: 'Property transaction completed',
}

export function stageName(stage: string) {
  return saleStages[stage as keyof typeof saleStages] ?? stage.replaceAll('_', ' ')
}

export function stageHistoryTitle(from: string | null, to: string) {
  if (from === 'offer_letter' && to === 'application') return 'Application returned for corrections'
  return milestones[to as keyof typeof milestones] ?? 'Moved to ' + stageName(to)
}

export function historyRole(role: string | null) {
  if (!role) return ''
  const label = roleLabel(role as RoleKey)
  return label === role ? role.replaceAll('_', ' ') : label
}

const activityLabels: Record<string, string> = {
  accept_standard: 'Customer accepted the listed price',
  record_standard_acceptance: 'Advisor recorded acceptance of the listed price',
  record_approved_price_acceptance: 'Advisor recorded acceptance of the approved price',
  application_open: 'Application sent to the customer',
  application_save_draft: 'Application draft saved',
  application_submit: 'Application submitted',
  kyc_record: 'Advisor submitted the signed application',
  application_review: 'Administration reviewed the application',
  application_return: 'Application returned for corrections',
  offer_issue: 'Offer letter issued',
  offer_reissue: 'Revised offer letter issued',
  offer_accept: 'Customer accepted the offer letter',
  offer_decline: 'Customer declined the offer letter',
  offer_record_signature: 'Signed offer letter recorded',
  payment_submit: 'Payment evidence submitted',
  payment_verify: 'Finance verified the payment',
  payment_reject: 'Finance rejected the payment evidence',
  client_file_open: 'Administration opened the client file',
  agreement_submit: 'Sales agreement submitted for review',
  agreement_admin_sign: 'Administration approved the sales agreement',
  agreement_admin_return: 'Administration returned the sales agreement for corrections',
  agreement_finance_sign: 'Finance approved the sales agreement',
  agreement_finance_return: 'Finance returned the sales agreement for corrections',
  investment_prepare: 'Legal uploaded an investment document',
  investment_ready: 'Legal marked an investment document ready',
  investment_issue: 'Legal issued an investment document',
  investment_correction: 'Legal requested corrections',
  handover_record: 'Property handover recorded',
  transfer_record: 'Ownership transfer recorded',
  allocation_map_recorded: 'Administration saved the property allocation map',
  submitted: 'Price proposal submitted',
  resubmitted: 'Revised price proposal submitted',
  hod_forwarded: 'Head of Marketing & Sales forwarded the proposal',
  director_approved: 'Director approved the negotiated price',
  director_rejected: 'Director rejected the price proposal',
  counteroffer_proposed: 'Counteroffer sent to the customer',
  customer_accepted: 'Customer accepted the counteroffer',
  customer_declined: 'Customer declined the counteroffer',
}

export function activityTitle(action: string) {
  return activityLabels[action] ?? action.replaceAll('_', ' ').replace(/^[a-z]/, letter => letter.toUpperCase())
}
