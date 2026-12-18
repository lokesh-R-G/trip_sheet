-- AlterTable
ALTER TABLE "user_otp_challenges" ADD COLUMN     "max_attempts" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "otp_length" INTEGER NOT NULL DEFAULT 6;

-- CreateTable
CREATE TABLE "security_settings" (
    "id" UUID NOT NULL,
    "singleton_key" VARCHAR(20) NOT NULL DEFAULT 'GLOBAL',
    "version" INTEGER NOT NULL DEFAULT 1,
    "idle_timeout_minutes" INTEGER NOT NULL DEFAULT 30,
    "absolute_lifetime_hours" INTEGER NOT NULL DEFAULT 12,
    "activity_throttle_seconds" INTEGER NOT NULL DEFAULT 60,
    "session_warning_minutes" INTEGER NOT NULL DEFAULT 2,
    "max_concurrent_sessions" INTEGER NOT NULL DEFAULT 3,
    "concurrent_session_policy" VARCHAR(30) NOT NULL DEFAULT 'deny_new',
    "max_failed_login_attempts" INTEGER NOT NULL DEFAULT 5,
    "lockout_duration_minutes" INTEGER NOT NULL DEFAULT 15,
    "rate_limit_max_per_ip" INTEGER NOT NULL DEFAULT 30,
    "rate_limit_max_per_user" INTEGER NOT NULL DEFAULT 10,
    "rate_limit_window_minutes" INTEGER NOT NULL DEFAULT 15,
    "min_password_length" INTEGER NOT NULL DEFAULT 12,
    "max_bcrypt_bytes" INTEGER NOT NULL DEFAULT 72,
    "reject_common_passwords" BOOLEAN NOT NULL DEFAULT true,
    "prohibit_password_reuse" BOOLEAN NOT NULL DEFAULT true,
    "otp_length" INTEGER NOT NULL DEFAULT 6,
    "otp_validity_minutes" INTEGER NOT NULL DEFAULT 10,
    "max_otp_attempts" INTEGER NOT NULL DEFAULT 5,
    "otp_resend_cooldown_seconds" INTEGER NOT NULL DEFAULT 60,
    "max_otp_per_account_per_hour" INTEGER NOT NULL DEFAULT 5,
    "max_otp_per_ip_per_hour" INTEGER NOT NULL DEFAULT 20,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "security_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "security_settings_singleton_key_key" ON "security_settings"("singleton_key");

-- AddForeignKey
ALTER TABLE "security_settings" ADD CONSTRAINT "security_settings_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
