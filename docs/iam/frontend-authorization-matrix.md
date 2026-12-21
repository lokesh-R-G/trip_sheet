# Frontend Authorization Matrix (Phase 6)

**Source of Truth:** `src/features/auth/routePermissions.ts`  
**Context Provider:** `src/features/auth/AuthProvider.tsx` (`GET /api/v1/auth/permissions`)  
**Denied Fallback:** `src/features/auth/AccessDeniedView.tsx`

## 1. Navigation & Route Guards (`Sidebar.tsx` & `App.tsx`)

| Page ID | Sidebar Label | Required Permissions (Any Of) |
|---|---|---|
| `dashboard` | Dashboard | `dashboard.view`, `trips.read`, `drivers.read`, `vehicles.read` |
| `drivers` | Drivers | `drivers.read` |
| `driver-attendance` | Driver Attendance | `attendance.read` |
| `salary-structures` | Salary Structures | `salary_structures.read` |
| `advances` | Advances & Ledger | `advances.read` |
| `vehicles` | Vehicles | `vehicles.read` |
| `fuel-topups` | Fuel Top-Ups | `fuel_topups.read` |
| `trips` | Trip Sheets | `trips.read` |
| `expenses` | Trip Expenses | `expenses.read` |
| `settlements` | Settlements | `settlements.read` |
| `fuel-deductions` | Fuel Deductions | `fuel_deductions.read` |
| `benchmarks` | Mileage Benchmarks | `benchmarks.read` |
| `payroll-dashboard` | Payroll Dashboard | `payroll.read` |
| `monthly-payroll` | Monthly Payroll | `payroll.read` |
| `payslips` | Payslips | `payslips.read`, `payroll.read` |
| `tlcm-integration` | TLCM Integration | `integrations.read` |
| `integration-logs` | Integration Logs | `integrations.read` |
| `users-permissions` | Users & Permissions | `iam.users.read` |
| `roles-management` | Roles & Matrix | `iam.roles.read` |
| `security-settings` | Security Settings | `iam.security_settings.read` |
| `active-sessions` | Active Sessions | `iam.sessions.read` |
| `audit-logs` | Audit Logs | `audit_logs.read` |
| `settings` | System Settings | `bata.read`, `fuel_policies.read`, `iam.security_settings.read` |

## 2. Action-Level UI Guards & 403 Handling

- `UsersPermissionsView.tsx`: guards `Create User` (`iam.users.create`), `Roles` (`iam.users.assign_roles`), `Scopes` (`iam.users.assign_scopes`), `Edit` (`iam.users.update`), and `Status` (`iam.users.status`).
- `RolesManagementView.tsx`: guards `Create Role` (`iam.roles.create`), `Edit` (`iam.roles.update`), and `Archive/Restore` (`iam.roles.archive`).
- `DriverListView.tsx` & `TripListView.tsx`: guard `Add New Driver` (`drivers.create`) and `Create Trip Sheet` (`trips.create`).
- `src/services/api.ts`: `403 FORBIDDEN` throws `ApiError` surfaced inline in the UI without clearing the session or logging the user out (only `401` triggers `onUnauthorizedHandler`).
