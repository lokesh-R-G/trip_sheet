export type AccessScopeCode =
  | 'ALL'
  | 'SELF'
  | 'ASSIGNED_DRIVERS'
  | 'ASSIGNED_VEHICLES'
  | 'NONE';

export const SUPER_ADMIN_ROLE_CODE = 'SUPER_ADMIN';

export const ACCESS_SCOPE_DEFINITIONS: ReadonlyArray<{
  code: AccessScopeCode;
  name: string;
  description: string;
}> = [
  {
    code: 'ALL',
    name: 'All Records (Unrestricted)',
    description: 'Unrestricted access across all records for the granted permission.',
  },
  {
    code: 'SELF',
    name: 'Self (Own Driver Identity)',
    description: 'Access restricted to records linked to the authenticated user\'s own driverId.',
  },
  {
    code: 'ASSIGNED_DRIVERS',
    name: 'Assigned Drivers',
    description: 'Access restricted to drivers explicitly assigned to the user.',
  },
  {
    code: 'ASSIGNED_VEHICLES',
    name: 'Assigned Vehicles',
    description: 'Access restricted to vehicles explicitly assigned to the user.',
  },
  {
    code: 'NONE',
    name: 'No Access',
    description: 'Explicitly denies resource access (fail-closed).',
  },
];

export interface PermissionDefinition {
  code: string;
  module: string;
  action: string;
  name: string;
  description: string;
  supportedScopes: AccessScopeCode[];
}

