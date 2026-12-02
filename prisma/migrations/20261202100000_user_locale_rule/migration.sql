-- Lot 05 — language of an account (BD-11: French and English).
--
-- Additive: no row is created, changed or deleted. Nothing wrote this column
-- before this lot, so every existing row is NULL and already satisfies the rule.

ALTER TABLE "users"
  -- NULL until the person chooses a language or signs in; then one of the two launch languages.
  ADD CONSTRAINT "users_locale_check" CHECK ("locale" IS NULL OR "locale" IN ('fr', 'en'));
