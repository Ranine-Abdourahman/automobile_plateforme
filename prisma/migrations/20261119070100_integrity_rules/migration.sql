-- Lot 03 — integrity rules the Prisma schema cannot express.
--
--   1. Trigger functions shared by several tables
--   2. Rules per table: CHECK constraints, partial unique indexes, triggers
--
-- Every rule has a stable name. A service reads that name from the error
-- (see src/core/db/constraint-violation.ts) to answer with a precise message.
-- Triggers raise SQLSTATE 23514 (check_violation), or 23P01 (exclusion_violation)
-- for the attribution of a unit, with a message that ends like PostgreSQL's own:
--   ... violates constraint "<name>"
--
-- Every function pins its search_path: a temporary table that carries the name
-- of a real one cannot stand in front of it and blind a guard.
--
-- Nothing here inserts a row: currencies, rates, fees and delays are data.

-- ─────────────────────────────────────────────────────────────
-- 1. Shared trigger functions
-- ─────────────────────────────────────────────────────────────

-- Refuses the operation outright. Used for permanent rows (no UPDATE, no
-- DELETE: `<table>_permanent`) and for rows that are never removed
-- (no DELETE: `<table>_no_delete`).
CREATE FUNCTION reject_row_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION '% on table "%" violates constraint "%": this is not permitted on its rows', TG_OP, TG_TABLE_NAME, TG_NAME
    USING ERRCODE = 'check_violation', TABLE = TG_TABLE_NAME, CONSTRAINT = TG_NAME;
END
$$;

-- Columns that keep their value, given as trigger arguments.
--   'column'         write-once: a column that holds a value keeps it. A NOT
--                    NULL column therefore never changes; a nullable one can be
--                    filled once (confirmation, execution…) and stays as recorded.
--   'frozen:column'  fixed from the start: it never changes, not even from empty.
-- The identifier `id` never changes either: history and audit lines point to it.
CREATE FUNCTION reject_overwrite() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  old_row jsonb := to_jsonb(OLD);
  new_row jsonb := to_jsonb(NEW);
  watched text;
  frozen boolean;
BEGIN
  IF old_row ? 'id' AND (new_row -> 'id') IS DISTINCT FROM (old_row -> 'id') THEN
    RAISE EXCEPTION 'update of "%"."id" violates constraint "%": an identifier never changes', TG_TABLE_NAME, TG_NAME
      USING ERRCODE = 'check_violation', TABLE = TG_TABLE_NAME, COLUMN = 'id', CONSTRAINT = TG_NAME;
  END IF;

  FOR i IN 0 .. TG_NARGS - 1 LOOP
    watched := TG_ARGV[i];
    frozen := watched LIKE 'frozen:%';
    IF frozen THEN
      watched := substr(watched, length('frozen:') + 1);
    END IF;
    IF NOT old_row ? watched THEN
      RAISE EXCEPTION 'trigger "%" on table "%" watches a column that does not exist: %', TG_NAME, TG_TABLE_NAME, watched;
    END IF;
    IF (frozen OR (old_row -> watched) <> 'null'::jsonb) AND (new_row -> watched) IS DISTINCT FROM (old_row -> watched) THEN
      RAISE EXCEPTION 'update of "%"."%" violates constraint "%": the value is recorded and cannot change', TG_TABLE_NAME, watched, TG_NAME
        USING ERRCODE = 'check_violation', TABLE = TG_TABLE_NAME, COLUMN = watched, CONSTRAINT = TG_NAME;
    END IF;
  END LOOP;
  RETURN NEW;
END
$$;

-- Final statuses, given as trigger arguments: a row that reached one stays in it.
CREATE FUNCTION reject_leaving_status() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND OLD.status::text = ANY (TG_ARGV) THEN
    RAISE EXCEPTION 'update of "%"."status" violates constraint "%": % is final', TG_TABLE_NAME, TG_NAME, OLD.status
      USING ERRCODE = 'check_violation', TABLE = TG_TABLE_NAME, COLUMN = 'status', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NEW;
END
$$;

-- One unit, one holder. A vehicle is held by its ACTIVE reservation or by its
-- order that is not CANCELLED. The partial unique indexes below settle two
-- reservations, or two orders; this trigger settles a reservation against an
-- order. A row that starts holding a unit first writes the vehicle row: two
-- attributions of the same unit then run one after the other at every
-- isolation level (the second waits and sees the first, or is told to retry).
--
-- An order that stops holding its unit writes the vehicle row too, so that
-- "cancel, then order again" in one transaction cannot deadlock with another
-- buyer. A reservation that ends does not: the purchase that converts a
-- reservation holds the vehicle and then updates the reservation, while the
-- task that expires it holds the reservation first; taking the vehicle there
-- would lock the two rows in opposite orders. A deadlock that remains possible
-- in a rarer interleaving breaks no rule: PostgreSQL ends one transaction and
-- `withTransaction` runs it again.
CREATE FUNCTION guard_vehicle_attribution() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  is_reservation boolean := TG_TABLE_NAME = 'reservations';
  holds_unit boolean;
  held_before boolean := false;
BEGIN
  IF is_reservation THEN
    holds_unit := NEW.status = 'ACTIVE';
    IF TG_OP = 'UPDATE' THEN
      held_before := OLD.status = 'ACTIVE';
    END IF;
  ELSE
    holds_unit := NEW.status <> 'CANCELLED';
    IF TG_OP = 'UPDATE' THEN
      held_before := OLD.status <> 'CANCELLED';
    END IF;
  END IF;

  -- The vehicle of a reservation or of an order never changes (write-once).
  IF holds_unit = held_before OR (is_reservation AND NOT holds_unit) THEN
    RETURN NEW;
  END IF;

  UPDATE vehicles SET updated_at = now() WHERE id = NEW.vehicle_id;

  IF NOT holds_unit THEN
    RETURN NEW;
  END IF;

  IF is_reservation THEN
    IF EXISTS (SELECT 1 FROM orders WHERE vehicle_id = NEW.vehicle_id AND status <> 'CANCELLED') THEN
      RAISE EXCEPTION 'reservation of vehicle % violates constraint "reservations_vehicle_not_ordered": the unit already has an order in progress', NEW.vehicle_id
        USING ERRCODE = 'exclusion_violation', TABLE = 'reservations', CONSTRAINT = 'reservations_vehicle_not_ordered';
    END IF;
  ELSIF EXISTS (
    SELECT 1 FROM reservations
    WHERE vehicle_id = NEW.vehicle_id AND status = 'ACTIVE' AND customer_id <> NEW.customer_id
  ) THEN
    RAISE EXCEPTION 'order of vehicle % violates constraint "orders_vehicle_not_reserved_by_other": the unit is reserved by another customer', NEW.vehicle_id
      USING ERRCODE = 'exclusion_violation', TABLE = 'orders', CONSTRAINT = 'orders_vehicle_not_reserved_by_other';
  END IF;

  RETURN NEW;