export const PERMISSION_CATALOGUE: ReadonlyArray<PermissionDefinition> = [
  // Dashboard
  { code: 'dashboard.view', module: 'dashboard', action: 'view', name: 'View Dashboard', description: 'View operational dashboard and authorized summary metrics', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },

  // Drivers & Statutory
  { code: 'drivers.read', module: 'drivers', action: 'read', name: 'View Drivers', description: 'List and view driver profiles', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS'] },
  { code: 'drivers.create', module: 'drivers', action: 'create', name: 'Create Drivers', description: 'Register new commercial drivers', supportedScopes: ['ALL'] },
  { code: 'drivers.update', module: 'drivers', action: 'update', name: 'Update Drivers', description: 'Edit driver profile details', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS'] },
  { code: 'drivers.status.change', module: 'drivers', action: 'status.change', name: 'Change Driver Status', description: 'Activate, suspend, or terminate drivers', supportedScopes: ['ALL'] },
  { code: 'drivers.statutory.read', module: 'drivers', action: 'statutory.read', name: 'View Statutory Profiles', description: 'View driver PF/ESI/PT statutory profiles', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS'] },
  { code: 'drivers.statutory.update', module: 'drivers', action: 'statutory.update', name: 'Update Statutory Profiles', description: 'Modify driver PF/ESI/PT statutory profiles', supportedScopes: ['ALL'] },

  // Attendance
  { code: 'attendance.read', module: 'attendance', action: 'read', name: 'View Attendance', description: 'View driver daily attendance and monthly summaries', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS'] },
  { code: 'attendance.mark', module: 'attendance', action: 'mark', name: 'Mark Attendance', description: 'Record individual or bulk driver attendance', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS'] },
  { code: 'attendance.update', module: 'attendance', action: 'update', name: 'Update Attendance', description: 'Modify existing attendance records', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS'] },
  { code: 'attendance.approve', module: 'attendance', action: 'approve', name: 'Approve Attendance', description: 'Approve marked attendance records', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS'] },

  // Vehicles
  { code: 'vehicles.read', module: 'vehicles', action: 'read', name: 'View Vehicles', description: 'View authoritative TLCM vehicle master and odometer baselines', supportedScopes: ['ALL', 'ASSIGNED_VEHICLES'] },

  // Trips & Route Segments
  { code: 'trips.read', module: 'trips', action: 'read', name: 'View Trips', description: 'List and view trip sheets and validation status', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },
  { code: 'trips.create', module: 'trips', action: 'create', name: 'Create Trips', description: 'Create new draft trip sheets', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },
  { code: 'trips.update', module: 'trips', action: 'update', name: 'Update Draft Trips', description: 'Edit draft trip sheets', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },
  { code: 'trips.transition', module: 'trips', action: 'transition', name: 'Transition Trip Lifecycle', description: 'Dispatch, complete, or cancel trip sheets', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },
  { code: 'trips.exceptional_correction', module: 'trips', action: 'exceptional_correction', name: 'Exceptional Trip Correction', description: 'Record supervisor exceptional correction notes on closed trips', supportedScopes: ['ALL'] },
  { code: 'trips.segments.manage', module: 'trips', action: 'segments.manage', name: 'Manage Route Segments', description: 'Add, update, reorder, or delete trip route segments', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },

  // Trip Fuel
  { code: 'trip_fuel.read', module: 'trip_fuel', action: 'read', name: 'View Trip Fuel', description: 'View trip fuel consumption and additions', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },
  { code: 'trip_fuel.manage', module: 'trip_fuel', action: 'manage', name: 'Manage Trip Fuel', description: 'Save trip fuel records and record fuel additions', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },

  // Fuel Top-Ups, Benchmarks, Policies & Deductions
  { code: 'fuel_topups.read', module: 'fuel_topups', action: 'read', name: 'View Fuel Top-Ups', description: 'List and view vehicle fuel top-up records', supportedScopes: ['ALL', 'ASSIGNED_VEHICLES'] },
  { code: 'fuel_topups.create', module: 'fuel_topups', action: 'create', name: 'Create Fuel Top-Ups', description: 'Record vehicle fuel top-ups', supportedScopes: ['ALL', 'ASSIGNED_VEHICLES'] },
  { code: 'benchmarks.read', module: 'benchmarks', action: 'read', name: 'View Mileage Benchmarks', description: 'View and resolve mileage benchmarks', supportedScopes: ['ALL'] },
  { code: 'benchmarks.manage', module: 'benchmarks', action: 'manage', name: 'Manage Mileage Benchmarks', description: 'Create mileage benchmarks', supportedScopes: ['ALL'] },
  { code: 'fuel_policies.read', module: 'fuel_policies', action: 'read', name: 'View Fuel Policies', description: 'View fuel valuation policies', supportedScopes: ['ALL'] },
  { code: 'fuel_policies.manage', module: 'fuel_policies', action: 'manage', name: 'Manage Fuel Policies', description: 'Create fuel valuation policies', supportedScopes: ['ALL'] },
  { code: 'fuel_deductions.read', module: 'fuel_deductions', action: 'read', name: 'View Fuel Deductions', description: 'View trip fuel deduction proposals and reviews', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },
  { code: 'fuel_deductions.propose', module: 'fuel_deductions', action: 'propose', name: 'Propose Fuel Deductions', description: 'Propose fuel variance deductions for trips', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },
  { code: 'fuel_deductions.review', module: 'fuel_deductions', action: 'review', name: 'Review Fuel Deductions', description: 'Approve, adjust, or reject trip fuel deductions', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },

  // Expenses
  { code: 'expenses.read', module: 'expenses', action: 'read', name: 'View Trip Expenses', description: 'List and view trip expenses', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },
  { code: 'expenses.submit', module: 'expenses', action: 'submit', name: 'Submit Trip Expenses', description: 'Submit new operational trip expenses', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },
  { code: 'expenses.review', module: 'expenses', action: 'review', name: 'Review Trip Expenses', description: 'Approve, adjust, reject, or return trip expenses', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },

  // Advances & Settlements
  { code: 'advances.read', module: 'advances', action: 'read', name: 'View Driver Advances', description: 'View advances, driver summaries, and ledgers', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS'] },
  { code: 'advances.create', module: 'advances', action: 'create', name: 'Issue Driver Advances', description: 'Issue advances or record ledger transactions', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS'] },
  { code: 'advances.allocate', module: 'advances', action: 'allocate', name: 'Allocate Advances', description: 'Allocate advances to trips', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS'] },
  { code: 'advances.release', module: 'advances', action: 'release', name: 'Release Advance Allocations', description: 'Release existing advance allocations', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS'] },
  { code: 'settlements.read', module: 'settlements', action: 'read', name: 'View Trip Settlements', description: 'View trip settlement calculations and records', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES'] },
  { code: 'settlements.return', module: 'settlements', action: 'return', name: 'Record Cash Returns', description: 'Record driver cash returns against trips', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS'] },
  { code: 'settlements.finalize', module: 'settlements', action: 'finalize', name: 'Finalize Settlements', description: 'Finalize trip settlement records', supportedScopes: ['ALL', 'ASSIGNED_DRIVERS'] },
  { code: 'settlements.reopen', module: 'settlements', action: 'reopen', name: 'Reopen Settlements', description: 'Reopen finalized trip settlements', supportedScopes: ['ALL'] },

  // Salary Structures & Payroll
  { code: 'salary_structures.read', module: 'salary_structures', action: 'read', name: 'View Salary Structures', description: 'List and view salary structures', supportedScopes: ['ALL'] },
  { code: 'salary_structures.manage', module: 'salary_structures', action: 'manage', name: 'Manage Salary Structures', description: 'Create salary structures', supportedScopes: ['ALL'] },
  { code: 'salary_structures.assign', module: 'salary_structures', action: 'assign', name: 'Assign Salary Structures', description: 'Assign salary structures to drivers', supportedScopes: ['ALL'] },
  { code: 'payroll.read', module: 'payroll', action: 'read', name: 'View Payroll', description: 'View payroll runs and records', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS'] },
  { code: 'payroll.generate', module: 'payroll', action: 'generate', name: 'Generate Payroll', description: 'Generate monthly payroll runs', supportedScopes: ['ALL'] },
  { code: 'payroll.record.approve', module: 'payroll', action: 'record.approve', name: 'Approve Payroll Records', description: 'Approve individual driver payroll records', supportedScopes: ['ALL'] },
  { code: 'payroll.finalize', module: 'payroll', action: 'finalize', name: 'Finalize Payroll Runs', description: 'Finalize monthly payroll runs', supportedScopes: ['ALL'] },
  { code: 'payslips.read', module: 'payslips', action: 'read', name: 'View Driver Payslips', description: 'View and print driver payslips', supportedScopes: ['ALL', 'SELF', 'ASSIGNED_DRIVERS'] },

  // Bata, Integrations & Audit Logs
  { code: 'bata.read', module: 'bata', action: 'read', name: 'View Bata Policy', description: 'View Bata policy status', supportedScopes: ['ALL'] },
  { code: 'integrations.read', module: 'integrations', action: 'read', name: 'View Integration Jobs', description: 'View TLCM integration jobs and logs', supportedScopes: ['ALL'] },
  { code: 'integrations.retry', module: 'integrations', action: 'retry', name: 'Retry Integration Jobs', description: 'Retry failed TLCM integration jobs', supportedScopes: ['ALL'] },
  { code: 'audit_logs.read', module: 'audit_logs', action: 'read', name: 'View Audit Logs', description: 'View immutable system audit logs', supportedScopes: ['ALL'] },

  // IAM Administration
  { code: 'iam.users.read', module: 'iam', action: 'users.read', name: 'View Users', description: 'List and view user accounts', supportedScopes: ['ALL'] },
  { code: 'iam.users.create', module: 'iam', action: 'users.create', name: 'Create Users', description: 'Create new user accounts', supportedScopes: ['ALL'] },
  { code: 'iam.users.update', module: 'iam', action: 'users.update', name: 'Update Users', description: 'Edit user profiles and driver links', supportedScopes: ['ALL'] },
  { code: 'iam.users.status', module: 'iam', action: 'users.status', name: 'Change User Status', description: 'Activate, deactivate, or suspend user accounts', supportedScopes: ['ALL'] },
  { code: 'iam.users.assign_roles', module: 'iam', action: 'users.assign_roles', name: 'Assign User Roles', description: 'Assign or revoke roles on user accounts', supportedScopes: ['ALL'] },
  { code: 'iam.users.assign_scopes', module: 'iam', action: 'users.assign_scopes', name: 'Assign User Resource Scopes', description: 'Assign or revoke driver/vehicle resource scopes for users', supportedScopes: ['ALL'] },
  { code: 'iam.roles.read', module: 'iam', action: 'roles.read', name: 'View Roles', description: 'List and view roles and assigned permissions', supportedScopes: ['ALL'] },
  { code: 'iam.roles.create', module: 'iam', action: 'roles.create', name: 'Create Roles', description: 'Create new configurable roles', supportedScopes: ['ALL'] },
  { code: 'iam.roles.update', module: 'iam', action: 'roles.update', name: 'Update Roles', description: 'Rename or update role descriptions', supportedScopes: ['ALL'] },
  { code: 'iam.roles.archive', module: 'iam', action: 'roles.archive', name: 'Archive / Restore Roles', description: 'Archive or restore configurable roles', supportedScopes: ['ALL'] },
  { code: 'iam.roles.assign_permissions', module: 'iam', action: 'roles.assign_permissions', name: 'Assign Role Permissions', description: 'Configure role-to-permission and scope mappings', supportedScopes: ['ALL'] },
  { code: 'iam.permissions.read', module: 'iam', action: 'permissions.read', name: 'View Permission Catalogue', description: 'View registered application permissions and access scopes', supportedScopes: ['ALL'] },
  { code: 'iam.security_settings.read', module: 'iam', action: 'security_settings.read', name: 'View Security Settings', description: 'View global security policies and email readiness', supportedScopes: ['ALL'] },
  { code: 'iam.security_settings.update', module: 'iam', action: 'security_settings.update', name: 'Update Security Settings', description: 'Modify global security policies and verify SMTP', supportedScopes: ['ALL'] },
  { code: 'iam.sessions.read', module: 'iam', action: 'sessions.read', name: 'View All Sessions', description: 'Monitor active, expired, and revoked sessions across users', supportedScopes: ['ALL'] },
  { code: 'iam.sessions.revoke', module: 'iam', action: 'sessions.revoke', name: 'Revoke User Sessions', description: 'Administratively revoke active sessions', supportedScopes: ['ALL'] },
];
