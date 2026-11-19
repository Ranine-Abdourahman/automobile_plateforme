-- Lot 03 — business tables, generated from prisma/schema.prisma.
-- Tables, plain unique indexes and foreign keys only. The rules Prisma cannot
-- express (CHECK constraints, partial unique indexes, triggers) are in the next
-- migration, 20261119070100_integrity_rules.

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('CUSTOMER', 'SELLER', 'ADMIN');

-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "seller_application_status" AS ENUM ('RECEIVED', 'IN_REVIEW', 'INFO_REQUESTED', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "seller_invitation_status" AS ENUM ('SENT', 'CONSUMED', 'REVOKED');

-- CreateEnum
CREATE TYPE "otp_purpose" AS ENUM ('SELLER_INVITATION', 'EMAIL_VERIFICATION');

-- CreateEnum
CREATE TYPE "seller_company_status" AS ENUM ('REGISTRATION_IN_PROGRESS', 'PENDING_VALIDATION', 'CHANGES_REQUESTED', 'ACTIVE', 'SUSPENDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "payout_details_status" AS ENUM ('PENDING_VALIDATION', 'VALIDATED', 'REJECTED', 'REPLACED');

-- CreateEnum
CREATE TYPE "vehicle_identifier_type" AS ENUM ('VIN', 'SERIAL_NUMBER');

-- CreateEnum
CREATE TYPE "attribute_data_type" AS ENUM ('TEXT', 'INTEGER', 'DECIMAL', 'BOOLEAN', 'OPTION');

-- CreateEnum
CREATE TYPE "publication_status" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'HIDDEN', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "commercial_status" AS ENUM ('AVAILABLE', 'RESERVED', 'SOLD');

-- CreateEnum
CREATE TYPE "vehicle_condition" AS ENUM ('NEW', 'USED');

-- CreateEnum
CREATE TYPE "listing_revision_status" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'CHANGES_REQUESTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "listing_media_kind" AS ENUM ('PHOTO', 'INSPECTION_REPORT');

-- CreateEnum
CREATE TYPE "moderation_outcome" AS ENUM ('APPROVED', 'CHANGES_REQUESTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "quote_version_status" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "reservation_status" AS ENUM ('ACTIVE', 'CONVERTED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('AWAITING_CONFIRMATION', 'AWAITING_PAYMENT', 'CONFIRMED', 'PREPARING', 'IN_DELIVERY', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

-- CreateEnum
CREATE TYPE "refund_status" AS ENUM ('REQUESTED', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'EXECUTED');

-- CreateEnum
CREATE TYPE "commission_rounding" AS ENUM ('HALF_UP', 'HALF_EVEN', 'UP', 'DOWN');

-- CreateEnum
CREATE TYPE "ledger_entry_type" AS ENUM ('SALE', 'COMMISSION', 'REFUND', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "payout_status" AS ENUM ('NOT_ELIGIBLE', 'ELIGIBLE', 'HELD_FOR_REVIEW', 'APPROVED', 'IN_PROGRESS', 'EXECUTED', 'FAILED');

-- CreateEnum
CREATE TYPE "delivery_status" AS ENUM ('TO_COLLECT', 'COLLECTED', 'IN_TRANSIT', 'ARRIVED', 'DELIVERY_SCHEDULED', 'DELIVERED', 'INCIDENT');

-- CreateEnum
CREATE TYPE "delivery_incident_type" AS ENUM ('CUSTOMER_ABSENT', 'DELAY', 'TRANSPORT_INTERRUPTED', 'DAMAGE', 'NON_CONFORMING_VEHICLE', 'DELIVERY_REFUSED');

-- CreateEnum
CREATE TYPE "claim_status" AS ENUM ('OPEN', 'IN_REVIEW', 'AWAITING_REPLY', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "document_type" AS ENUM ('QUOTE', 'ORDER_CONFIRMATION', 'PAYMENT_RECEIPT', 'INVOICE', 'CREDIT_NOTE', 'REFUND_RECEIPT', 'DELIVERY_NOTE', 'SELLER_STATEMENT');

-- CreateEnum
CREATE TYPE "transition_entity_type" AS ENUM ('USER', 'SELLER_APPLICATION', 'SELLER_INVITATION', 'SELLER_COMPANY', 'PAYOUT_DETAILS', 'VEHICLE_PUBLICATION', 'VEHICLE_COMMERCIAL', 'LISTING_REVISION', 'QUOTE_VERSION', 'RESERVATION', 'ORDER', 'PAYMENT', 'REFUND', 'PAYOUT', 'CLAIM');

-- CreateTable
CREATE TABLE "currencies" (
    "code" CHAR(3) NOT NULL,
    "minor_unit_digits" SMALLINT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "currencies_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "payment_methods" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "labels" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "user_role" NOT NULL,
    "status" "user_status" NOT NULL DEFAULT 'ACTIVE',
    "full_name" TEXT NOT NULL,
    "phone" TEXT,
    "locale" TEXT,
    "email_verified_at" TIMESTAMPTZ(6),
    "seller_company_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_profiles" (
    "user_id" UUID NOT NULL,
    "user_role" "user_role" NOT NULL DEFAULT 'CUSTOMER',
    "billing_name" TEXT,
    "billing_address" TEXT,
    "billing_city" TEXT,
    "billing_country_code" CHAR(2),
    "delivery_address" TEXT,
    "delivery_city" TEXT,
    "delivery_country_code" CHAR(2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "seller_applications" (
    "id" UUID NOT NULL,
    "company_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "status" "seller_application_status" NOT NULL DEFAULT 'RECEIVED',
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_invitations" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "status" "seller_invitation_status" NOT NULL DEFAULT 'SENT',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "otp_challenges" (
    "id" UUID NOT NULL,
    "purpose" "otp_purpose" NOT NULL,
    "invitation_id" UUID,
    "user_id" UUID,
    "email" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "invalidated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_companies" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "status" "seller_company_status" NOT NULL DEFAULT 'REGISTRATION_IN_PROGRESS',
    "legal_name" TEXT NOT NULL,
    "trade_name" TEXT,
    "country_code" CHAR(2),
    "address" TEXT,
    "city" TEXT,
    "representative_name" TEXT,
    "representative_title" TEXT,
    "phone" TEXT,
    "contact_email" TEXT NOT NULL,
    "activity_description" TEXT,
    "submitted_at" TIMESTAMPTZ(6),
    "activated_at" TIMESTAMPTZ(6),
    "activated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_payout_details" (
    "id" UUID NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "status" "payout_details_status" NOT NULL DEFAULT 'PENDING_VALIDATION',
    "account_holder_name" TEXT NOT NULL,
    "institution_name" TEXT NOT NULL,
    "account_identifier" TEXT NOT NULL,
    "additional_details" TEXT,
    "validated_by_id" UUID,
    "validated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_payout_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stored_files" (
    "id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "byte_size" BIGINT NOT NULL,
    "original_name" TEXT,
    "uploaded_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stored_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_categories" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "labels" JSONB NOT NULL,
    "identifier_type" "vehicle_identifier_type" NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attribute_definitions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "labels" JSONB NOT NULL,
    "data_type" "attribute_data_type" NOT NULL,
    "unit" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attribute_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attribute_options" (
    "id" UUID NOT NULL,
    "attribute_definition_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "labels" JSONB NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attribute_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category_attributes" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "attribute_definition_id" UUID NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "is_filterable" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "identifier_type" "vehicle_identifier_type" NOT NULL,
    "identifier" TEXT,
    "publication_status" "publication_status" NOT NULL DEFAULT 'DRAFT',
    "commercial_status" "commercial_status" NOT NULL DEFAULT 'AVAILABLE',
    "current_revision_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listing_revisions" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "status" "listing_revision_status" NOT NULL DEFAULT 'DRAFT',
    "seller_reference" TEXT,
    "brand" TEXT,
    "model" TEXT,
    "model_year" SMALLINT,
    "condition" "vehicle_condition",
    "description" TEXT,
    "known_defects" TEXT,
    "price_amount_minor" BIGINT,
    "currency_code" CHAR(3),
    "location_city" TEXT,
    "location_country_code" CHAR(2),
    "submitted_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listing_attribute_values" (
    "id" UUID NOT NULL,
    "listing_revision_id" UUID NOT NULL,
    "attribute_definition_id" UUID NOT NULL,
    "data_type" "attribute_data_type" NOT NULL,
    "value_text" TEXT,
    "value_integer" BIGINT,
    "value_decimal" DECIMAL(18,4),
    "value_boolean" BOOLEAN,
    "option_id" UUID,

    CONSTRAINT "listing_attribute_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listing_media" (
    "id" UUID NOT NULL,
    "listing_revision_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "kind" "listing_media_kind" NOT NULL DEFAULT 'PHOTO',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_decisions" (
    "id" UUID NOT NULL,
    "listing_revision_id" UUID NOT NULL,
    "outcome" "moderation_outcome" NOT NULL,
    "reason" TEXT,
    "reviewer_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotes" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_versions" (
    "id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "status" "quote_version_status" NOT NULL DEFAULT 'DRAFT',
    "currency_code" CHAR(3) NOT NULL,
    "vehicle_price_amount_minor" BIGINT NOT NULL,
    "discount_amount_minor" BIGINT NOT NULL DEFAULT 0,
    "valid_until" TIMESTAMPTZ(6),
    "payment_terms" TEXT,
    "delivery_terms" TEXT,
    "created_by_id" UUID NOT NULL,
    "sent_at" TIMESTAMPTZ(6),
    "accepted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_version_fees" (
    "id" UUID NOT NULL,
    "quote_version_id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "label" TEXT NOT NULL,
    "amount_minor" BIGINT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_version_fees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservations" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "status" "reservation_status" NOT NULL DEFAULT 'ACTIVE',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "listing_revision_id" UUID NOT NULL,
    "reservation_id" UUID,
    "quote_id" UUID,
    "quote_version_id" UUID,
    "status" "order_status" NOT NULL DEFAULT 'AWAITING_CONFIRMATION',
    "currency_code" CHAR(3) NOT NULL,
    "vehicle_price_amount_minor" BIGINT NOT NULL,
    "discount_amount_minor" BIGINT NOT NULL DEFAULT 0,
    "vehicle_snapshot" JSONB NOT NULL,
    "seller_snapshot" JSONB NOT NULL,
    "customer_snapshot" JSONB NOT NULL,
    "terms_snapshot" JSONB NOT NULL,
    "terms_accepted_at" TIMESTAMPTZ(6) NOT NULL,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_fees" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "label" TEXT NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_fees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "order_id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "payment_method_id" UUID NOT NULL,
    "status" "payment_status" NOT NULL DEFAULT 'PENDING',
    "external_reference" TEXT,
    "idempotency_key" TEXT,
    "proof_file_id" UUID,
    "recorded_by_id" UUID NOT NULL,
    "confirmed_by_id" UUID,
    "confirmed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "payment_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "status" "refund_status" NOT NULL DEFAULT 'REQUESTED',
    "reason" TEXT NOT NULL,
    "claim_id" UUID,
    "idempotency_key" TEXT,
    "requested_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "executed_by_id" UUID,
    "executed_at" TIMESTAMPTZ(6),
    "execution_reference" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_rules" (
    "id" UUID NOT NULL,
    "seller_company_id" UUID,
    "rate_percent" DECIMAL(7,4) NOT NULL,
    "applies_after_discount" BOOLEAN NOT NULL,
    "includes_fees" BOOLEAN NOT NULL,
    "rounding_mode" "commission_rounding" NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_snapshots" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "commission_rule_id" UUID NOT NULL,
    "rate_percent" DECIMAL(7,4) NOT NULL,
    "applies_after_discount" BOOLEAN NOT NULL,
    "includes_fees" BOOLEAN NOT NULL,
    "rounding_mode" "commission_rounding" NOT NULL,
    "base_amount_minor" BIGINT NOT NULL,
    "commission_amount_minor" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_ledger_entries" (
    "id" UUID NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "entry_type" "ledger_entry_type" NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "order_id" UUID,
    "commission_snapshot_id" UUID,
    "refund_id" UUID,
    "description" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payouts" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "status" "payout_status" NOT NULL DEFAULT 'NOT_ELIGIBLE',
    "payout_details_id" UUID,
    "idempotency_key" TEXT,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "executed_by_id" UUID,
    "executed_at" TIMESTAMPTZ(6),
    "execution_reference" TEXT,
    "executed_amount_minor" BIGINT,
    "proof_file_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payout_allocations" (
    "id" UUID NOT NULL,
    "payout_id" UUID NOT NULL,
    "ledger_entry_id" UUID NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "released_at" TIMESTAMPTZ(6),
    "release_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payout_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliveries" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "status" "delivery_status" NOT NULL DEFAULT 'TO_COLLECT',
    "pickup_address" TEXT,
    "pickup_contact_name" TEXT,
    "pickup_contact_phone" TEXT,
    "pickup_scheduled_at" TIMESTAMPTZ(6),
    "pickup_conditions" TEXT,
    "destination_address" TEXT,
    "estimated_delivery_at" TIMESTAMPTZ(6),
    "scheduled_delivery_at" TIMESTAMPTZ(6),
    "delivered_at" TIMESTAMPTZ(6),
    "recipient_name" TEXT,
    "delivery_reserves" TEXT,
    "proof_file_id" UUID,
    "proof_justification" TEXT,
    "delivery_confirmed_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_events" (
    "id" UUID NOT NULL,
    "delivery_id" UUID NOT NULL,
    "status" "delivery_status" NOT NULL,
    "incident_type" "delivery_incident_type",
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "estimated_delivery_at" TIMESTAMPTZ(6),
    "note" TEXT,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claims" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "order_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "status" "claim_status" NOT NULL DEFAULT 'OPEN',
    "reason" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "resolution" TEXT,
    "closure_reason" TEXT,
    "closed_at" TIMESTAMPTZ(6),
    "closed_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "type" "document_type" NOT NULL,
    "file_id" UUID NOT NULL,
    "customer_id" UUID,
    "seller_company_id" UUID,
    "order_id" UUID,
    "quote_version_id" UUID,
    "payment_id" UUID,
    "refund_id" UUID,
    "payout_id" UUID,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "dedupe_key" TEXT,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "status_transitions" (
    "id" UUID NOT NULL,
    "entity_type" "transition_entity_type" NOT NULL,
    "entity_id" UUID NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "actor_id" UUID,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "status_transitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_methods_code_key" ON "payment_methods"("code");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_seller_company_id_idx" ON "users"("seller_company_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_id_role_key" ON "users"("id", "role");

-- CreateIndex
CREATE UNIQUE INDEX "customer_profiles_user_id_user_role_key" ON "customer_profiles"("user_id", "user_role");

-- CreateIndex
CREATE INDEX "seller_applications_email_idx" ON "seller_applications"("email");

-- CreateIndex
CREATE INDEX "seller_applications_status_created_at_idx" ON "seller_applications"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "seller_invitations_token_hash_key" ON "seller_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "seller_invitations_application_id_idx" ON "seller_invitations"("application_id");

-- CreateIndex
CREATE INDEX "otp_challenges_invitation_id_idx" ON "otp_challenges"("invitation_id");

-- CreateIndex
CREATE INDEX "otp_challenges_user_id_idx" ON "otp_challenges"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "seller_companies_application_id_key" ON "seller_companies"("application_id");

-- CreateIndex
CREATE INDEX "seller_companies_status_idx" ON "seller_companies"("status");

-- CreateIndex
CREATE INDEX "seller_payout_details_seller_company_id_idx" ON "seller_payout_details"("seller_company_id");

-- CreateIndex
CREATE UNIQUE INDEX "seller_payout_details_id_seller_company_id_key" ON "seller_payout_details"("id", "seller_company_id");

-- CreateIndex
CREATE UNIQUE INDEX "stored_files_storage_key_key" ON "stored_files"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_categories_code_key" ON "vehicle_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "attribute_definitions_code_key" ON "attribute_definitions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "attribute_definitions_id_data_type_key" ON "attribute_definitions"("id", "data_type");

-- CreateIndex
CREATE UNIQUE INDEX "attribute_options_attribute_definition_id_code_key" ON "attribute_options"("attribute_definition_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "attribute_options_id_attribute_definition_id_key" ON "attribute_options"("id", "attribute_definition_id");

-- CreateIndex
CREATE INDEX "category_attributes_attribute_definition_id_idx" ON "category_attributes"("attribute_definition_id");

-- CreateIndex
CREATE UNIQUE INDEX "category_attributes_category_id_attribute_definition_id_key" ON "category_attributes"("category_id", "attribute_definition_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_reference_key" ON "vehicles"("reference");

-- CreateIndex
CREATE INDEX "vehicles_seller_company_id_publication_status_idx" ON "vehicles"("seller_company_id", "publication_status");

-- CreateIndex
CREATE INDEX "vehicles_category_id_idx" ON "vehicles"("category_id");

-- CreateIndex
CREATE INDEX "vehicles_identifier_idx" ON "vehicles"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_id_seller_company_id_key" ON "vehicles"("id", "seller_company_id");

-- CreateIndex
CREATE UNIQUE INDEX "listing_revisions_vehicle_id_revision_number_key" ON "listing_revisions"("vehicle_id", "revision_number");

-- CreateIndex
CREATE UNIQUE INDEX "listing_revisions_id_vehicle_id_key" ON "listing_revisions"("id", "vehicle_id");

-- CreateIndex
CREATE INDEX "listing_attribute_values_attribute_definition_id_idx" ON "listing_attribute_values"("attribute_definition_id");

-- CreateIndex
CREATE UNIQUE INDEX "listing_attribute_values_revision_attribute_key" ON "listing_attribute_values"("listing_revision_id", "attribute_definition_id");

-- CreateIndex
CREATE UNIQUE INDEX "listing_media_listing_revision_id_file_id_key" ON "listing_media"("listing_revision_id", "file_id");

-- CreateIndex
CREATE UNIQUE INDEX "moderation_decisions_listing_revision_id_key" ON "moderation_decisions"("listing_revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_reference_key" ON "quotes"("reference");

-- CreateIndex
CREATE INDEX "quotes_customer_id_idx" ON "quotes"("customer_id");

-- CreateIndex
CREATE INDEX "quotes_vehicle_id_idx" ON "quotes"("vehicle_id");

-- CreateIndex
CREATE INDEX "quotes_seller_company_id_idx" ON "quotes"("seller_company_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_id_customer_id_vehicle_id_key" ON "quotes"("id", "customer_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "quote_versions_quote_id_version_number_key" ON "quote_versions"("quote_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "quote_versions_id_currency_code_key" ON "quote_versions"("id", "currency_code");

-- CreateIndex
CREATE UNIQUE INDEX "quote_versions_id_quote_id_currency_code_key" ON "quote_versions"("id", "quote_id", "currency_code");

-- CreateIndex
CREATE INDEX "quote_version_fees_quote_version_id_idx" ON "quote_version_fees"("quote_version_id");

-- CreateIndex
CREATE INDEX "reservations_vehicle_id_idx" ON "reservations"("vehicle_id");

-- CreateIndex
CREATE INDEX "reservations_customer_id_idx" ON "reservations"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "reservations_id_vehicle_id_customer_id_key" ON "reservations"("id", "vehicle_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_reference_key" ON "orders"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "orders_quote_version_id_key" ON "orders"("quote_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_idempotency_key_key" ON "orders"("idempotency_key");

-- CreateIndex
CREATE INDEX "orders_customer_id_idx" ON "orders"("customer_id");

-- CreateIndex
CREATE INDEX "orders_seller_company_id_idx" ON "orders"("seller_company_id");

-- CreateIndex
CREATE INDEX "orders_vehicle_id_idx" ON "orders"("vehicle_id");

-- CreateIndex
CREATE INDEX "orders_status_idx" ON "orders"("status");

-- CreateIndex
CREATE UNIQUE INDEX "orders_id_currency_code_key" ON "orders"("id", "currency_code");

-- CreateIndex
CREATE UNIQUE INDEX "orders_id_seller_company_id_currency_code_key" ON "orders"("id", "seller_company_id", "currency_code");

-- CreateIndex
CREATE UNIQUE INDEX "orders_id_customer_id_key" ON "orders"("id", "customer_id");

-- CreateIndex
CREATE INDEX "order_fees_order_id_idx" ON "order_fees"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_reference_key" ON "payments"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "payments_idempotency_key_key" ON "payments"("idempotency_key");

-- CreateIndex
CREATE INDEX "payments_order_id_idx" ON "payments"("order_id");

-- CreateIndex
CREATE INDEX "payments_status_idx" ON "payments"("status");

-- CreateIndex
CREATE UNIQUE INDEX "payments_id_order_id_currency_code_key" ON "payments"("id", "order_id", "currency_code");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_reference_key" ON "refunds"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_idempotency_key_key" ON "refunds"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_execution_reference_key" ON "refunds"("execution_reference");

-- CreateIndex
CREATE INDEX "refunds_payment_id_idx" ON "refunds"("payment_id");

-- CreateIndex
CREATE INDEX "refunds_order_id_idx" ON "refunds"("order_id");

-- CreateIndex
CREATE INDEX "refunds_status_idx" ON "refunds"("status");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_id_order_id_key" ON "refunds"("id", "order_id");

-- CreateIndex
CREATE INDEX "commission_rules_seller_company_id_effective_from_idx" ON "commission_rules"("seller_company_id", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "commission_snapshots_order_id_key" ON "commission_snapshots"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "commission_snapshots_id_order_id_key" ON "commission_snapshots"("id", "order_id");

-- CreateIndex
CREATE INDEX "seller_ledger_entries_seller_company_id_created_at_idx" ON "seller_ledger_entries"("seller_company_id", "created_at");

-- CreateIndex
CREATE INDEX "seller_ledger_entries_order_id_idx" ON "seller_ledger_entries"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "seller_ledger_entries_id_seller_company_id_currency_code_key" ON "seller_ledger_entries"("id", "seller_company_id", "currency_code");

-- CreateIndex
CREATE UNIQUE INDEX "payouts_reference_key" ON "payouts"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "payouts_idempotency_key_key" ON "payouts"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "payouts_execution_reference_key" ON "payouts"("execution_reference");

-- CreateIndex
CREATE INDEX "payouts_seller_company_id_status_idx" ON "payouts"("seller_company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payouts_id_seller_company_id_currency_code_key" ON "payouts"("id", "seller_company_id", "currency_code");

-- CreateIndex
CREATE INDEX "payout_allocations_payout_id_idx" ON "payout_allocations"("payout_id");

-- CreateIndex
CREATE INDEX "payout_allocations_ledger_entry_id_idx" ON "payout_allocations"("ledger_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "deliveries_order_id_key" ON "deliveries"("order_id");

-- CreateIndex
CREATE INDEX "deliveries_status_idx" ON "deliveries"("status");

-- CreateIndex
CREATE INDEX "delivery_events_delivery_id_occurred_at_idx" ON "delivery_events"("delivery_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "claims_reference_key" ON "claims"("reference");

-- CreateIndex
CREATE INDEX "claims_order_id_idx" ON "claims"("order_id");

-- CreateIndex
CREATE INDEX "claims_status_idx" ON "claims"("status");

-- CreateIndex
CREATE UNIQUE INDEX "claims_id_order_id_key" ON "claims"("id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "documents_reference_key" ON "documents"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "documents_file_id_key" ON "documents"("file_id");

-- CreateIndex
CREATE INDEX "documents_customer_id_idx" ON "documents"("customer_id");

-- CreateIndex
CREATE INDEX "documents_seller_company_id_idx" ON "documents"("seller_company_id");

-- CreateIndex
CREATE INDEX "documents_order_id_idx" ON "documents"("order_id");

-- CreateIndex
CREATE INDEX "notifications_recipient_id_created_at_idx" ON "notifications"("recipient_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_recipient_id_dedupe_key_key" ON "notifications"("recipient_id", "dedupe_key");

-- CreateIndex
CREATE INDEX "status_transitions_entity_type_entity_id_created_at_idx" ON "status_transitions"("entity_type", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_idx" ON "audit_logs"("actor_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- AddForeignKey
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_seller_company_id_fkey" FOREIGN KEY ("seller_company_id") REFERENCES "seller_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_user_id_user_role_fkey" FOREIGN KEY ("user_id", "user_role") REFERENCES "users"("id", "role") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_applications" ADD CONSTRAINT "seller_applications_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_invitations" ADD CONSTRAINT "seller_invitations_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "seller_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_invitations" ADD CONSTRAINT "seller_invitations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_invitations" ADD CONSTRAINT "seller_invitations_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "otp_challenges" ADD CONSTRAINT "otp_challenges_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "seller_invitations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "otp_challenges" ADD CONSTRAINT "otp_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_companies" ADD CONSTRAINT "seller_companies_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "seller_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_companies" ADD CONSTRAINT "seller_companies_activated_by_id_fkey" FOREIGN KEY ("activated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_payout_details" ADD CONSTRAINT "seller_payout_details_seller_company_id_fkey" FOREIGN KEY ("seller_company_id") REFERENCES "seller_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_payout_details" ADD CONSTRAINT "seller_payout_details_validated_by_id_fkey" FOREIGN KEY ("validated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attribute_options" ADD CONSTRAINT "attribute_options_attribute_definition_id_fkey" FOREIGN KEY ("attribute_definition_id") REFERENCES "attribute_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category_attributes" ADD CONSTRAINT "category_attributes_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "vehicle_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category_attributes" ADD CONSTRAINT "category_attributes_attribute_definition_id_fkey" FOREIGN KEY ("attribute_definition_id") REFERENCES "attribute_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_seller_company_id_fkey" FOREIGN KEY ("seller_company_id") REFERENCES "seller_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "vehicle_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_current_revision_id_id_fkey" FOREIGN KEY ("current_revision_id", "id") REFERENCES "listing_revisions"("id", "vehicle_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_revisions" ADD CONSTRAINT "listing_revisions_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_revisions" ADD CONSTRAINT "listing_revisions_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_revisions" ADD CONSTRAINT "listing_revisions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_attribute_values" ADD CONSTRAINT "listing_attribute_values_listing_revision_id_fkey" FOREIGN KEY ("listing_revision_id") REFERENCES "listing_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_attribute_values" ADD CONSTRAINT "listing_attribute_values_attribute_type_fkey" FOREIGN KEY ("attribute_definition_id", "data_type") REFERENCES "attribute_definitions"("id", "data_type") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_attribute_values" ADD CONSTRAINT "listing_attribute_values_option_attribute_fkey" FOREIGN KEY ("option_id", "attribute_definition_id") REFERENCES "attribute_options"("id", "attribute_definition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_listing_revision_id_fkey" FOREIGN KEY ("listing_revision_id") REFERENCES "listing_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_media" ADD CONSTRAINT "listing_media_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_decisions" ADD CONSTRAINT "moderation_decisions_listing_revision_id_fkey" FOREIGN KEY ("listing_revision_id") REFERENCES "listing_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_decisions" ADD CONSTRAINT "moderation_decisions_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_vehicle_id_seller_company_id_fkey" FOREIGN KEY ("vehicle_id", "seller_company_id") REFERENCES "vehicles"("id", "seller_company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_versions" ADD CONSTRAINT "quote_versions_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_versions" ADD CONSTRAINT "quote_versions_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_versions" ADD CONSTRAINT "quote_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_version_fees" ADD CONSTRAINT "quote_version_fees_quote_version_id_currency_code_fkey" FOREIGN KEY ("quote_version_id", "currency_code") REFERENCES "quote_versions"("id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_vehicle_id_seller_company_id_fkey" FOREIGN KEY ("vehicle_id", "seller_company_id") REFERENCES "vehicles"("id", "seller_company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_seller_company_id_fkey" FOREIGN KEY ("seller_company_id") REFERENCES "seller_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_listing_revision_id_vehicle_id_fkey" FOREIGN KEY ("listing_revision_id", "vehicle_id") REFERENCES "listing_revisions"("id", "vehicle_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_reservation_id_vehicle_id_customer_id_fkey" FOREIGN KEY ("reservation_id", "vehicle_id", "customer_id") REFERENCES "reservations"("id", "vehicle_id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_quote_id_customer_id_vehicle_id_fkey" FOREIGN KEY ("quote_id", "customer_id", "vehicle_id") REFERENCES "quotes"("id", "customer_id", "vehicle_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_quote_version_id_quote_id_currency_code_fkey" FOREIGN KEY ("quote_version_id", "quote_id", "currency_code") REFERENCES "quote_versions"("id", "quote_id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_fees" ADD CONSTRAINT "order_fees_order_id_currency_code_fkey" FOREIGN KEY ("order_id", "currency_code") REFERENCES "orders"("id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_currency_code_fkey" FOREIGN KEY ("order_id", "currency_code") REFERENCES "orders"("id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_payment_method_id_fkey" FOREIGN KEY ("payment_method_id") REFERENCES "payment_methods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_proof_file_id_fkey" FOREIGN KEY ("proof_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_order_id_currency_code_fkey" FOREIGN KEY ("payment_id", "order_id", "currency_code") REFERENCES "payments"("id", "order_id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_claim_id_order_id_fkey" FOREIGN KEY ("claim_id", "order_id") REFERENCES "claims"("id", "order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_executed_by_id_fkey" FOREIGN KEY ("executed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_seller_company_id_fkey" FOREIGN KEY ("seller_company_id") REFERENCES "seller_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_snapshots" ADD CONSTRAINT "commission_snapshots_order_seller_currency_fkey" FOREIGN KEY ("order_id", "seller_company_id", "currency_code") REFERENCES "orders"("id", "seller_company_id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_snapshots" ADD CONSTRAINT "commission_snapshots_commission_rule_id_fkey" FOREIGN KEY ("commission_rule_id") REFERENCES "commission_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_seller_company_id_fkey" FOREIGN KEY ("seller_company_id") REFERENCES "seller_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_order_seller_currency_fkey" FOREIGN KEY ("order_id", "seller_company_id", "currency_code") REFERENCES "orders"("id", "seller_company_id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_commission_snapshot_id_order_id_fkey" FOREIGN KEY ("commission_snapshot_id", "order_id") REFERENCES "commission_snapshots"("id", "order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_refund_id_order_id_fkey" FOREIGN KEY ("refund_id", "order_id") REFERENCES "refunds"("id", "order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_ledger_entries" ADD CONSTRAINT "seller_ledger_entries_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_seller_company_id_fkey" FOREIGN KEY ("seller_company_id") REFERENCES "seller_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_payout_details_id_seller_company_id_fkey" FOREIGN KEY ("payout_details_id", "seller_company_id") REFERENCES "seller_payout_details"("id", "seller_company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_executed_by_id_fkey" FOREIGN KEY ("executed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_proof_file_id_fkey" FOREIGN KEY ("proof_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_allocations" ADD CONSTRAINT "payout_allocations_payout_seller_currency_fkey" FOREIGN KEY ("payout_id", "seller_company_id", "currency_code") REFERENCES "payouts"("id", "seller_company_id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_allocations" ADD CONSTRAINT "payout_allocations_entry_seller_currency_fkey" FOREIGN KEY ("ledger_entry_id", "seller_company_id", "currency_code") REFERENCES "seller_ledger_entries"("id", "seller_company_id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_proof_file_id_fkey" FOREIGN KEY ("proof_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_delivery_confirmed_by_id_fkey" FOREIGN KEY ("delivery_confirmed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_delivery_id_fkey" FOREIGN KEY ("delivery_id") REFERENCES "deliveries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claims" ADD CONSTRAINT "claims_order_id_customer_id_fkey" FOREIGN KEY ("order_id", "customer_id") REFERENCES "orders"("id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claims" ADD CONSTRAINT "claims_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_seller_company_id_fkey" FOREIGN KEY ("seller_company_id") REFERENCES "seller_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_quote_version_id_fkey" FOREIGN KEY ("quote_version_id") REFERENCES "quote_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "refunds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "payouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "status_transitions" ADD CONSTRAINT "status_transitions_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

