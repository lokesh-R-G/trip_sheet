# Phase 5 & Phase 6 Deployment Runbook

## Pre-Deployment Checklist

1. **Database Backup:** Take a full `pg_dump` backup of `trip_new` before applying migrations.
2. **Verify Target Database:** Confirm `DATABASE_URL` points to `trip_new` (never `new_db` / TLCM).
3. **Apply Phase 5 Additive Migration:**
   ```bash
   npx prisma migrate deploy
   npx prisma generate
   ```
   Verify `11` migrations are applied (`_prisma_migrations`).
4. **Run Idempotent RBAC Seed:**
   ```bash
   npx tsx scripts/seed-rbac.ts
   ```
   Confirms 5 `access_scopes`, 68 `permissions`, and `SUPER_ADMIN` role assigned to bootstrap user `0001`.
5. **Build & Start Application:**
   ```bash
   npm run build
   npm run server
   ```
6. **Post-Deployment Smoke Verification:**
   - Unauthenticated `GET /api/v1/health` returns `200`.
   - Unauthenticated `GET /api/v1/trips` returns `401`.
   - Login as `0001` (or an active `SUPER_ADMIN` user), verify `GET /api/v1/auth/permissions` returns `SUPER_ADMIN` and all 68 permissions.
   - Create a custom operational role in **Roles & Matrix**, assign to a test user, and confirm Sidebar and API access reflect only granted permissions and scopes.
