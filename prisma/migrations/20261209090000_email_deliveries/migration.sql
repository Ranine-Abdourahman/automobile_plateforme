-- Notifications and e-mails (lot 21, answers of 9 December 2026). Every
-- e-mail the platform sends has one line here: to whom, why, the event that
-- sends it, and what became of it. Never its subject or its text: a one-time
-- code, an invitation or a reset link never reaches the database through it.

-- CreateEnum
CREATE TYPE "mail_category" AS ENUM ('SECURITY', 'OPERATIONAL');

-- CreateEnum
CREATE TYPE "email_delivery_status" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "email_deliveries" (
    "id" UUID NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "event_id" UUID,
    "category" "mail_category" NOT NULL,
    "template" TEXT NOT NULL,
    "recipient_id" UUID,
    "recipient_email" TEXT NOT NULL,
    "status" "email_delivery_status" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "provider_message_id" TEXT,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_attempt_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),

    CONSTRAINT "email_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_deliveries_dedupe_key_key" ON "email_deliveries"("dedupe_key");

-- CreateIndex
CREATE INDEX "email_deliveries_status_created_at_idx" ON "email_deliveries"("status", "created_at");

-- CreateIndex
CREATE INDEX "email_deliveries_created_at_idx" ON "email_deliveries"("created_at");

-- CreateIndex
CREATE INDEX "email_deliveries_event_id_idx" ON "email_deliveries"("event_id");

-- AddForeignKey
ALTER TABLE "email_deliveries" ADD CONSTRAINT "email_deliveries_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "outbox_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_deliveries" ADD CONSTRAINT "email_deliveries_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "email_deliveries"
  ADD CONSTRAINT "email_deliveries_template_check" CHECK (btrim("template") <> '' AND length("template") <= 120),
  ADD CONSTRAINT "email_deliveries_recipient_email_check" CHECK (btrim("recipient_email") <> '' AND length("recipient_email") <= 320),
  ADD CONSTRAINT "email_deliveries_attempts_check" CHECK ("attempts" >= 0),
  -- A line leaves PENDING only through an attempt.
  ADD CONSTRAINT "email_deliveries_attempted_check" CHECK ("status" = 'PENDING' OR ("attempts" >= 1 AND "last_attempt_at" IS NOT NULL)),
  -- An e-mail has a sending date exactly when the provider accepted it.
  ADD CONSTRAINT "email_deliveries_sent_check" CHECK (("status" = 'SENT') = ("sent_at" IS NOT NULL)),
  ADD CONSTRAINT "email_deliveries_error_check" CHECK ("last_error" IS NULL OR length("last_error") <= 500);

-- A sent e-mail stays sent: a retry of its event finds it and sends nothing.
CREATE TRIGGER "email_deliveries_final_status" BEFORE UPDATE ON "email_deliveries"
  FOR EACH ROW EXECUTE FUNCTION reject_leaving_status('SENT');

-- Who it went to and why never change; nor what the provider answered once it accepted it.
CREATE TRIGGER "email_deliveries_write_once" BEFORE UPDATE ON "email_deliveries"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite(
    'frozen:dedupe_key', 'frozen:event_id', 'frozen:category', 'frozen:template',
    'frozen:recipient_id', 'frozen:recipient_email', 'frozen:created_at', 'sent_at', 'provider_message_id'
  );

-- The log is kept: no line is deleted.
CREATE TRIGGER "email_deliveries_no_delete" BEFORE DELETE ON "email_deliveries"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();
