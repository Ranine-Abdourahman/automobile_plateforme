-- Lot 06 — rules of the review of seller applications.
--
-- Same conventions as 20261119070100_integrity_rules, whose trigger functions
-- are reused here. Additive: no row is created, changed or deleted.

-- An internal note says something, within a size a person reads.
ALTER TABLE "seller_application_notes"
  ADD CONSTRAINT "seller_application_notes_body_check" CHECK (btrim("body") <> '' AND char_length("body") <= 4000);

-- A note is what was written at that moment: never changed, never removed.
CREATE TRIGGER "seller_application_notes_permanent" BEFORE UPDATE OR DELETE ON "seller_application_notes"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();

-- The language of the page the application came from: one of the launch languages (BD-11).
ALTER TABLE "seller_applications"
  ADD CONSTRAINT "seller_applications_locale_check" CHECK ("locale" IS NULL OR "locale" IN ('fr', 'en'));

-- An accepted or rejected application stays so. A company that was refused
-- applies again with a new application (the active-email index allows it).
CREATE TRIGGER "seller_applications_final_status" BEFORE UPDATE ON "seller_applications"
  FOR EACH ROW EXECUTE FUNCTION reject_leaving_status('ACCEPTED', 'REJECTED');
