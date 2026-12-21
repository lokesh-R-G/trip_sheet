# Permission Catalogue (Phase 5 & Phase 6)

**Source of Truth:** `backend/src/modules/authorization/permission-catalogue.ts`  
**Seed Script:** `scripts/seed-rbac.ts` (`seedRbacFoundation`)  
**Total Registered Permissions:** 68  
**Total Registered Access Scopes:** 5 (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)

> Note: Permissions are stable capability identifiers enforced in backend routes and frontend UI guards. Administrators assign permissions (and per-permission scopes) to database-stored roles without code changes.

---

## Registered Access Scopes

| Code | Name | Description |
|---|---|---|
| `ALL` | All Records | Unrestricted access to all records for the granted permission. |
| `SELF` | Own Record | Access restricted to records associated with the authenticated user's linked `driverId`. |
| `ASSIGNED_DRIVERS` | Assigned Drivers | Access restricted to drivers explicitly assigned to the user via `user_scope_assignments`, and records belonging to those drivers. |
| `ASSIGNED_VEHICLES` | Assigned Vehicles | Access restricted to vehicles explicitly assigned to the user via `user_scope_assignments`, and trips/fuel records for those vehicles. |
| `NONE` | No Access | Explicit deny / zero-record scope. |

---

## Permission Catalogue by Module

### Dashboard & Fleet Reference
- `dashboard.view` — View Operational Dashboard (`ALL`)
- `vehicles.read` — View Vehicles & Authoritative Odometers (`ALL`, `ASSIGNED_VEHICLES`, `NONE`)

### Drivers, Statutory & Attendance
- `drivers.read` — View Drivers (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `NONE`)
- `drivers.create` — Create Driver (`ALL`, `NONE`)
- `drivers.update` — Update Driver (`ALL`, `ASSIGNED_DRIVERS`, `NONE`)
- `drivers.status.change` — Change Driver Status (`ALL`, `ASSIGNED_DRIVERS`, `NONE`)
- `drivers.statutory.read` — View Driver Statutory Profile (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `NONE`)
- `drivers.statutory.update` — Update Driver Statutory Profile (`ALL`, `ASSIGNED_DRIVERS`, `NONE`)
- `attendance.read` — View Attendance (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `NONE`)
- `attendance.mark` — Mark Attendance (`ALL`, `ASSIGNED_DRIVERS`, `NONE`)
- `attendance.update` — Update Attendance (`ALL`, `ASSIGNED_DRIVERS`, `NONE`)
- `attendance.approve` — Approve Attendance (`ALL`, `ASSIGNED_DRIVERS`, `NONE`)

### Trips, Route Segments & Trip Fuel
- `trips.read` — View Trips (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `trips.create` — Create Trip (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `trips.update` — Update Trip (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `trips.transition` — Transition Trip Status (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `trips.exceptional_correction` — Exceptional Trip Correction (`ALL`, `NONE`) [Sensitive]
- `trips.segments.manage` — Manage Trip Route Segments (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `trip_fuel.read` — View Trip Fuel Records (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `trip_fuel.manage` — Manage Trip Fuel Records (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)

### Fuel Top-Ups, Benchmarks, Policies & Deductions
- `fuel_topups.read` — View Fuel Top-Ups (`ALL`, `ASSIGNED_VEHICLES`, `NONE`)
- `fuel_topups.create` — Record Fuel Top-Up (`ALL`, `ASSIGNED_VEHICLES`, `NONE`)
- `benchmarks.read` — View Mileage Benchmarks (`ALL`, `NONE`)
- `benchmarks.manage` — Manage Mileage Benchmarks (`ALL`, `NONE`)
- `fuel_policies.read` — View Fuel Valuation Policies (`ALL`, `NONE`)
- `fuel_policies.manage` — Manage Fuel Valuation Policies (`ALL`, `NONE`)
- `fuel_deductions.read` — View Fuel Deductions (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `fuel_deductions.propose` — Propose Fuel Deduction (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `fuel_deductions.review` — Review Fuel Deduction (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`) [Sensitive]

### Expenses, Advances & Settlements
- `expenses.read` — View Trip Expenses (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `expenses.submit` — Submit Trip Expense (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `expenses.review` — Review Trip Expense (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`) [Sensitive]
- `advances.read` — View Driver Advances & Ledger (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `NONE`)
- `advances.create` — Issue Driver Advance (`ALL`, `ASSIGNED_DRIVERS`, `NONE`) [Sensitive]
- `advances.allocate` — Allocate Advance to Trip (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`) [Sensitive]
- `advances.release` — Release Advance Allocation (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`) [Sensitive]
- `settlements.read` — View Trip Settlements (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`)
- `settlements.return` — Record Trip Cash Return (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`) [Sensitive]
- `settlements.finalize` — Finalize Trip Settlement (`ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES`, `NONE`) [Sensitive]
- `settlements.reopen` — Reopen Trip Settlement (`ALL`, `NONE`) [Sensitive]

### Payroll, Salary Structures & Bata
- `salary_structures.read` — View Salary Structures (`ALL`, `NONE`)
- `salary_structures.manage` — Manage Salary Structures (`ALL`, `NONE`) [Sensitive]
- `salary_structures.assign` — Assign Salary Structure to Driver (`ALL`, `NONE`) [Sensitive]
- `payroll.read` — View Payroll Runs & Records (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `NONE`) [Sensitive]
- `payroll.generate` — Generate Monthly Payroll (`ALL`, `NONE`) [Sensitive]
- `payroll.record.approve` — Approve Payroll Record (`ALL`, `ASSIGNED_DRIVERS`, `NONE`) [Sensitive]
- `payroll.finalize` — Finalize Payroll Run (`ALL`, `NONE`) [Sensitive]
- `payslips.read` — View Payslips (`ALL`, `SELF`, `ASSIGNED_DRIVERS`, `NONE`) [Sensitive]
- `bata.read` — View Bata Policy Status (`ALL`, `NONE`)

### Integrations & Audit
- `integrations.read` — View TLCM Integration Jobs (`ALL`, `NONE`)
- `integrations.retry` — Retry TLCM Integration Job (`ALL`, `NONE`)
- `audit_logs.read` — View System Audit Logs (`ALL`, `NONE`) [Sensitive]

### IAM Administration
- `iam.users.read`, `iam.users.create`, `iam.users.update`, `iam.users.status`, `iam.users.assign_roles`, `iam.users.assign_scopes`
- `iam.roles.read`, `iam.roles.create`, `iam.roles.update`, `iam.roles.archive`, `iam.roles.assign_permissions`
- `iam.permissions.read`
- `iam.security_settings.read`, `iam.security_settings.update`
- `iam.sessions.read`, `iam.sessions.revoke`
