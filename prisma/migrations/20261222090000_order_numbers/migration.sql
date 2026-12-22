-- Order numbers (22 December 2026): country, running number, brand, e.g. DJ00001TO.
--
-- Additive: no order is changed. Those created before keep their reference
-- (CMD-7K3M9Q2X), which their documents and messages already carry.

-- The last number given. One row, created by the first order. A table rather
-- than a sequence: an order that fails gives its number back, and the backup
-- copies the counter with the other tables.
CREATE TABLE "order_number_counters" (
    "id" TEXT NOT NULL,
    "last_number" INTEGER NOT NULL,

    CONSTRAINT "order_number_counters_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "order_number_counters"
  ADD CONSTRAINT "order_number_counters_single_check" CHECK ("id" = 'orders'),
  ADD CONSTRAINT "order_number_counters_positive_check" CHECK ("last_number" > 0);

ALTER TABLE "orders"
  DROP CONSTRAINT "orders_reference_format_check",
  ADD CONSTRAINT "orders_reference_format_check" CHECK (
    "reference" ~ '^[A-Z]{3}-[0-9A-Z]{8,12}$' OR "reference" ~ '^[A-Z]{2}[0-9]{5,}[A-Z]{2}$');

-- A running number is used once, whatever the country and the brand around it.
CREATE UNIQUE INDEX "orders_running_number_key"
  ON "orders" ((substring("reference" from '^[A-Z]{2}([0-9]{5,})[A-Z]{2}$')::integer))
  WHERE "reference" ~ '^[A-Z]{2}[0-9]{5,}[A-Z]{2}$';
