-- AlterTable
ALTER TABLE "driver_attendances" ADD COLUMN     "leave_classification" VARCHAR(30);

-- AlterTable
ALTER TABLE "payroll_records" ADD COLUMN     "edli" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "employee_esi" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "employee_pf" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "employer_esi" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "employer_pension" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "employer_pf" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "esi_gross" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "lop_days" DECIMAL(5,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "payable_days" DECIMAL(5,2) NOT NULL DEFAULT 30.00,
ADD COLUMN     "pf_admin_charges" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "pf_gross" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "professional_tax" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "salary_divisor" DECIMAL(5,2) NOT NULL DEFAULT 30.00;

-- AlterTable
ALTER TABLE "payroll_runs" ADD COLUMN     "calculation_method" VARCHAR(50) NOT NULL DEFAULT 'Fixed 30 Days',
ADD COLUMN     "round_off_method" VARCHAR(50) NOT NULL DEFAULT 'Nearest Rupee';

-- AlterTable
ALTER TABLE "salary_components" ADD COLUMN     "attendance_dependent" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "esi_applicable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "include_in_gross" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "pf_applicable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pt_applicable" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "driver_statutory_profiles" (
    "id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "pf_enabled" BOOLEAN NOT NULL DEFAULT true,
    "use_pf_ceiling" BOOLEAN NOT NULL DEFAULT true,
    "pf_ceiling_amount" DECIMAL(12,2),
    "is_fresher" BOOLEAN NOT NULL DEFAULT true,
    "is_existing_pension_member" BOOLEAN NOT NULL DEFAULT false,
    "wants_pf" BOOLEAN NOT NULL DEFAULT true,
    "wants_pension" BOOLEAN NOT NULL DEFAULT true,
    "esi_enabled" BOOLEAN NOT NULL DEFAULT true,
    "pt_enabled" BOOLEAN NOT NULL DEFAULT false,
    "pt_state" VARCHAR(50),
    "uan_number" VARCHAR(50),
    "esi_number" VARCHAR(50),
    "effective_from" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_to" DATE,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "driver_statutory_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "driver_statutory_profiles_driver_id_key" ON "driver_statutory_profiles"("driver_id");

-- CreateIndex
CREATE INDEX "driver_statutory_profiles_driver_id_idx" ON "driver_statutory_profiles"("driver_id");

-- CreateIndex
CREATE INDEX "driver_statutory_profiles_effective_from_idx" ON "driver_statutory_profiles"("effective_from");

-- AddForeignKey
ALTER TABLE "driver_statutory_profiles" ADD CONSTRAINT "driver_statutory_profiles_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill explicit classification for existing 4 salary components
UPDATE "salary_components"
SET 
  "attendance_dependent" = true,
  "include_in_gross" = true,
  "pf_applicable" = true,
  "esi_applicable" = true,
  "pt_applicable" = true
WHERE "id" = 'f475e1ff-02fc-4203-9f86-054aa91dee8f'; -- Basic Pay

UPDATE "salary_components"
SET 
  "attendance_dependent" = true,
  "include_in_gross" = true,
  "pf_applicable" = false,
  "esi_applicable" = true,
  "pt_applicable" = true
WHERE "id" = 'ae1bcc1b-7e83-4850-85ad-53dd58a6839e'; -- HRA

UPDATE "salary_components"
SET 
  "attendance_dependent" = false,
  "include_in_gross" = true,
  "pf_applicable" = false,
  "esi_applicable" = true,
  "pt_applicable" = true
WHERE "id" = '0143b273-f456-480d-b959-0945c625ec51'; -- Conveyance & Medical Allowance (Fixed)

UPDATE "salary_components"
SET 
  "attendance_dependent" = false,
  "include_in_gross" = false,
  "pf_applicable" = false,
  "esi_applicable" = false,
  "pt_applicable" = false
WHERE "id" = '0006c38b-95b1-461b-a11d-b5cf09356a1b'; -- Statutory Provident Fund / Insurance (legacy deduction)

