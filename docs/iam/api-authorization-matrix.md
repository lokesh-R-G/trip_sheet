# API Authorization Matrix (Phase 6)

All endpoints except `/api/v1/health` and public `/api/v1/auth/*` routes (`login`, `logout`, `activation/*`, `forgot-password/*`) require:
- Valid `ts_session` cookie (`requireAuth()`)
- Completed initial password change (`requirePasswordChanged`)
- Valid `x-csrf-token` matching `ts_csrf` cookie on state-changing requests (`requireCsrf`)
- Explicit capability permission (`requirePermission` / `requireAnyPermission`)
- Record-level scope evaluation where applicable

| Module | Endpoint | Permission Required | Record-Level Scope |
|---|---|---|---|
| **Health** | `GET /api/v1/health` | Public | None |
| **Auth** | `POST /api/v1/auth/login`, `logout`, `activation/*`, `forgot-password/*` | Public | Account-bound |
| **Auth** | `GET /api/v1/auth/me`, `GET /api/v1/auth/permissions`, `POST /api/v1/auth/change-password`, `GET/DELETE /api/v1/auth/sessions*` | Authenticated Session | `SELF` (`userId`) |
| **Bata** | `GET /api/v1/bata/status` | `bata.read` | Global policy |
| **Drivers** | `GET /api/v1/drivers`, `GET /api/v1/drivers/:id` | `drivers.read` | `ALL`, `SELF`, `ASSIGNED_DRIVERS` |
| **Drivers** | `POST /api/v1/drivers` | `drivers.create` | Global |
| **Drivers** | `PATCH /api/v1/drivers/:id` | `drivers.update` | `ALL`, `ASSIGNED_DRIVERS` |
| **Drivers** | `PATCH /api/v1/drivers/:id/status` | `drivers.status.change` | `ALL`, `ASSIGNED_DRIVERS` |
| **Statutory** | `GET /api/v1/drivers/:driverId/statutory-profile` | `drivers.statutory.read` | `ALL`, `SELF`, `ASSIGNED_DRIVERS` |
| **Statutory** | `PUT /api/v1/drivers/:driverId/statutory-profile` | `drivers.statutory.update` | `ALL`, `ASSIGNED_DRIVERS` |
| **Attendance** | `GET /api/v1/attendances*` | `attendance.read` | `ALL`, `SELF`, `ASSIGNED_DRIVERS` |
| **Attendance** | `POST /api/v1/attendances`, `POST /api/v1/attendances/bulk` | `attendance.mark` | `ALL`, `ASSIGNED_DRIVERS` |
| **Attendance** | `PATCH /api/v1/attendances/:id` | `attendance.update` OR `attendance.approve` | `ALL`, `ASSIGNED_DRIVERS` |
| **Vehicles** | `GET /api/v1/vehicles`, `GET /api/v1/vehicles/:id*` | `vehicles.read` | `ALL`, `ASSIGNED_VEHICLES` |
| **Vehicles** | `GET /api/v1/vehicles/diagnostics/identity` | `integrations.read` | Global |
| **Trips** | `GET /api/v1/trips`, `GET /api/v1/trips/:id`, `GET /api/v1/trips/:id/validate` | `trips.read` | `ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Trips** | `POST /api/v1/trips` | `trips.create` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Trips** | `PATCH /api/v1/trips/:id` | `trips.update` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Trips** | `POST /api/v1/trips/:id/transition` | `trips.transition` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Trips** | `POST /api/v1/trips/:id/exceptional-correction` | `trips.exceptional_correction` | `ALL` |
| **Segments** | `GET/POST/PUT/PATCH/DELETE /api/v1/trips/:tripId/segments*` | `trips.segments.manage` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Trip Fuel** | `GET /api/v1/trips/:tripId/fuel` | `trip_fuel.read` | `ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Trip Fuel** | `POST/PUT /api/v1/trips/:tripId/fuel*` | `trip_fuel.manage` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Fuel Top-Ups** | `GET /api/v1/fuel-topups*` | `fuel_topups.read` | `ALL`, `ASSIGNED_VEHICLES` |
| **Fuel Top-Ups** | `POST /api/v1/fuel-topups` | `fuel_topups.create` | `ALL`, `ASSIGNED_VEHICLES` |
| **Benchmarks** | `GET /api/v1/benchmarks*` | `benchmarks.read` | Global |
| **Benchmarks** | `POST /api/v1/benchmarks` | `benchmarks.manage` | Global |
| **Fuel Policies** | `GET /api/v1/fuel-policies` / `POST /api/v1/fuel-policies` | `fuel_policies.read` / `fuel_policies.manage` | Global |
| **Fuel Deductions** | `GET /api/v1/fuel-deductions*` | `fuel_deductions.read` | `ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Fuel Deductions** | `POST /api/v1/fuel-deductions/propose` | `fuel_deductions.propose` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Fuel Deductions** | `POST /api/v1/fuel-deductions/:id/review` | `fuel_deductions.review` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Expenses** | `GET /api/v1/expenses*` | `expenses.read` | `ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Expenses** | `POST /api/v1/expenses` | `expenses.submit` | `ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Expenses** | `POST /api/v1/expenses/:id/review` | `expenses.review` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Advances** | `GET /api/v1/advances*` | `advances.read` | `ALL`, `SELF`, `ASSIGNED_DRIVERS` |
| **Advances** | `POST /api/v1/advances` | `advances.create` | `ALL`, `ASSIGNED_DRIVERS` |
| **Advances** | `POST /api/v1/advances/trips/:tripId/allocate` | `advances.allocate` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Advances** | `POST /api/v1/advances/allocations/:id/release` | `advances.release` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Settlements** | `GET /api/v1/settlements/trip/:tripId` | `settlements.read` | `ALL`, `SELF`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Settlements** | `POST /api/v1/settlements/trip/:tripId/return` | `settlements.return` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Settlements** | `POST /api/v1/settlements/trip/:tripId/finalize` | `settlements.finalize` | `ALL`, `ASSIGNED_DRIVERS`, `ASSIGNED_VEHICLES` |
| **Settlements** | `POST /api/v1/settlements/trip/:tripId/reopen` | `settlements.reopen` | `ALL` |
| **Salary Structures** | `GET /api/v1/salary-structures*` | `salary_structures.read` | Global |
| **Salary Structures** | `POST /api/v1/salary-structures` / `assign` | `salary_structures.manage` / `salary_structures.assign` | Global |
| **Payroll** | `GET /api/v1/payroll*` | `payroll.read` | `ALL`, `SELF`, `ASSIGNED_DRIVERS` |
| **Payroll** | `POST /api/v1/payroll/generate` | `payroll.generate` | Global |
| **Payroll** | `POST /api/v1/payroll/records/:id/approve` | `payroll.record.approve` | `ALL`, `ASSIGNED_DRIVERS` |
| **Payroll** | `POST /api/v1/payroll/:id/finalize` | `payroll.finalize` | Global |
| **Integrations** | `GET /api/v1/integration-jobs` / `POST /:id/retry` | `integrations.read` / `integrations.retry` | Global |
| **Audit Logs** | `GET /api/v1/audit-logs*` | `audit_logs.read` | Global |
| **IAM** | `/api/v1/users*`, `/api/v1/roles*`, `/api/v1/permissions`, `/api/v1/access-scopes`, `/api/v1/security-settings*`, `/api/v1/admin/sessions*` | `iam.*` | Global |
