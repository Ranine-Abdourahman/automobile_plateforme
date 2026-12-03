
-- CreateEnum
CREATE TYPE "customer_request_kind" AS ENUM ('INFORMATION', 'QUOTE', 'VISIT');

-- CreateEnum
CREATE TYPE "customer_request_status" AS ENUM ('OPEN', 'ANSWERED', 'CLOSED');

-- AlterTable
ALTER TABLE "quotes" ADD COLUMN     "request_id" UUID;

-- CreateTable
CREATE TABLE "customer_requests" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "kind" "customer_request_kind" NOT NULL,
    "status" "customer_request_status" NOT NULL DEFAULT 'OPEN',
    "preferred_slots" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "request_messages" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "from_customer" BOOLEAN NOT NULL,
    "body" TEXT NOT NULL,
    "quote_version_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "request_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_requests_reference_key" ON "customer_requests"("reference");

-- CreateIndex
CREATE INDEX "customer_requests_customer_id_idx" ON "customer_requests"("customer_id");

-- CreateIndex
CREATE INDEX "customer_requests_vehicle_id_idx" ON "customer_requests"("vehicle_id");

-- CreateIndex
CREATE INDEX "customer_requests_status_idx" ON "customer_requests"("status");

-- CreateIndex
CREATE UNIQUE INDEX "customer_requests_id_customer_id_vehicle_id_key" ON "customer_requests"("id", "customer_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "request_messages_request_id_idx" ON "request_messages"("request_id");

-- CreateIndex
CREATE INDEX "request_messages_quote_version_id_idx" ON "request_messages"("quote_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_request_id_key" ON "quotes"("request_id");

-- AddForeignKey
ALTER TABLE "customer_requests" ADD CONSTRAINT "customer_requests_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_requests" ADD CONSTRAINT "customer_requests_vehicle_id_seller_company_id_fkey" FOREIGN KEY ("vehicle_id", "seller_company_id") REFERENCES "vehicles"("id", "seller_company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "request_messages" ADD CONSTRAINT "request_messages_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "customer_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "request_messages" ADD CONSTRAINT "request_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "request_messages" ADD CONSTRAINT "request_messages_quote_version_id_fkey" FOREIGN KEY ("quote_version_id") REFERENCES "quote_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_request_id_customer_id_vehicle_id_fkey" FOREIGN KEY ("request_id", "customer_id", "vehicle_id") REFERENCES "customer_requests"("id", "customer_id", "vehicle_id") ON DELETE RESTRICT ON UPDATE CASCADE;

