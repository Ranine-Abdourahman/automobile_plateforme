-- Lot 15 — manual payments (decision BD-03 of 3 December 2026).
--
-- Same conventions as 20261119070100_integrity_rules. Additive: no row is
-- created, changed or deleted.

-- How to pay with a method, per language (the merchant number of the mobile
-- money account, for example). Data entered by the operator, never invented.
ALTER TABLE "payment_methods" ADD COLUMN "instructions" JSONB;

ALTER TABLE "payment_methods"
  ADD CONSTRAINT "payment_methods_instructions_check" CHECK ("instructions" IS NULL OR (jsonb_typeof("instructions") = 'object' AND "instructions" <> '{}'::jsonb));

-- A confirmed payment is money received; a rejected one was not. Neither
-- comes back: an error on a confirmed payment is corrected by a refund (PR-13).
CREATE TRIGGER "payments_final_status" BEFORE UPDATE OF "status" ON "payments"
  FOR EACH ROW EXECUTE FUNCTION reject_leaving_status('CONFIRMED', 'REJECTED');
