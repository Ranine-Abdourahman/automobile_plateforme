-- CreateEnum
CREATE TYPE "seller_document_kind" AS ENUM ('COMMERCIAL_REGISTER', 'REPRESENTATIVE_ID', 'OTHER');

-- CreateTable
CREATE TABLE "seller_company_documents" (
    "id" UUID NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "kind" "seller_document_kind" NOT NULL,
    "stored_file_id" UUID NOT NULL,
    "removed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_company_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_company_categories" (
    "seller_company_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_company_categories_pkey" PRIMARY KEY ("seller_company_id","category_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "seller_company_documents_stored_file_id_key" ON "seller_company_documents"("stored_file_id");

-- CreateIndex
CREATE INDEX "seller_company_documents_seller_company_id_idx" ON "seller_company_documents"("seller_company_id");

-- CreateIndex
CREATE INDEX "seller_company_categories_category_id_idx" ON "seller_company_categories"("category_id");

-- AddForeignKey
ALTER TABLE "seller_company_documents" ADD CONSTRAINT "seller_company_documents_seller_company_id_fkey" FOREIGN KEY ("seller_company_id") REFERENCES "seller_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_company_documents" ADD CONSTRAINT "seller_company_documents_stored_file_id_fkey" FOREIGN KEY ("stored_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_company_categories" ADD CONSTRAINT "seller_company_categories_seller_company_id_fkey" FOREIGN KEY ("seller_company_id") REFERENCES "seller_companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_company_categories" ADD CONSTRAINT "seller_company_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "vehicle_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
