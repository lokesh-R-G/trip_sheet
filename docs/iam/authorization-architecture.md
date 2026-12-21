# Authorization Architecture (Phases 5 & 6)

## 1. Database-Driven RBAC Model

```
users (auth_version)
  ├──< user_roles (is_active, assigned_by, revoked_by, reason) >── roles (code, status, is_system, version)
  │                                                                   └──< role_permissions >── permissions (code, module, action, supported_scopes)
  │                                                                             └──< role_permission_scopes >── access_scopes (code)
  └──< user_scope_assignments (is_active, resource_type, resource_id, reason) >── access_scopes (code)
```

- **Partial Unique Indexes:** `user_roles_active_unique_idx` and `user_scope_assignments_active_unique_idx` enforce uniqueness only where `is_active = true`, preserving full historical auditability of revocations.
- **No Hardcoded Operational Role Checks:** Backend and frontend never check role display names or codes (except system-level `SUPER_ADMIN` immutability / last-admin protection). All authorization decisions evaluate permission codes and per-permission scopes.

## 2. Request Pipeline (Backend)

1. `requireAuth()` — validates `ts_session` cookie hash against `user_sessions`, checks idle/absolute expiration and user eligibility (`active`, `isActivated`).
2. `requirePasswordChanged` — blocks operational/IAM routes while `mustChangePassword = true`.
3. `requireCsrf` — validates `x-csrf-token` against `ts_csrf` cookie on state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`).
4. `requirePermission(code)` / `requireAnyPermission(codes)` — resolves effective authorization context (30-second bounded cache keyed by `userId:authVersion`), attaches `req.authz`, and returns `403 FORBIDDEN` on default-deny.
5. **Controller / Repository Scope Enforcement** — applies `buildDriverWhere` / `buildTripWhere` on list queries and `canAccessDriverRecord` / `canAccessVehicleRecord` / `canAccessTripRecord` on single-record reads and mutations.

## 3. Immediate Revocation

Any change to:
- User role assignments (`PUT /api/v1/users/:id/roles`)
- User resource scope assignments (`PUT /api/v1/users/:id/resource-scopes`)
- Role permission grants (`PUT /api/v1/roles/:id/permissions`)
- Role archival or restoration (`POST /api/v1/roles/:id/archive|restore`)
- User status (`PATCH /api/v1/users/:id/status`)

atomically increments `users.auth_version` for affected users and invalidates the local authorization cache, ensuring subsequent API requests reflect the new permissions immediately.

## 4. Privilege Escalation & Last-Admin Protection

- Non-`SUPER_ADMIN` actors cannot assign or revoke `SUPER_ADMIN`, nor can they assign a role or grant a permission/scope that they do not themselves hold.
- `SUPER_ADMIN` role permissions cannot be modified and the role cannot be archived.
- Removing `SUPER_ADMIN` from the last active Super Administrator, or suspending/deactivating the last active Super Administrator, is blocked inside a `SELECT ... FOR UPDATE` serialized transaction.
