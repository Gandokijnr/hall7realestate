import type { saleStages } from '~~/shared/sale-stages'
import type { RoleKey } from './roles'

type WorkItem = { label: string; detail: string; icon: string } & (
  { to: string } | { stage: keyof typeof saleStages } | { counteroffers: true }
)

export const workspaceOverview: Record<RoleKey, { description: string; items: WorkItem[] }> = {
  ia: {
    description: 'Register prospects, follow negotiations and guide clients through their purchase.',
    items: [
      { label: 'Register a prospect', detail: 'Save a prospect and send their portal setup email.', icon: 'user-round-plus', to: '/dashboard/marketing-sales/register' },
      { label: 'Open assigned enquiries', detail: 'See clients assigned to you and turn enquiries into prospects.', icon: 'inbox', to: '/dashboard/intake' },
      { label: 'Track negotiations', detail: 'Check proposed prices, counteroffers and decisions.', icon: 'handshake', stage: 'concession' },
    ],
  },
  hod: {
    description: 'Review your team’s prospects and guide negotiations through Director review.',
    items: [
      { label: 'Review concessions', detail: 'Open a negotiation to forward it or request clarification.', icon: 'handshake', stage: 'concession' },
      { label: 'View team prospects', detail: 'See the prospects registered by your advisors.', icon: 'users', stage: 'prospect' },
      { label: 'Manage incoming enquiries', detail: 'Assign enquiries and coordinate inspections.', icon: 'inbox', to: '/dashboard/intake' },
    ],
  },
  admin_officer: {
    description: 'Review client applications, open client files and approve sales agreements.',
    items: [
      { label: 'Review applications', detail: 'Check client details and supporting documents.', icon: 'clipboard-check', stage: 'application' },
      { label: 'Open client files', detail: 'Find purchases at the client account stage after payment verification.', icon: 'folder-open', stage: 'client_account' },
      { label: 'Find client by offer reference', detail: 'Open a client’s transaction history across Hall7 and StepOne.', icon: 'search', to: '/dashboard/client-folder' },
      { label: 'Review sales agreements', detail: 'Open a transaction to review or sign its agreement.', icon: 'file-check', stage: 'sales_agreement' },
      { label: 'Review finance access', detail: 'Approve or revoke Finance requests for full client details.', icon: 'shield-check', to: '/dashboard/administration#finance-access-requests' },
    ],
  },
  finance_officer: {
    description: 'Verify submitted payments and review agreements for clients who have made a payment.',
    items: [
      { label: 'Review payments', detail: 'Open payment-stage sales and check the evidence submitted.', icon: 'wallet', stage: 'payment' },
      { label: 'Review sales agreements', detail: 'Check deposits and balances before signing.', icon: 'file-check', stage: 'sales_agreement' },
    ],
  },
  director: {
    description: 'Decide concession requests, review projects and monitor sales progress.',
    items: [
      { label: 'Review concessions and counteroffers', detail: 'Find negotiations forwarded for your decision and counteroffers sent to clients.', icon: 'handshake', counteroffers: true },
      { label: 'Review property projects', detail: 'Open the project list to review and approve projects.', icon: 'building-2', to: '/dashboard/projects' },
    ],
  },
  coo: {
    description: 'Monitor negotiations, payments and documentation across the company.',
    items: [
      { label: 'Track concessions', detail: 'Follow negotiations and decisions across the sales team.', icon: 'handshake', stage: 'concession' },
      { label: 'Track payments', detail: 'See sales at the payment stage.', icon: 'wallet', stage: 'payment' },
      { label: 'Track investment documents', detail: 'See transactions at the documentation stage.', icon: 'files', stage: 'documentation' },
    ],
  },
  legal_officer: {
    description: 'Prepare and issue investment documents from approved sales agreements.',
    items: [
      { label: 'Open investment documents', detail: 'Find sales ready for Legal and open their transaction files.', icon: 'files', stage: 'documentation' },
      { label: 'View completed sales', detail: 'Find completed transactions and their records.', icon: 'circle-check', stage: 'completed' },
    ],
  },
  project_officer: {
    description: 'Find prospects with a verified payment and report their current project stage to Administration.',
    items: [],
  },
  super_admin: {
    description: 'Manage staff accounts, team assignments and property projects.',
    items: [
      { label: 'Manage users and roles', detail: 'Configure staff access and assign advisors to supervisors.', icon: 'users', to: '/dashboard/settings' },
      { label: 'Manage property projects', detail: 'Open the property catalogue and project settings.', icon: 'building-2', to: '/dashboard/projects' },
      { label: 'Open enquiries and inspections', detail: 'See the shared intake queue.', icon: 'inbox', to: '/dashboard/intake' },
    ],
  },
  customer: {
    description: 'Open a purchase to follow its progress, respond to offers and manage payments.',
    items: [
      { label: 'View my inspections', detail: 'Check the status of your property inspections.', icon: 'calendar-days', to: '/portal/intake' },
      { label: 'Book a property inspection', detail: 'Request a date to visit a property.', icon: 'calendar-plus', to: '/portal/inspection' },
    ],
  },
}
