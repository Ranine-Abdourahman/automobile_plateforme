-- Pickup, transport and delivery (lot 18, decision BD-04 of 5 December 2026).
-- The team records every step; the seller only confirms that the unit is
-- available and ready. No import steps at launch.

-- AlterTable
ALTER TABLE "deliveries" ADD COLUMN     "seller_ready_at" TIMESTAMPTZ(6),
ADD COLUMN     "seller_ready_by_id" UUID;

-- AlterTable
ALTER TABLE "delivery_events" ADD COLUMN     "attachment_file_id" UUID;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_seller_ready_by_id_fkey" FOREIGN KEY ("seller_ready_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_attachment_file_id_fkey" FOREIGN KEY ("attachment_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The seller's confirmation has its author and its date, and is kept as given.
ALTER TABLE "deliveries"
  ADD CONSTRAINT "deliveries_seller_ready_check" CHECK (("seller_ready_at" IS NULL) = ("seller_ready_by_id" IS NULL));

CREATE TRIGGER "deliveries_seller_ready_once" BEFORE UPDATE ON "deliveries"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('seller_ready_at', 'seller_ready_by_id');

-- A delivered unit stays delivered: a later problem is a claim (lot 19).
CREATE TRIGGER "deliveries_final_status" BEFORE UPDATE OF "status" ON "deliveries"
  FOR EACH ROW EXECUTE FUNCTION reject_leaving_status('DELIVERED');

-- No hand-over without a confirmed payment (LIV-08). BD-04 allows no
-- exception at launch: the customer pays the whole total before delivery.
CREATE FUNCTION guard_delivery_paid() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status = 'DELIVERED' AND NOT EXISTS (
    SELECT 1 FROM payments p WHERE p.order_id = NEW.order_id AND p.status = 'CONFIRMED'
  ) THEN
    RAISE EXCEPTION 'delivery of order % violates constraint "deliveries_paid_before_handover": the order has no confirmed payment', NEW.order_id
      USING ERRCODE = 'check_violation', TABLE = 'deliveries', CONSTRAINT = 'deliveries_paid_before_handover';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER "deliveries_paid_guard" AFTER INSERT OR UPDATE OF "status" ON "deliveries"
  FOR EACH ROW EXECUTE FUNCTION guard_delivery_paid();
