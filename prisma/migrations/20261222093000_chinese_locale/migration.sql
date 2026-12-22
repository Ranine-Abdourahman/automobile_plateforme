-- Simplified Chinese becomes the third language (22 December 2026, extends BD-11).
--
-- Additive: the three rules on languages accept 'zh' next to 'fr' and 'en'.
-- No stored value changes.

ALTER TABLE "users"
  DROP CONSTRAINT "users_locale_check",
  ADD CONSTRAINT "users_locale_check" CHECK ("locale" IS NULL OR "locale" IN ('fr', 'en', 'zh'));

ALTER TABLE "seller_applications"
  DROP CONSTRAINT "seller_applications_locale_check",
  ADD CONSTRAINT "seller_applications_locale_check" CHECK ("locale" IS NULL OR "locale" IN ('fr', 'en', 'zh'));

ALTER TABLE "documents"
  DROP CONSTRAINT "documents_locale_check",
  ADD CONSTRAINT "documents_locale_check" CHECK ("locale" IN ('fr', 'en', 'zh'));
