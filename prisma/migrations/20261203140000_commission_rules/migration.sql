-- Commissions and seller ledger (lot 16, decision BD-01 of 3 December 2026).
-- The commission of a sale is frozen when its payment is confirmed; these
-- rules keep the frozen values tied to what they copy. They run after the
-- row's own checks, so a malformed row is refused by its check first.

-- A snapshot copies the rule it names, and that rule is the platform default
-- or an exception of the seller of the sale.
CREATE FUNCTION guard_commission_snapshot() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM commission_rules r
    WHERE r.id = NEW.commission_rule_id
      AND (r.seller_company_id IS NULL OR r.seller_company_id = NEW.seller_company_id)
      AND r.rate_percent = NEW.rate_percent
      AND r.applies_after_discount = NEW.applies_after_discount
      AND r.includes_fees = NEW.includes_fees
      AND r.rounding_mode = NEW.rounding_mode
  ) THEN
    RAISE EXCEPTION 'commission of order % violates constraint "commission_snapshots_rule_match": it does not copy a rule of its seller', NEW.order_id
      USING ERRCODE = 'check_violation', TABLE = 'commission_snapshots', CONSTRAINT = 'commission_snapshots_rule_match';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER "commission_snapshots_rule_guard" AFTER INSERT ON "commission_snapshots"
  FOR EACH ROW EXECUTE FUNCTION guard_commission_snapshot();

-- The commission line of a sale withholds exactly the frozen commission.
CREATE FUNCTION guard_commission_entry() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.entry_type = 'COMMISSION' AND NOT EXISTS (
    SELECT 1 FROM commission_snapshots s
    WHERE s.id = NEW.commission_snapshot_id AND s.commission_amount_minor = -NEW.amount_minor
  ) THEN
    RAISE EXCEPTION 'ledger line of order % violates constraint "seller_ledger_entries_commission_amount": it differs from the frozen commission', NEW.order_id
      USING ERRCODE = 'check_violation', TABLE = 'seller_ledger_entries', CONSTRAINT = 'seller_ledger_entries_commission_amount';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER "seller_ledger_entries_commission_guard" AFTER INSERT ON "seller_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION guard_commission_entry();
