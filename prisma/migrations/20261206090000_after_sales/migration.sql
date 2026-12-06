-- Claims, cancellations and refunds (lot 19, decision BD-06 of 6 December 2026).
-- A claim keeps its messages by channel (customer, seller, internal note); a
-- refund goes through request, review, approval and execution, with the proof
-- of the transfer. Cancelling an order and refunding it stay two operations.

-- CreateEnum
CREATE TYPE "claim_channel" AS ENUM ('CUSTOMER', 'SELLER', 'INTERNAL');

-- AlterTable
ALTER TABLE "claims" ADD COLUMN     "awaiting_party" "claim_channel";

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "proof_file_id" UUID;

-- CreateTable
CREATE TABLE "claim_messages" (
    "id" UUID NOT NULL,
    "claim_id" UUID NOT NULL,
    "channel" "claim_channel" NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT,
    "attachment_file_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claim_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "claim_messages_claim_id_created_at_idx" ON "claim_messages"("claim_id", "created_at");

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_proof_file_id_fkey" FOREIGN KEY ("proof_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_messages" ADD CONSTRAINT "claim_messages_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claims"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_messages" ADD CONSTRAINT "claim_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_messages" ADD CONSTRAINT "claim_messages_attachment_file_id_fkey" FOREIGN KEY ("attachment_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────
-- Claims
-- ─────────────────────────────────────────────────────────────

-- Waiting for an answer names whose answer: the customer or the seller.
ALTER TABLE "claims"
  ADD CONSTRAINT "claims_awaiting_party_check" CHECK (
    (("status" = 'AWAITING_REPLY') = ("awaiting_party" IS NOT NULL))
    AND "awaiting_party" IS DISTINCT FROM 'INTERNAL');

-- One claim in progress per order: a new problem is added to it.
CREATE UNIQUE INDEX "claims_one_open_per_order" ON "claims" ("order_id") WHERE "status" IN ('OPEN', 'IN_REVIEW', 'AWAITING_REPLY');

-- The states of a claim (SAV-02). A closed claim stays closed; a resolution
-- the customer disputes goes back to review.
CREATE FUNCTION guard_claim_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  IF (OLD.status, NEW.status) IN (
    ('OPEN', 'IN_REVIEW'), ('OPEN', 'AWAITING_REPLY'), ('OPEN', 'RESOLVED'), ('OPEN', 'CLOSED'),
    ('IN_REVIEW', 'AWAITING_REPLY'), ('IN_REVIEW', 'RESOLVED'), ('IN_REVIEW', 'CLOSED'),
    ('AWAITING_REPLY', 'IN_REVIEW'), ('AWAITING_REPLY', 'RESOLVED'), ('AWAITING_REPLY', 'CLOSED'),
    ('RESOLVED', 'IN_REVIEW'), ('RESOLVED', 'CLOSED')
  ) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'claim % from % to % violates constraint "claims_status_transition": this change of state is not allowed', OLD.reference, OLD.status, NEW.status
    USING ERRCODE = 'check_violation', TABLE = 'claims', COLUMN = 'status', CONSTRAINT = 'claims_status_transition';
END
$$;

CREATE TRIGGER "claims_status_guard" BEFORE UPDATE OF "status" ON "claims"
  FOR EACH ROW EXECUTE FUNCTION guard_claim_transition();

-- A message has a text or a file.
ALTER TABLE "claim_messages"
  ADD CONSTRAINT "claim_messages_content_check" CHECK (btrim(COALESCE("body", '')) <> '' OR "attachment_file_id" IS NOT NULL);

-- Who writes where (SAV-01): the customer of the order on the customer
-- channel, a member of the seller of the order on the seller channel, an
-- administrator anywhere. Internal notes are the team's alone.
CREATE FUNCTION guard_claim_message() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  author_role text;
  author_company uuid;
  claim_customer uuid;
  claim_seller uuid;
BEGIN
  SELECT u.role::text, u.seller_company_id INTO author_role, author_company FROM users u WHERE u.id = NEW.author_id;
  SELECT c.customer_id, o.seller_company_id INTO claim_customer, claim_seller
  FROM claims c JOIN orders o ON o.id = c.order_id WHERE c.id = NEW.claim_id;
  IF author_role = 'ADMIN'
    OR (NEW.channel = 'CUSTOMER' AND NEW.author_id = claim_customer)
    OR (NEW.channel = 'SELLER' AND author_role = 'SELLER' AND author_company = claim_seller) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'message of claim % violates constraint "claim_messages_author": its author may not write on the % channel', NEW.claim_id, NEW.channel
    USING ERRCODE = 'check_violation', TABLE = 'claim_messages', CONSTRAINT = 'claim_messages_author';
END
$$;

CREATE TRIGGER "claim_messages_author_guard" BEFORE INSERT ON "claim_messages"
  FOR EACH ROW EXECUTE FUNCTION guard_claim_message();

-- A message is part of the record of the claim.
CREATE TRIGGER "claim_messages_permanent" BEFORE UPDATE OR DELETE ON "claim_messages"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

-- ─────────────────────────────────────────────────────────────
-- Refunds
-- ─────────────────────────────────────────────────────────────

-- Request, review, approval and execution (SAV-03), in that order. A refund
-- may be refused or withdrawn until it is executed; refused and executed are
-- final, so a refused request never comes back to count again.
CREATE FUNCTION guard_refund_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  IF (OLD.status, NEW.status) IN (
    ('REQUESTED', 'IN_REVIEW'), ('REQUESTED', 'REJECTED'),
    ('IN_REVIEW', 'APPROVED'), ('IN_REVIEW', 'REJECTED'),
    ('APPROVED', 'EXECUTED'), ('APPROVED', 'REJECTED')
  ) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'refund % from % to % violates constraint "refunds_status_transition": this change of state is not allowed', OLD.reference, OLD.status, NEW.status
    USING ERRCODE = 'check_violation', TABLE = 'refunds', COLUMN = 'status', CONSTRAINT = 'refunds_status_transition';
END
$$;

CREATE TRIGGER "refunds_status_guard" BEFORE UPDATE OF "status" ON "refunds"
  FOR EACH ROW EXECUTE FUNCTION guard_refund_transition();

-- The proof of an executed refund is kept as it was given, with the rest of
-- its execution: the write-once rule of the refund now watches it too.
DROP TRIGGER "refunds_write_once" ON "refunds";
CREATE TRIGGER "refunds_write_once" BEFORE UPDATE ON "refunds"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite(
    'reference', 'payment_id', 'order_id', 'currency_code', 'amount_minor', 'frozen:claim_id', 'frozen:idempotency_key',
    'requested_by_id', 'approved_at', 'approved_by_id', 'executed_at', 'executed_by_id', 'execution_reference', 'proof_file_id');

-- The seller's share of a refund is written once the money went back, never
-- on a request or an approval (SAV-06).
CREATE FUNCTION guard_refund_entry() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.entry_type = 'REFUND' AND NOT EXISTS (
    SELECT 1 FROM refunds r WHERE r.id = NEW.refund_id AND r.status = 'EXECUTED'
  ) THEN
    RAISE EXCEPTION 'ledger line of order % violates constraint "seller_ledger_entries_refund_executed": its refund is not executed', NEW.order_id
      USING ERRCODE = 'check_violation', TABLE = 'seller_ledger_entries', CONSTRAINT = 'seller_ledger_entries_refund_executed';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER "seller_ledger_entries_refund_guard" AFTER INSERT ON "seller_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION guard_refund_entry();

-- ─────────────────────────────────────────────────────────────
-- Orders
-- ─────────────────────────────────────────────────────────────

-- BD-06: the team may cancel a paid order until the unit is handed over,
-- in transport included. DELIVERED and CANCELLED stay final.
CREATE OR REPLACE FUNCTION guard_order_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  IF (OLD.status, NEW.status) IN (
    ('AWAITING_CONFIRMATION', 'AWAITING_PAYMENT'), ('AWAITING_CONFIRMATION', 'CANCELLED'),
    ('AWAITING_PAYMENT', 'CONFIRMED'), ('AWAITING_PAYMENT', 'CANCELLED'),
    ('CONFIRMED', 'PREPARING'), ('CONFIRMED', 'CANCELLED'),
    ('PREPARING', 'IN_DELIVERY'), ('PREPARING', 'CANCELLED'),
    ('IN_DELIVERY', 'DELIVERED'), ('IN_DELIVERY', 'CANCELLED')
  ) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'order % from % to % violates constraint "orders_status_transition": this change of state is not allowed', OLD.reference, OLD.status, NEW.status
    USING ERRCODE = 'check_violation', TABLE = 'orders', COLUMN = 'status', CONSTRAINT = 'orders_status_transition';
END
$$;
