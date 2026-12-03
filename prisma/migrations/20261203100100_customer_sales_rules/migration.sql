-- Lots 13 and 14 — rules of the customer requests, of the quote versions, of
-- the reservations and of the orders.
--
-- Same conventions as 20261119070100_integrity_rules, whose trigger functions
-- are reused here. Additive: no row is created, changed or deleted.

-- ─────────────────────────────────────────────────────────────
-- Customer requests (lot 13)
-- ─────────────────────────────────────────────────────────────

ALTER TABLE "customer_requests"
  ADD CONSTRAINT "customer_requests_reference_format_check" CHECK ("reference" ~ '^[A-Z]{3}-[0-9A-Z]{8,12}$'),
  -- A visit request says when the customer is available; the other requests do not.
  ADD CONSTRAINT "customer_requests_preferred_slots_check" CHECK (
    (("kind" = 'VISIT') = ("preferred_slots" IS NOT NULL))
    AND ("preferred_slots" IS NULL OR (btrim("preferred_slots") <> '' AND char_length("preferred_slots") <= 1000)));

-- Who asked, about what, and how, never changes.
CREATE TRIGGER "customer_requests_write_once" BEFORE UPDATE ON "customer_requests"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('frozen:reference', 'frozen:customer_id', 'frozen:vehicle_id', 'frozen:seller_company_id', 'frozen:kind', 'frozen:preferred_slots');

CREATE TRIGGER "customer_requests_final_status" BEFORE UPDATE OF "status" ON "customer_requests"
  FOR EACH ROW EXECUTE FUNCTION reject_leaving_status('CLOSED');

CREATE TRIGGER "customer_requests_no_delete" BEFORE DELETE ON "customer_requests"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

ALTER TABLE "request_messages"
  ADD CONSTRAINT "request_messages_body_check" CHECK (btrim("body") <> '' AND char_length("body") <= 4000);

-- An exchange is history: it is never changed nor removed.
CREATE TRIGGER "request_messages_permanent" BEFORE UPDATE OR DELETE ON "request_messages"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

-- A message of the customer is written by the customer of the request; a
-- message of the team, by an administrator. A message about a quote version
-- is about a version of the quote of that request.
CREATE FUNCTION guard_request_message() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.from_customer THEN
    IF NOT EXISTS (SELECT 1 FROM customer_requests WHERE id = NEW.request_id AND customer_id = NEW.author_id) THEN
      RAISE EXCEPTION 'message of request % violates constraint "request_messages_author": only its customer writes as the customer', NEW.request_id
        USING ERRCODE = 'check_violation', TABLE = 'request_messages', CONSTRAINT = 'request_messages_author';
    END IF;
  ELSIF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.author_id AND role = 'ADMIN') THEN
    RAISE EXCEPTION 'message of request % violates constraint "request_messages_author": only an administrator writes for the team', NEW.request_id
      USING ERRCODE = 'check_violation', TABLE = 'request_messages', CONSTRAINT = 'request_messages_author';
  END IF;

  IF NEW.quote_version_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM quote_versions v JOIN quotes q ON q.id = v.quote_id
    WHERE v.id = NEW.quote_version_id AND q.request_id = NEW.request_id
  ) THEN
    RAISE EXCEPTION 'message of request % violates constraint "request_messages_quote_version": the version belongs to another request', NEW.request_id
      USING ERRCODE = 'check_violation', TABLE = 'request_messages', CONSTRAINT = 'request_messages_quote_version';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "request_messages_guard" BEFORE INSERT ON "request_messages"
  FOR EACH ROW EXECUTE FUNCTION guard_request_message();

-- ─────────────────────────────────────────────────────────────
-- Quote versions (lot 13)
-- ─────────────────────────────────────────────────────────────

-- An answered, expired or replaced version stays as it ended.
CREATE TRIGGER "quote_versions_final_status" BEFORE UPDATE OF "status" ON "quote_versions"
  FOR EACH ROW EXECUTE FUNCTION reject_leaving_status('ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN');

-- ─────────────────────────────────────────────────────────────
-- Reservations and orders (lot 14, decision BD-05)
-- ─────────────────────────────────────────────────────────────

-- A hold that ended (converted, expired or cancelled) never starts again: a
-- new hold is a new row, checked again against every other holder.
CREATE TRIGGER "reservations_final_status" BEFORE UPDATE OF "status" ON "reservations"
  FOR EACH ROW EXECUTE FUNCTION reject_leaving_status('CONVERTED', 'EXPIRED', 'CANCELLED');

-- The states of an order and their order (COM-07). Payment and delivery have
-- their own states: this is the commercial state only. DELIVERED and
-- CANCELLED are final; a cancelled order never holds its unit again.
CREATE FUNCTION guard_order_transition() RETURNS trigger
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
    ('IN_DELIVERY', 'DELIVERED')
  ) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'order % from % to % violates constraint "orders_status_transition": this change of state is not allowed', OLD.reference, OLD.status, NEW.status
    USING ERRCODE = 'check_violation', TABLE = 'orders', COLUMN = 'status', CONSTRAINT = 'orders_status_transition';
END
$$;

CREATE TRIGGER "orders_status_guard" BEFORE UPDATE OF "status" ON "orders"
  FOR EACH ROW EXECUTE FUNCTION guard_order_transition();
