-- Reconcile fuel_top_ups.recorded_by nullability with schema.prisma and operational DB.
-- Safe on both fresh DBs (where 20261023062358 created it NOT NULL) and existing DBs (already nullable).
ALTER TABLE "fuel_top_ups" ALTER COLUMN "recorded_by" DROP NOT NULL;