END
$$;

-- What the public sees and what is sold is an approved revision. APPROVED is a
-- final status (see listing_revisions_final_status), so checking it once is enough.
CREATE FUNCTION guard_approved_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  revision_id uuid;
  rule text;
BEGIN
  IF TG_TABLE_NAME = 'vehicles' THEN
    revision_id := NEW.current_revision_id;
    rule := 'vehicles_current_revision_approved';
  ELSE
    revision_id := NEW.listing_revision_id;
    rule := 'orders_listing_revision_approved';
  END IF;

  IF revision_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM listing_revisions WHERE id = revision_id AND status = 'APPROVED') THEN
    RAISE EXCEPTION 'revision % violates constraint "%": only an approved revision can be shown or sold', revision_id, rule
      USING ERRCODE = 'check_violation', TABLE = TG_TABLE_NAME, CONSTRAINT = rule;
  END IF;
  RETURN NEW;
END
$$;

-- An order that follows a quote follows a version the customer accepted.
-- ACCEPTED is final (`accepted_at` is write-once and tied to the status), so
-- checking it once, when the order is created, is enough.
CREATE FUNCTION guard_accepted_quote_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.quote_version_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM quote_versions WHERE id = NEW.quote_version_id AND status = 'ACCEPTED') THEN
    RAISE EXCEPTION 'order % violates constraint "orders_quote_version_accepted": the quote version it follows is not accepted', NEW.reference
      USING ERRCODE = 'check_violation', TABLE = 'orders', CONSTRAINT = 'orders_quote_version_accepted';
  END IF;
  RETURN NEW;
END
$$;

-- Refunds of one payment never exceed that payment, and only a confirmed
-- payment can be refunded. Writing the payment row makes the refunds of one
-- payment run one after the other at every isolation level.
CREATE FUNCTION guard_refund_ceiling() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  received bigint;
  committed bigint;
BEGIN
  -- A rejected request commits nothing. The amount is write-once, so an
  -- update only matters when it brings a rejected request back.
  IF NEW.status = 'REJECTED' OR (TG_OP = 'UPDATE' AND OLD.status <> 'REJECTED') THEN
    RETURN NEW;
  END IF;

  UPDATE payments SET updated_at = now()
  WHERE id = NEW.payment_id AND status = 'CONFIRMED'
  RETURNING amount_minor INTO received;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'refund of payment % violates constraint "refunds_payment_confirmed": only a confirmed payment can be refunded', NEW.payment_id
      USING ERRCODE = 'check_violation', TABLE = 'refunds', CONSTRAINT = 'refunds_payment_confirmed';
  END IF;

  SELECT COALESCE(SUM(amount_minor), 0) INTO committed
  FROM refunds
  WHERE payment_id = NEW.payment_id AND status <> 'REJECTED' AND id <> NEW.id;

  IF committed + NEW.amount_minor > received THEN
    RAISE EXCEPTION 'refund of payment % violates constraint "refunds_within_payment": % already committed, % requested, % received', NEW.payment_id, committed, NEW.amount_minor, received
      USING ERRCODE = 'check_violation', TABLE = 'refunds', CONSTRAINT = 'refunds_within_payment';
  END IF;

  RETURN NEW;
END
$$;

