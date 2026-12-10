export type RoleKey =
  | 'super_admin'
  | 'director'
  | 'coo'
  | 'hod'
  | 'ia'
  | 'admin_officer'
  | 'finance_officer'
  | 'legal_officer'
  | 'project_officer'
  | 'customer'

export interface Profile {
  id: string
  email: string
  first_name: string
  last_name: string
  phone: string | null
  status: 'active' | 'suspended'
  system_role: RoleKey
  created_at: string
}

export const STAFF_ROLES: RoleKey[] = ['super_admin', 'director', 'coo', 'hod', 'ia', 'admin_officer', 'finance_officer', 'legal_officer', 'project_officer']

export function isStaff(role: RoleKey): boolean {
  return STAFF_ROLES.includes(role)
}

export function roleLabel(role: RoleKey): string {
  const labels: Record<RoleKey, string> = {
    super_admin: 'Super Admin',
    director: 'Director',
    coo: 'Chief Operating Officer',
    hod: 'Head of Department',
    ia: 'Investment Advisor',
    admin_officer: 'Administrative Officer',
    finance_officer: 'Finance Officer',
    legal_officer: 'Legal Officer',
    project_officer: 'Project Officer',
    customer: 'Customer',
  }
  return labels[role] ?? role
}

/** Where each role lands after login. */
export function homeForRole(role: RoleKey): string {
  if (role === 'customer') return '/portal'
  if (role === 'finance_officer') return '/dashboard/finance'
  if (role === 'admin_officer') return '/dashboard/administration'
  if (role === 'legal_officer') return '/dashboard/legal'
  if (role === 'project_officer') return '/dashboard/construction'
  if (role === 'director' || role === 'coo') return '/dashboard/management'
  return '/dashboard/marketing-sales'
}

export function formatNaira(value: number | string | null | undefined): string {
  const n = typeof value === 'string' ? Number(value) : value
  if (n === null || n === undefined || !Number.isFinite(n)) return '₦0.00'
  return '₦' + n.toLocaleString('en-NG', { minimumFractionDigits:2, maximumFractionDigits:2 })
}

export function formatApprovedDiscount(listedPrice: number, approvedPrice: number | null | undefined): string {
  return approvedPrice == null ? '—' : formatNaira(Math.max(0, listedPrice - approvedPrice))
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-NG', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Africa/Lagos' })
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-NG', {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos',
  })
}
