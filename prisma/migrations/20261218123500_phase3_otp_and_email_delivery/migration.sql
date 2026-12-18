-- CreateTable
CREATE TABLE "user_otp_challenges" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" VARCHAR(30) NOT NULL,
    "otp_hash" VARCHAR(128) NOT NULL,
    "email_snapshot" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "verified_at" TIMESTAMPTZ(6),
    "consumed_at" TIMESTAMPTZ(6),
    "invalidated_at" TIMESTAMPTZ(6),
    "invalidation_reason" VARCHAR(100),
    "request_ip" VARCHAR(45),

    CONSTRAINT "user_otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_delivery_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "challenge_id" UUID,
    "recipient_email" VARCHAR(255) NOT NULL,
    "template_type" VARCHAR(50) NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'pending',
    "provider_message_id" VARCHAR(255),
    "attempt_count" INTEGER NOT NULL DEFAULT 1,
    "failure_code" VARCHAR(100),
    "attempted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "failed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "email_delivery_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_otp_challenges_user_id_purpose_created_at_idx" ON "user_otp_challenges"("user_id", "purpose", "created_at");

-- CreateIndex
CREATE INDEX "user_otp_challenges_expires_at_idx" ON "user_otp_challenges"("expires_at");

-- CreateIndex
CREATE INDEX "user_otp_challenges_consumed_at_idx" ON "user_otp_challenges"("consumed_at");

-- CreateIndex
CREATE INDEX "user_otp_challenges_invalidated_at_idx" ON "user_otp_challenges"("invalidated_at");

-- CreateIndex
CREATE INDEX "email_delivery_logs_user_id_created_at_idx" ON "email_delivery_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "email_delivery_logs_challenge_id_idx" ON "email_delivery_logs"("challenge_id");

-- CreateIndex
CREATE INDEX "email_delivery_logs_status_idx" ON "email_delivery_logs"("status");

-- AddForeignKey
ALTER TABLE "user_otp_challenges" ADD CONSTRAINT "user_otp_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_delivery_logs" ADD CONSTRAINT "email_delivery_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_delivery_logs" ADD CONSTRAINT "email_delivery_logs_challenge_id_fkey" FOREIGN KEY ("challenge_id") REFERENCES "user_otp_challenges"("id") ON DELETE SET NULL ON UPDATE CASCADE;
