import { homeForRole, type RoleKey } from './roles'

interface MenuItem {
  label: string
  to: string
  icon: string
}

export interface MenuSection {
  label: string
  items: MenuItem[]
}

export function workspaceNavigation(role: RoleKey): MenuSection[] {
  if (role === 'customer') {
    return [
      { label: 'My workspace', items: [
        { label: 'My Projects', to: '/portal', icon: 'i-lucide-house' },
        { label: 'My property progress', to: '/portal/progress', icon: 'i-lucide-hard-hat' },
        { label: 'My inspections', to: '/portal/intake', icon: 'i-lucide-calendar-days' },
      ] },
      { label: 'Property services', items: [
        { label: 'Property enquiry', to: '/interest', icon: 'i-lucide-message-circle-question-mark' },
        { label: 'Book an inspection', to: '/portal/inspection', icon: 'i-lucide-calendar-plus' },
      ] },
    ]
  }

  const work: MenuItem[] = [{ label: 'Overview', to: homeForRole(role), icon: 'i-lucide-layout-dashboard' }]
  if (role === 'ia') {
    work.push({ label: 'Register a prospect', to: '/dashboard/marketing-sales/register', icon: 'i-lucide-user-round-plus' })
  }
  if (['project_officer','admin_officer','super_admin'].includes(role)) {
    work.push({ label: 'Paid prospects', to: '/dashboard/construction', icon: 'i-lucide-hard-hat' })
  } else if (['coo','director','ia'].includes(role)) {
    work.push({ label: 'Construction tracking', to: '/dashboard/construction', icon: 'i-lucide-hard-hat' })
  }
  if (['ia','hod','admin_officer','director','coo','super_admin'].includes(role)) {
    work.push({ label: 'Enquiries & inspections', to: '/dashboard/intake', icon: 'i-lucide-inbox' })
  }
  if (['super_admin','admin_officer','director'].includes(role)) {
    work.push({
      label: role === 'director' ? 'Project approvals' : 'Property projects',
      to: '/dashboard/projects',
      icon: role === 'director' ? 'i-lucide-clipboard-check' : 'i-lucide-building-2',
    })
  }
  return [
    { label: 'Workspace', items: work },
    { label: 'Communication', items: [{ label: 'Internal memos', to: '/dashboard/memos', icon: 'i-lucide-messages-square' }] },
    ...(role === 'super_admin' ? [{
      label: 'Administration',
      items: [{ label: 'Users & settings', to: '/dashboard/settings', icon: 'i-lucide-settings-2' }],
    }] : []),
  ]
}
