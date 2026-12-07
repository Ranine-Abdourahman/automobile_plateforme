-- Documents (lot 20, answers of 7 December 2026): each document keeps the
-- language it was written in, its version and the content it was rendered
-- from, so that a reprint is the stored file and a regeneration renders the
-- same content again, never today's data. Invoices and credit notes wait for
-- decision BD-10 (issuer and mentions): no code issues them.

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'fr',
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "content" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "documents"
  ADD CONSTRAINT "documents_locale_check" CHECK ("locale" IN ('fr', 'en')),
  ADD CONSTRAINT "documents_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "documents_content_check" CHECK (jsonb_typeof("content") = 'object');

-- One document of a kind per operation and recipient, per version: issuing
-- it again after a retry finds the first one.
CREATE UNIQUE INDEX "documents_one_per_source" ON "documents" (
  "type",
  COALESCE("customer_id", "seller_company_id"),
  COALESCE("quote_version_id", "payment_id", "refund_id", "payout_id", "order_id"),
  "version"
);
