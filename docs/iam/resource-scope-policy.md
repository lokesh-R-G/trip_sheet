# Resource Scope Policy (Phase 5 & Phase 6)

**Implementation:** `backend/src/modules/authorization/authorization.service.ts`

## 1. Per-Permission Scope Isolation

Scopes are bound directly to each `(role_permission)` grant via `role_permission_scopes`, **never** flattened globally across a user's permissions.
For example, if a user has:
- `trips.read` with scope `ALL`
- `trips.update` with scope `ASSIGNED_VEHICLES`

Then `GET /api/v1/trips` returns all trips, whereas `PATCH /api/v1/trips/:id` only succeeds for trips whose `vehicleId` is in `user_scope_assignments` for that user (returning `403 FORBIDDEN` for all other trips).

## 2. Multi-Role Resolution

When a user holds multiple active roles:
- For each permission code, effective scopes are the **union** of scopes granted by all active, non-archived roles holding that permission.
- `NONE` grants zero records; if another active role grants `ALL` or `ASSIGNED_DRIVERS` for the same permission, that broader scope applies.
- If a user holds no active role granting a permission, default-deny (`403 FORBIDDEN`) applies.

## 3. Scope Evaluators

| Scope | Identity / Assignment Source | Query Filter / Record Check | Fail-Closed Behavior |
|---|---|---|---|
| `ALL` | Role permission grant | Unrestricted (`{}` / `true`) | N/A |
| `SELF` | Verified `users.driver_id` | Matches `driverId === ctx.driverId` | If `driverId` is null, resolves to `[]` (0 records) |
| `ASSIGNED_DRIVERS` | Active rows in `user_scope_assignments` (`resource_type = 'driver'`) | Matches `driverId IN assignedDriverIds` | Empty assignment set returns `[]` |
| `ASSIGNED_VEHICLES` | Active rows in `user_scope_assignments` (`resource_type = 'vehicle'`) | Matches `vehicleId IN assignedVehicleIds` | Empty assignment set returns `[]` |
| `NONE` | Explicit deny | Returns `[]` / `false` | Always denies |

## 4. Deferred Scopes

- `CREATED_BY_SELF` is intentionally **not** implemented in Phases 5–6 because legacy operational tables lack verified `created_by_user_id` UUIDs until Phase 7.
