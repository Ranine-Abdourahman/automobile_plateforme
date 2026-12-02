-- Lot 09 — rules of the seller file.
--
-- Same conventions as 20261119070100_integrity_rules, whose trigger functions
-- are reused here. Additive: no row is created, changed or deleted.

-- A document keeps its company, its kind and its file; once removed, it stays removed.
CREATE TRIGGER "seller_company_documents_write_once" BEFORE UPDATE ON "seller_company_documents"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('seller_company_id', 'kind', 'stored_file_id', 'removed_at');

-- What a seller sent is never deleted: a removal is a date, kept for the history of the file.
CREATE TRIGGER "seller_company_documents_no_delete" BEFORE DELETE ON "seller_company_documents"
  FOR EACH ROW EXECUTE FUNCTION reject_row_change();
