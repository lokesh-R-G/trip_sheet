import type { PageId } from '../../components/layout/Sidebar';

export const PAGE_PERMISSIONS: Record<PageId, string[]> = {
  dashboard: ['dashboard.view', 'trips.read', 'drivers.read', 'vehicles.read'],
  drivers: ['drivers.read'],
  'driver-attendance': ['attendance.read'],
  'salary-structures': ['salary_structures.read'],
  advances: ['advances.read'],
  vehicles: ['vehicles.read'],
  'fuel-topups': ['fuel_topups.read'],
  trips: ['trips.read'],
  expenses: ['expenses.read'],
  settlements: ['settlements.read'],
  'fuel-deductions': ['fuel_deductions.read'],
  benchmarks: ['benchmarks.read'],
  'payroll-dashboard': ['payroll.read'],
  'monthly-payroll': ['payroll.read'],
  payslips: ['payslips.read', 'payroll.read'],
  'tlcm-integration': ['integrations.read'],
  'integration-logs': ['integrations.read'],
  'users-permissions': ['iam.users.read'],
  'roles-management': ['iam.roles.read'],
  'security-settings': ['iam.security_settings.read'],
  'active-sessions': ['iam.sessions.read'],
  'audit-logs': ['audit_logs.read'],
  settings: ['bata.read', 'fuel_policies.read', 'iam.security_settings.read'],
};

export function canAccessPage(
  pageId: PageId,
  hasAnyPermission: (codes: string[]) => boolean
): boolean {
  const required = PAGE_PERMISSIONS[pageId];
  if (!required || required.length === 0) return false;
  return hasAnyPermission(required);
}
