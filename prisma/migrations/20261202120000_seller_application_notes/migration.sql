-- CreateEnum
CREATE TYPE "application_note_channel" AS ENUM ('PHONE', 'EMAIL', 'MEETING', 'OTHER');

-- AlterTable
ALTER TABLE "seller_applications" ADD COLUMN     "locale" TEXT;

-- CreateTable
CREATE TABLE "seller_application_notes" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "channel" "application_note_channel" NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_application_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "seller_application_notes_application_id_created_at_idx" ON "seller_application_notes"("application_id", "created_at");

-- AddForeignKey
ALTER TABLE "seller_application_notes" ADD CONSTRAINT "seller_application_notes_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "seller_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_application_notes" ADD CONSTRAINT "seller_application_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