-- A payout is approved on payout details an administrator validated. The row
-- of the details is locked, so they cannot stop being validated meanwhile.
CREATE FUNCTION guard_payout_approval() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  -- Only the moment of approval matters: approved_at is write-once.
  IF NEW.approved_at IS NULL OR (TG_OP = 'UPDATE' AND OLD.approved_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;

  PERFORM 1 FROM seller_payout_details
  WHERE id = NEW.payout_details_id AND status = 'VALIDATED'
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'approval of payout % violates constraint "payouts_details_validated": its payout details are not validated', NEW.id
      USING ERRCODE = 'check_violation', TABLE = 'payouts', CONSTRAINT = 'payouts_details_validated';
  END IF;
  RETURN NEW;
END
$$;

-- The ledger lines of a payout are fixed once it is approved: what is paid is
-- what was approved. After approval a line is released only when the payout
-- failed. `approved_at` is write-once, so an approval cannot be undone to get
-- around this. Writing the payout row makes these checks run after any
-- concurrent approval or change of status.
CREATE FUNCTION guard_payout_allocation() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE payouts SET updated_at = now()
    WHERE id = NEW.payout_id AND approved_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'allocation to payout % violates constraint "payout_allocations_payout_open": the payout is already approved', NEW.payout_id
        USING ERRCODE = 'check_violation', TABLE = 'payout_allocations', CONSTRAINT = 'payout_allocations_payout_open';
    END IF;
  ELSIF OLD.released_at IS NULL AND NEW.released_at IS NOT NULL THEN
    UPDATE payouts SET updated_at = now()
    WHERE id = NEW.payout_id AND (approved_at IS NULL OR status = 'FAILED');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'release from payout % violates constraint "payout_allocations_release_allowed": the payout is approved and has not failed', NEW.payout_id
        USING ERRCODE = 'check_violation', TABLE = 'payout_allocations', CONSTRAINT = 'payout_allocations_release_allowed';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- A document goes to a party of what it is about: the customer or the seller
-- of the order, of the paid order, of the quote; the seller of the payout.
-- Documents are permanent and the parties of a sale never change, so checking
-- once, when the document is created, is enough.
CREATE FUNCTION guard_document_recipient() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  is_party boolean := true;
BEGIN
  -- "Exactly one recipient" is the business of documents_recipient_check.
  IF num_nonnulls(NEW.customer_id, NEW.seller_company_id) <> 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.order_id IS NOT NULL THEN
    is_party := is_party AND EXISTS (
      SELECT 1 FROM orders o
      WHERE o.id = NEW.order_id
        AND (o.customer_id = NEW.customer_id OR o.seller_company_id = NEW.seller_company_id));
  END IF;
  IF NEW.payment_id IS NOT NULL THEN
    is_party := is_party AND EXISTS (
      SELECT 1 FROM payments p JOIN orders o ON o.id = p.order_id
      WHERE p.id = NEW.payment_id
        AND (o.customer_id = NEW.customer_id OR o.seller_company_id = NEW.seller_company_id));
  END IF;
  IF NEW.refund_id IS NOT NULL THEN
    is_party := is_party AND EXISTS (
      SELECT 1 FROM refunds r JOIN orders o ON o.id = r.order_id
      WHERE r.id = NEW.refund_id
        AND (o.customer_id = NEW.customer_id OR o.seller_company_id = NEW.seller_company_id));
  END IF;
  IF NEW.quote_version_id IS NOT NULL THEN
    is_party := is_party AND EXISTS (
      SELECT 1 FROM quote_versions v JOIN quotes q ON q.id = v.quote_id
      WHERE v.id = NEW.quote_version_id
        AND (q.customer_id = NEW.customer_id OR q.seller_company_id = NEW.seller_company_id));
  END IF;
  IF NEW.payout_id IS NOT NULL THEN
    is_party := is_party AND EXISTS (
      SELECT 1 FROM payouts p
      WHERE p.id = NEW.payout_id AND p.seller_company_id = NEW.seller_company_id);
  END IF;

  IF NOT is_party THEN
    RAISE EXCEPTION 'document % violates constraint "documents_recipient_is_party": its recipient is not a party of what it is about', NEW.reference
      USING ERRCODE = 'check_violation', TABLE = 'documents', CONSTRAINT = 'documents_recipient_is_party';
  END IF;
  RETURN NEW;
END
$$;

-- ─────────────────────────────────────────────────────────────
-- 2. Rules per table
-- ─────────────────────────────────────────────────────────────

-- ── Reference data ──

ALTER TABLE "currencies"
  ADD CONSTRAINT "currencies_code_format_check" CHECK ("code" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "currencies_minor_unit_digits_check" CHECK ("minor_unit_digits" BETWEEN 0 AND 4);

-- Changing the number of decimals would change the meaning of every stored amount.
CREATE TRIGGER "currencies_write_once" BEFORE UPDATE ON "currencies"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('code', 'minor_unit_digits');

ALTER TABLE "payment_methods"
  ADD CONSTRAINT "payment_methods_code_format_check" CHECK ("code" ~ '^[a-z][a-z0-9_]*$'),
  ADD CONSTRAINT "payment_methods_labels_check" CHECK (jsonb_typeof("labels") = 'object' AND "labels" <> '{}'::jsonb);

ALTER TABLE "platform_settings"
  ADD CONSTRAINT "platform_settings_key_format_check" CHECK ("key" ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$');

-- ── Identity ──

ALTER TABLE "users"
  -- Stored trimmed and lower case: the plain unique index then ignores case.
  ADD CONSTRAINT "users_email_normalized_check" CHECK ("email" = lower(btrim("email")) AND "email" LIKE '%_@_%'),
  ADD CONSTRAINT "users_full_name_check" CHECK (btrim("full_name") <> ''),
  ADD CONSTRAINT "users_phone_format_check" CHECK ("phone" IS NULL OR "phone" ~ '^\+[1-9][0-9]{6,14}$'),
  -- A seller account belongs to a company; no other account does.
  ADD CONSTRAINT "users_role_company_check" CHECK (("role" = 'SELLER') = ("seller_company_id" IS NOT NULL));

-- An account keeps its role, and a seller account keeps its company.
CREATE TRIGGER "users_write_once" BEFORE UPDATE ON "users"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('role', 'seller_company_id');

ALTER TABLE "customer_profiles"
  ADD CONSTRAINT "customer_profiles_role_check" CHECK ("user_role" = 'CUSTOMER'),
  ADD CONSTRAINT "customer_profiles_country_format_check" CHECK (
    ("billing_country_code" IS NULL OR "billing_country_code" ~ '^[A-Z]{2}$')
    AND ("delivery_country_code" IS NULL OR "delivery_country_code" ~ '^[A-Z]{2}$'));

CREATE TRIGGER "customer_profiles_write_once" BEFORE UPDATE ON "customer_profiles"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('user_id', 'user_role');

ALTER TABLE "seller_applications"
  ADD CONSTRAINT "seller_applications_company_name_check" CHECK (btrim("company_name") <> ''),
  ADD CONSTRAINT "seller_applications_email_normalized_check" CHECK ("email" = lower(btrim("email")) AND "email" LIKE '%_@_%'),
  ADD CONSTRAINT "seller_applications_phone_format_check" CHECK ("phone" ~ '^\+[1-9][0-9]{6,14}$'),
  -- A decision has an author and a date; an undecided application has neither.
  ADD CONSTRAINT "seller_applications_decision_check" CHECK (
    (("status" IN ('ACCEPTED', 'REJECTED')) = ("decided_at" IS NOT NULL))
    AND (("decided_at" IS NULL) = ("decided_by_id" IS NULL))),
  ADD CONSTRAINT "seller_applications_rejection_reason_check" CHECK ("status" <> 'REJECTED' OR btrim(COALESCE("decision_reason", '')) <> '');

-- No two applications under review or accepted for the same address.
CREATE UNIQUE INDEX "seller_applications_active_email_key" ON "seller_applications" ("email") WHERE "status" <> 'REJECTED';

CREATE TRIGGER "seller_applications_write_once" BEFORE UPDATE ON "seller_applications"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('company_name', 'email', 'phone', 'decided_at', 'decided_by_id');

CREATE TRIGGER "seller_applications_no_delete" BEFORE DELETE ON "seller_applications"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "seller_invitations"
  -- A hash, never the token itself.
  ADD CONSTRAINT "seller_invitations_token_hash_check" CHECK (char_length("token_hash") >= 32),
  ADD CONSTRAINT "seller_invitations_validity_check" CHECK ("expires_at" > "created_at"),
  ADD CONSTRAINT "seller_invitations_consumed_check" CHECK (("status" = 'CONSUMED') = ("consumed_at" IS NOT NULL)),
  ADD CONSTRAINT "seller_invitations_revoked_check" CHECK (
    (("status" = 'REVOKED') = ("revoked_at" IS NOT NULL))
    AND (("revoked_at" IS NULL) = ("revoked_by_id" IS NULL)));

-- One usable link per application: a new one requires revoking the previous one.
CREATE UNIQUE INDEX "seller_invitations_live_application_key" ON "seller_invitations" ("application_id") WHERE "status" = 'SENT';

-- With the checks above, a consumed or revoked invitation stays so.
CREATE TRIGGER "seller_invitations_write_once" BEFORE UPDATE ON "seller_invitations"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('application_id', 'token_hash', 'expires_at', 'created_by_id', 'consumed_at', 'revoked_at', 'revoked_by_id');

CREATE TRIGGER "seller_invitations_no_delete" BEFORE DELETE ON "seller_invitations"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "otp_challenges"
  -- A hash, never the code itself.
  ADD CONSTRAINT "otp_challenges_code_hash_check" CHECK (char_length("code_hash") >= 32),
  ADD CONSTRAINT "otp_challenges_email_normalized_check" CHECK ("email" = lower(btrim("email")) AND "email" LIKE '%_@_%'),
  ADD CONSTRAINT "otp_challenges_attempts_check" CHECK ("max_attempts" >= 1 AND "attempts" BETWEEN 0 AND "max_attempts"),
  ADD CONSTRAINT "otp_challenges_validity_check" CHECK ("expires_at" > "created_at"),
  ADD CONSTRAINT "otp_challenges_target_check" CHECK (
    (("purpose" = 'SELLER_INVITATION') = ("invitation_id" IS NOT NULL))
    AND (("purpose" = 'EMAIL_VERIFICATION') = ("user_id" IS NOT NULL))),
  ADD CONSTRAINT "otp_challenges_outcome_check" CHECK ("consumed_at" IS NULL OR "invalidated_at" IS NULL);

-- One live code per target: an old code stops working when a new one is sent.
CREATE UNIQUE INDEX "otp_challenges_live_invitation_key" ON "otp_challenges" ("invitation_id")
  WHERE "consumed_at" IS NULL AND "invalidated_at" IS NULL;
CREATE UNIQUE INDEX "otp_challenges_live_user_key" ON "otp_challenges" ("user_id", "email")
  WHERE "consumed_at" IS NULL AND "invalidated_at" IS NULL;

CREATE TRIGGER "otp_challenges_write_once" BEFORE UPDATE ON "otp_challenges"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('purpose', 'frozen:invitation_id', 'frozen:user_id', 'email', 'code_hash', 'max_attempts', 'expires_at', 'consumed_at', 'invalidated_at');

ALTER TABLE "seller_companies"
  ADD CONSTRAINT "seller_companies_legal_name_check" CHECK (btrim("legal_name") <> ''),
  ADD CONSTRAINT "seller_companies_contact_email_normalized_check" CHECK ("contact_email" = lower(btrim("contact_email")) AND "contact_email" LIKE '%_@_%'),
  ADD CONSTRAINT "seller_companies_country_format_check" CHECK ("country_code" IS NULL OR "country_code" ~ '^[A-Z]{2}$'),
  ADD CONSTRAINT "seller_companies_phone_format_check" CHECK ("phone" IS NULL OR "phone" ~ '^\+[1-9][0-9]{6,14}$'),
  -- The final validation has an author and a date; an active or suspended company went through it.
  ADD CONSTRAINT "seller_companies_activation_check" CHECK (
    (("activated_at" IS NULL) = ("activated_by_id" IS NULL))
    AND ("status" NOT IN ('ACTIVE', 'SUSPENDED') OR "activated_at" IS NOT NULL)),
  ADD CONSTRAINT "seller_companies_submission_check" CHECK ("status" IN ('REGISTRATION_IN_PROGRESS', 'REJECTED') OR "submitted_at" IS NOT NULL);

CREATE TRIGGER "seller_companies_write_once" BEFORE UPDATE ON "seller_companies"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('application_id', 'activated_at', 'activated_by_id');

CREATE TRIGGER "seller_companies_no_delete" BEFORE DELETE ON "seller_companies"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "seller_payout_details"
  ADD CONSTRAINT "seller_payout_details_content_check" CHECK (
    btrim("account_holder_name") <> '' AND btrim("institution_name") <> '' AND btrim("account_identifier") <> ''),
  ADD CONSTRAINT "seller_payout_details_validation_check" CHECK (
    (("validated_at" IS NULL) = ("validated_by_id" IS NULL))
    AND ("status" <> 'VALIDATED' OR "validated_at" IS NOT NULL));

-- One validated version per seller: validating new details replaces the previous ones.
CREATE UNIQUE INDEX "seller_payout_details_validated_company_key" ON "seller_payout_details" ("seller_company_id") WHERE "status" = 'VALIDATED';

-- The content of a version never changes, the optional note included: what an
-- administrator validated is exactly what a payout will use.
CREATE TRIGGER "seller_payout_details_write_once" BEFORE UPDATE ON "seller_payout_details"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('seller_company_id', 'account_holder_name', 'institution_name', 'account_identifier', 'frozen:additional_details', 'validated_at', 'validated_by_id');

CREATE TRIGGER "seller_payout_details_no_delete" BEFORE DELETE ON "seller_payout_details"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

-- ── Files ──

ALTER TABLE "stored_files"
  ADD CONSTRAINT "stored_files_storage_key_check" CHECK (btrim("storage_key") <> '' AND "storage_key" = lower("storage_key")),
  ADD CONSTRAINT "stored_files_content_type_check" CHECK (btrim("content_type") <> ''),
  ADD CONSTRAINT "stored_files_byte_size_check" CHECK ("byte_size" > 0);

CREATE TRIGGER "stored_files_write_once" BEFORE UPDATE ON "stored_files"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('storage_key', 'content_type', 'byte_size', 'frozen:uploaded_by_id');

-- ── Catalogue ──

ALTER TABLE "vehicle_categories"
  ADD CONSTRAINT "vehicle_categories_code_format_check" CHECK ("code" ~ '^[a-z][a-z0-9-]*$'),
  ADD CONSTRAINT "vehicle_categories_labels_check" CHECK (jsonb_typeof("labels") = 'object' AND "labels" <> '{}'::jsonb);

ALTER TABLE "attribute_definitions"
  ADD CONSTRAINT "attribute_definitions_code_format_check" CHECK ("code" ~ '^[a-z][a-z0-9_]*$'),
  ADD CONSTRAINT "attribute_definitions_labels_check" CHECK (jsonb_typeof("labels") = 'object' AND "labels" <> '{}'::jsonb),
  ADD CONSTRAINT "attribute_definitions_unit_check" CHECK ("unit" IS NULL OR btrim("unit") <> '');

ALTER TABLE "attribute_options"
  ADD CONSTRAINT "attribute_options_code_format_check" CHECK ("code" ~ '^[a-z][a-z0-9_]*$'),
  ADD CONSTRAINT "attribute_options_labels_check" CHECK (jsonb_typeof("labels") = 'object' AND "labels" <> '{}'::jsonb);

ALTER TABLE "vehicles"
  ADD CONSTRAINT "vehicles_reference_format_check" CHECK ("reference" ~ '^[A-Z]{3}-[0-9A-Z]{8,12}$'),
  -- Upper case, no space: the same unit is always written the same way.
  ADD CONSTRAINT "vehicles_identifier_format_check" CHECK ("identifier" IS NULL OR "identifier" ~ '^[A-Z0-9][A-Z0-9./-]{2,39}$'),
  -- The 17 characters of the standard, without I, O and Q. Serial numbers are free of this format.
  ADD CONSTRAINT "vehicles_vin_format_check" CHECK ("identifier_type" <> 'VIN' OR "identifier" IS NULL OR "identifier" ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  ADD CONSTRAINT "vehicles_identifier_required_check" CHECK ("publication_status" = 'DRAFT' OR "identifier" IS NOT NULL),
  -- What the public sees is an approved revision: an approved vehicle has one.
  ADD CONSTRAINT "vehicles_published_revision_check" CHECK ("publication_status" <> 'APPROVED' OR "current_revision_id" IS NOT NULL);

-- A seller cannot enter the same unit twice, drafts included.
CREATE UNIQUE INDEX "vehicles_seller_identifier_key" ON "vehicles" ("seller_company_id", "identifier_type", "identifier")
  WHERE "publication_status" <> 'ARCHIVED';
-- A VIN is submitted or published once across all sellers. Drafts are left out
-- so that a seller cannot block another one by typing its VIN.
CREATE UNIQUE INDEX "vehicles_published_vin_key" ON "vehicles" ("identifier")
  WHERE "identifier_type" = 'VIN' AND "publication_status" IN ('IN_REVIEW', 'APPROVED', 'HIDDEN');

-- A vehicle never changes owner.
CREATE TRIGGER "vehicles_write_once" BEFORE UPDATE ON "vehicles"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('reference', 'seller_company_id');

CREATE TRIGGER "vehicles_current_revision_guard" BEFORE INSERT OR UPDATE OF "current_revision_id" ON "vehicles"
  FOR EACH ROW EXECUTE FUNCTION guard_approved_revision();

ALTER TABLE "listing_revisions"
  ADD CONSTRAINT "listing_revisions_number_check" CHECK ("revision_number" >= 1),
  -- A price always comes with its currency.
  ADD CONSTRAINT "listing_revisions_price_check" CHECK (
    (("price_amount_minor" IS NULL) = ("currency_code" IS NULL))
    AND ("price_amount_minor" IS NULL OR "price_amount_minor" > 0)),
  ADD CONSTRAINT "listing_revisions_year_check" CHECK ("model_year" IS NULL OR "model_year" BETWEEN 1900 AND 2100),
  ADD CONSTRAINT "listing_revisions_country_format_check" CHECK ("location_country_code" IS NULL OR "location_country_code" ~ '^[A-Z]{2}$'),
  -- Beyond the draft, a revision has a price and the date it was submitted. The
  -- other required fields depend on the category (decision BD-08): the form checks them.
  ADD CONSTRAINT "listing_revisions_submitted_check" CHECK (
    "status" = 'DRAFT' OR ("price_amount_minor" IS NOT NULL AND "submitted_at" IS NOT NULL));

-- One working revision per vehicle, beside the approved one.
CREATE UNIQUE INDEX "listing_revisions_open_vehicle_key" ON "listing_revisions" ("vehicle_id") WHERE "status" IN ('DRAFT', 'SUBMITTED');

CREATE TRIGGER "listing_revisions_write_once" BEFORE UPDATE ON "listing_revisions"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('vehicle_id', 'revision_number', 'created_by_id');

-- A decided revision keeps its decision: a correction is a new revision.
CREATE TRIGGER "listing_revisions_final_status" BEFORE UPDATE OF "status" ON "listing_revisions"
  FOR EACH ROW EXECUTE FUNCTION reject_leaving_status('APPROVED', 'CHANGES_REQUESTED', 'REJECTED');

ALTER TABLE "listing_attribute_values"
  -- Exactly the column of the attribute's type holds the value.
  ADD CONSTRAINT "listing_attribute_values_typed_check" CHECK (
    (("data_type" = 'TEXT') = ("value_text" IS NOT NULL))
    AND (("data_type" = 'INTEGER') = ("value_integer" IS NOT NULL))
    AND (("data_type" = 'DECIMAL') = ("value_decimal" IS NOT NULL))
    AND (("data_type" = 'BOOLEAN') = ("value_boolean" IS NOT NULL))
    AND (("data_type" = 'OPTION') = ("option_id" IS NOT NULL)));

ALTER TABLE "listing_media"
  ADD CONSTRAINT "listing_media_position_check" CHECK ("position" >= 0);

ALTER TABLE "moderation_decisions"
  ADD CONSTRAINT "moderation_decisions_reason_check" CHECK ("outcome" = 'APPROVED' OR btrim(COALESCE("reason", '')) <> '');

CREATE TRIGGER "moderation_decisions_permanent" BEFORE UPDATE OR DELETE ON "moderation_decisions"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

-- ── Commerce ──

ALTER TABLE "quotes"
  ADD CONSTRAINT "quotes_reference_format_check" CHECK ("reference" ~ '^[A-Z]{3}-[0-9A-Z]{8,12}$');

CREATE TRIGGER "quotes_permanent" BEFORE UPDATE OR DELETE ON "quotes"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "quote_versions"
  ADD CONSTRAINT "quote_versions_number_check" CHECK ("version_number" >= 1),
  ADD CONSTRAINT "quote_versions_amounts_check" CHECK (
    "vehicle_price_amount_minor" > 0 AND "discount_amount_minor" BETWEEN 0 AND "vehicle_price_amount_minor"),
  ADD CONSTRAINT "quote_versions_sent_check" CHECK ("status" NOT IN ('SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED') OR "sent_at" IS NOT NULL),
  ADD CONSTRAINT "quote_versions_accepted_check" CHECK (("status" = 'ACCEPTED') = ("accepted_at" IS NOT NULL));

-- One version open to the customer, and one accepted version at most.
CREATE UNIQUE INDEX "quote_versions_sent_quote_key" ON "quote_versions" ("quote_id") WHERE "status" = 'SENT';
CREATE UNIQUE INDEX "quote_versions_accepted_quote_key" ON "quote_versions" ("quote_id") WHERE "status" = 'ACCEPTED';

CREATE TRIGGER "quote_versions_write_once" BEFORE UPDATE ON "quote_versions"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('quote_id', 'version_number', 'created_by_id', 'sent_at', 'accepted_at');

CREATE TRIGGER "quote_versions_no_delete" BEFORE DELETE ON "quote_versions"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "quote_version_fees"
  ADD CONSTRAINT "quote_version_fees_label_check" CHECK (btrim("label") <> ''),
  -- Absent while unknown; never negative.
  ADD CONSTRAINT "quote_version_fees_amount_check" CHECK ("amount_minor" IS NULL OR "amount_minor" >= 0);

ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_validity_check" CHECK ("expires_at" > "created_at");

-- One active reservation per vehicle.
CREATE UNIQUE INDEX "reservations_active_vehicle_key" ON "reservations" ("vehicle_id") WHERE "status" = 'ACTIVE';

CREATE TRIGGER "reservations_vehicle_attribution" BEFORE INSERT OR UPDATE OF "status" ON "reservations"
  FOR EACH ROW EXECUTE FUNCTION guard_vehicle_attribution();

CREATE TRIGGER "reservations_write_once" BEFORE UPDATE ON "reservations"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('vehicle_id', 'customer_id');

CREATE TRIGGER "reservations_no_delete" BEFORE DELETE ON "reservations"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_reference_format_check" CHECK ("reference" ~ '^[A-Z]{3}-[0-9A-Z]{8,12}$'),
  ADD CONSTRAINT "orders_amounts_check" CHECK (
    "vehicle_price_amount_minor" > 0 AND "discount_amount_minor" BETWEEN 0 AND "vehicle_price_amount_minor"),
  ADD CONSTRAINT "orders_snapshots_check" CHECK (
    jsonb_typeof("vehicle_snapshot") = 'object' AND jsonb_typeof("seller_snapshot") = 'object'
    AND jsonb_typeof("customer_snapshot") = 'object' AND jsonb_typeof("terms_snapshot") = 'object'),
  -- The quote and its accepted version are named together: the foreign keys
  -- then prove the customer, the vehicle and the currency of the quote.
  ADD CONSTRAINT "orders_quote_check" CHECK (("quote_id" IS NULL) = ("quote_version_id" IS NULL));

-- One order in progress per vehicle: a cancelled order frees the unit for another sale.
CREATE UNIQUE INDEX "orders_active_vehicle_key" ON "orders" ("vehicle_id") WHERE "status" <> 'CANCELLED';

CREATE TRIGGER "orders_listing_revision_guard" BEFORE INSERT ON "orders"
  FOR EACH ROW EXECUTE FUNCTION guard_approved_revision();

CREATE TRIGGER "orders_quote_version_guard" BEFORE INSERT ON "orders"
  FOR EACH ROW EXECUTE FUNCTION guard_accepted_quote_version();

CREATE TRIGGER "orders_vehicle_attribution" BEFORE INSERT OR UPDATE OF "status" ON "orders"
  FOR EACH ROW EXECUTE FUNCTION guard_vehicle_attribution();

-- Parties, price and terms are frozen at purchase time. Only the status moves.
CREATE TRIGGER "orders_write_once" BEFORE UPDATE ON "orders"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite(
    'reference', 'customer_id', 'vehicle_id', 'seller_company_id', 'listing_revision_id', 'frozen:reservation_id',
    'frozen:quote_id', 'frozen:quote_version_id', 'currency_code', 'vehicle_price_amount_minor', 'discount_amount_minor',
    'vehicle_snapshot', 'seller_snapshot', 'customer_snapshot', 'terms_snapshot', 'terms_accepted_at', 'frozen:idempotency_key');

CREATE TRIGGER "orders_no_delete" BEFORE DELETE ON "orders"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "order_fees"
  ADD CONSTRAINT "order_fees_label_check" CHECK (btrim("label") <> ''),
  ADD CONSTRAINT "order_fees_amount_check" CHECK ("amount_minor" >= 0);

CREATE TRIGGER "order_fees_permanent" BEFORE UPDATE OR DELETE ON "order_fees"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

-- ── Finance ──

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_reference_format_check" CHECK ("reference" ~ '^[A-Z]{3}-[0-9A-Z]{8,12}$'),
  ADD CONSTRAINT "payments_amount_check" CHECK ("amount_minor" > 0),
  ADD CONSTRAINT "payments_external_reference_check" CHECK ("external_reference" IS NULL OR ("external_reference" = btrim("external_reference") AND "external_reference" <> '')),
  -- A proof is not a receipt of funds: CONFIRMED means an administrator confirmed, and when.
  ADD CONSTRAINT "payments_confirmation_check" CHECK (
    (("status" = 'CONFIRMED') = ("confirmed_at" IS NOT NULL))
    AND (("confirmed_at" IS NULL) = ("confirmed_by_id" IS NULL))),
  -- Without a bank or provider reference a receipt cannot be reconciled.
  ADD CONSTRAINT "payments_confirmed_reference_check" CHECK ("status" <> 'CONFIRMED' OR "external_reference" IS NOT NULL);

-- The same transfer is not recorded twice for a method, on any order.
CREATE UNIQUE INDEX "payments_method_external_reference_key" ON "payments" ("payment_method_id", "external_reference")
  WHERE "external_reference" IS NOT NULL AND "status" <> 'REJECTED';

-- With the confirmation check above, a confirmed payment stays confirmed.
-- The bank reference, the proof and the confirmation may arrive after the
-- record is created; each is recorded once.
CREATE TRIGGER "payments_write_once" BEFORE UPDATE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite(
    'reference', 'order_id', 'currency_code', 'amount_minor', 'payment_method_id', 'external_reference',
    'frozen:idempotency_key', 'proof_file_id', 'recorded_by_id', 'confirmed_at', 'confirmed_by_id');

CREATE TRIGGER "payments_no_delete" BEFORE DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "refunds"
  ADD CONSTRAINT "refunds_reference_format_check" CHECK ("reference" ~ '^[A-Z]{3}-[0-9A-Z]{8,12}$'),
  ADD CONSTRAINT "refunds_amount_check" CHECK ("amount_minor" > 0),
  ADD CONSTRAINT "refunds_reason_check" CHECK (btrim("reason") <> ''),
  ADD CONSTRAINT "refunds_approval_check" CHECK (
    (("approved_at" IS NULL) = ("approved_by_id" IS NULL))
    AND ("status" NOT IN ('APPROVED', 'EXECUTED') OR "approved_at" IS NOT NULL)),
  -- Approving is not executing: EXECUTED means who, when and with which transfer.
  ADD CONSTRAINT "refunds_execution_check" CHECK (
    (("status" = 'EXECUTED') = ("executed_at" IS NOT NULL))
    AND (("executed_at" IS NULL) = ("executed_by_id" IS NULL))
    AND (("executed_at" IS NULL) = ("execution_reference" IS NULL)));

CREATE TRIGGER "refunds_ceiling" BEFORE INSERT OR UPDATE OF "status" ON "refunds"
  FOR EACH ROW EXECUTE FUNCTION guard_refund_ceiling();

-- With the execution check above, an executed refund stays executed, once.
CREATE TRIGGER "refunds_write_once" BEFORE UPDATE ON "refunds"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite(
    'reference', 'payment_id', 'order_id', 'currency_code', 'amount_minor', 'frozen:claim_id', 'frozen:idempotency_key',
    'requested_by_id', 'approved_at', 'approved_by_id', 'executed_at', 'executed_by_id', 'execution_reference');

-- A refund that disappeared would free the refundable amount of its payment.
CREATE TRIGGER "refunds_no_delete" BEFORE DELETE ON "refunds"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "commission_rules"
  ADD CONSTRAINT "commission_rules_rate_check" CHECK ("rate_percent" BETWEEN 0 AND 100);

-- One rule per scope and start date.
CREATE UNIQUE INDEX "commission_rules_default_effective_key" ON "commission_rules" ("effective_from") WHERE "seller_company_id" IS NULL;
CREATE UNIQUE INDEX "commission_rules_seller_effective_key" ON "commission_rules" ("seller_company_id", "effective_from") WHERE "seller_company_id" IS NOT NULL;

CREATE TRIGGER "commission_rules_permanent" BEFORE UPDATE OR DELETE ON "commission_rules"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "commission_snapshots"
  ADD CONSTRAINT "commission_snapshots_rate_check" CHECK ("rate_percent" BETWEEN 0 AND 100),
  ADD CONSTRAINT "commission_snapshots_amounts_check" CHECK (
    "base_amount_minor" >= 0 AND "commission_amount_minor" BETWEEN 0 AND "base_amount_minor");

CREATE TRIGGER "commission_snapshots_permanent" BEFORE UPDATE OR DELETE ON "commission_snapshots"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "seller_ledger_entries"
  -- Positive: owed to the seller. Negative: owed by the seller.
  ADD CONSTRAINT "seller_ledger_entries_sign_check" CHECK (
    ("entry_type" = 'SALE' AND "amount_minor" > 0)
    OR ("entry_type" IN ('COMMISSION', 'REFUND') AND "amount_minor" < 0)
    OR ("entry_type" = 'ADJUSTMENT' AND "amount_minor" <> 0)),
  ADD CONSTRAINT "seller_ledger_entries_links_check" CHECK (
    ("entry_type" = 'ADJUSTMENT' OR "order_id" IS NOT NULL)
    AND (("entry_type" = 'COMMISSION') = ("commission_snapshot_id" IS NOT NULL))
    AND (("entry_type" = 'REFUND') = ("refund_id" IS NOT NULL))),
  -- A correction states its reason. Its author is recorded when a person wrote it.
  ADD CONSTRAINT "seller_ledger_entries_adjustment_check" CHECK (
    "entry_type" <> 'ADJUSTMENT' OR btrim(COALESCE("description", '')) <> '');

-- Replaying a request cannot write the same line twice.
CREATE UNIQUE INDEX "seller_ledger_entries_sale_order_key" ON "seller_ledger_entries" ("order_id") WHERE "entry_type" = 'SALE';
CREATE UNIQUE INDEX "seller_ledger_entries_commission_order_key" ON "seller_ledger_entries" ("order_id") WHERE "entry_type" = 'COMMISSION';
CREATE UNIQUE INDEX "seller_ledger_entries_refund_key" ON "seller_ledger_entries" ("refund_id") WHERE "entry_type" = 'REFUND';

CREATE TRIGGER "seller_ledger_entries_permanent" BEFORE UPDATE OR DELETE ON "seller_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "payouts"
  ADD CONSTRAINT "payouts_reference_format_check" CHECK ("reference" ~ '^[A-Z]{3}-[0-9A-Z]{8,12}$'),
  -- From its approval on, a payout has an approver, a date and payout details,
  -- and its status never goes back before the approval.
  ADD CONSTRAINT "payouts_approval_check" CHECK (
    (("approved_at" IS NULL) = ("approved_by_id" IS NULL))
    AND (("status" IN ('APPROVED', 'IN_PROGRESS', 'EXECUTED', 'FAILED')) = ("approved_at" IS NOT NULL))
    AND ("approved_at" IS NULL OR "payout_details_id" IS NOT NULL)),
  -- Approving is not executing: EXECUTED means who, when, which transfer, how much and the proof.
  ADD CONSTRAINT "payouts_execution_check" CHECK (
    (("status" = 'EXECUTED') = ("executed_at" IS NOT NULL))
    AND num_nulls("executed_at", "executed_by_id", "execution_reference", "executed_amount_minor", "proof_file_id") IN (0, 5)
    AND ("executed_amount_minor" IS NULL OR "executed_amount_minor" > 0));

CREATE TRIGGER "payouts_details_guard" BEFORE INSERT OR UPDATE OF "approved_at" ON "payouts"
  FOR EACH ROW EXECUTE FUNCTION guard_payout_approval();

-- A failed payout stays failed, so its released lines can go to a new payout.
CREATE TRIGGER "payouts_final_status" BEFORE UPDATE OF "status" ON "payouts"
  FOR EACH ROW EXECUTE FUNCTION reject_leaving_status('FAILED');

-- With the execution check above, an executed payout stays executed, once.
CREATE TRIGGER "payouts_write_once" BEFORE UPDATE ON "payouts"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite(
    'reference', 'seller_company_id', 'currency_code', 'frozen:idempotency_key', 'payout_details_id', 'approved_at',
    'approved_by_id', 'executed_at', 'executed_by_id', 'execution_reference', 'executed_amount_minor', 'proof_file_id');

CREATE TRIGGER "payouts_no_delete" BEFORE DELETE ON "payouts"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "payout_allocations"
  ADD CONSTRAINT "payout_allocations_release_check" CHECK (
    (("released_at" IS NULL) = ("release_reason" IS NULL))
    AND ("release_reason" IS NULL OR btrim("release_reason") <> ''));

-- A ledger line is in one live payout at most.
CREATE UNIQUE INDEX "payout_allocations_live_entry_key" ON "payout_allocations" ("ledger_entry_id") WHERE "released_at" IS NULL;

CREATE TRIGGER "payout_allocations_guard" BEFORE INSERT OR UPDATE ON "payout_allocations"
  FOR EACH ROW EXECUTE FUNCTION guard_payout_allocation();

-- A release is recorded once and never undone.
CREATE TRIGGER "payout_allocations_write_once" BEFORE UPDATE ON "payout_allocations"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('payout_id', 'ledger_entry_id', 'seller_company_id', 'currency_code', 'released_at', 'release_reason');

CREATE TRIGGER "payout_allocations_permanent" BEFORE DELETE ON "payout_allocations"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

-- ── Operations ──

ALTER TABLE "deliveries"
  ADD CONSTRAINT "deliveries_pickup_phone_format_check" CHECK ("pickup_contact_phone" IS NULL OR "pickup_contact_phone" ~ '^\+[1-9][0-9]{6,14}$'),
  -- DELIVERED means: when, to whom, confirmed by which administrator, with a proof or a controlled justification.
  ADD CONSTRAINT "deliveries_delivered_check" CHECK (
    (("status" = 'DELIVERED') = ("delivered_at" IS NOT NULL))
    AND ("delivered_at" IS NULL
         OR (btrim(COALESCE("recipient_name", '')) <> '' AND "delivery_confirmed_by_id" IS NOT NULL
             AND ("proof_file_id" IS NOT NULL OR btrim(COALESCE("proof_justification", '')) <> ''))));

CREATE TRIGGER "deliveries_write_once" BEFORE UPDATE ON "deliveries"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('order_id', 'delivered_at', 'recipient_name', 'delivery_confirmed_by_id', 'proof_file_id', 'proof_justification');

CREATE TRIGGER "deliveries_no_delete" BEFORE DELETE ON "deliveries"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "delivery_events"
  ADD CONSTRAINT "delivery_events_incident_check" CHECK (("status" = 'INCIDENT') = ("incident_type" IS NOT NULL));

CREATE TRIGGER "delivery_events_permanent" BEFORE UPDATE OR DELETE ON "delivery_events"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "claims"
  ADD CONSTRAINT "claims_reference_format_check" CHECK ("reference" ~ '^[A-Z]{3}-[0-9A-Z]{8,12}$'),
  ADD CONSTRAINT "claims_content_check" CHECK (btrim("reason") <> '' AND btrim("description") <> ''),
  ADD CONSTRAINT "claims_resolution_check" CHECK ("status" <> 'RESOLVED' OR btrim(COALESCE("resolution", '')) <> ''),
  ADD CONSTRAINT "claims_closure_check" CHECK (
    (("status" = 'CLOSED') = ("closed_at" IS NOT NULL))
    AND (("closed_at" IS NULL) = ("closed_by_id" IS NULL))
    AND ("closed_at" IS NULL OR btrim(COALESCE("closure_reason", '')) <> ''));

CREATE TRIGGER "claims_write_once" BEFORE UPDATE ON "claims"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('reference', 'order_id', 'customer_id', 'closed_at', 'closed_by_id');

CREATE TRIGGER "claims_no_delete" BEFORE DELETE ON "claims"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

-- ── Traceability ──

ALTER TABLE "documents"
  ADD CONSTRAINT "documents_reference_format_check" CHECK ("reference" ~ '^[A-Z]{3}-[0-9A-Z]{8,12}$'),
  -- One recipient only: the document is downloadable by that customer or that seller.
  ADD CONSTRAINT "documents_recipient_check" CHECK (num_nonnulls("customer_id", "seller_company_id") = 1),
  -- A document is about an order, a quote, a payment, a refund or a payout, so
  -- that its recipient can be checked against it. Only a seller statement may
  -- cover a period instead of one operation, and it goes to a seller.
  ADD CONSTRAINT "documents_source_check" CHECK (
    "type" = 'SELLER_STATEMENT'
    OR num_nonnulls("order_id", "quote_version_id", "payment_id", "refund_id", "payout_id") >= 1),
  ADD CONSTRAINT "documents_statement_recipient_check" CHECK ("type" <> 'SELLER_STATEMENT' OR "seller_company_id" IS NOT NULL);

CREATE TRIGGER "documents_recipient_guard" BEFORE INSERT ON "documents"
  FOR EACH ROW EXECUTE FUNCTION guard_document_recipient();

CREATE TRIGGER "documents_permanent" BEFORE UPDATE OR DELETE ON "documents"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_type_check" CHECK (btrim("type") <> ''),
  ADD CONSTRAINT "notifications_params_check" CHECK (jsonb_typeof("params") = 'object');

-- The unread counter of a user.
CREATE INDEX "notifications_unread_idx" ON "notifications" ("recipient_id") WHERE "read_at" IS NULL;

CREATE TRIGGER "notifications_write_once" BEFORE UPDATE ON "notifications"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('recipient_id', 'type', 'params', 'frozen:dedupe_key', 'read_at');

ALTER TABLE "status_transitions"
  ADD CONSTRAINT "status_transitions_status_check" CHECK (btrim("to_status") <> ''),
  ADD CONSTRAINT "status_transitions_change_check" CHECK ("from_status" IS DISTINCT FROM "to_status");

CREATE TRIGGER "status_transitions_permanent" BEFORE UPDATE OR DELETE ON "status_transitions"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_action_check" CHECK (btrim("action") <> '' AND btrim("entity_type") <> '' AND btrim("entity_id") <> ''),
  ADD CONSTRAINT "audit_logs_metadata_check" CHECK (jsonb_typeof("metadata") = 'object');

CREATE TRIGGER "audit_logs_permanent" BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();
