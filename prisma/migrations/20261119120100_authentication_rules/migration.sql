-- Lot 04 — integrity rules of the authentication tables.
--
-- Same conventions as 20261119070100_integrity_rules, whose trigger functions
-- are reused here. Nothing secret is stored in clear; a session belongs to one
-- account or reaches one seller application; what ended stays ended.

ALTER TABLE "user_credentials"
  -- A salted scrypt hash written by the application, never the password.
  ADD CONSTRAINT "user_credentials_password_hash_check" CHECK ("password_hash" ~ '^scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9_-]{16,}\$[A-Za-z0-9_-]{32,}$');

CREATE TRIGGER "user_credentials_write_once" BEFORE UPDATE ON "user_credentials"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('user_id');

ALTER TABLE "sessions"
  -- The SHA-256 of the token carried by the cookie, never the token.
  ADD CONSTRAINT "sessions_token_hash_check" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  -- An account session belongs to an account. The restricted session of a
  -- seller registration reaches one application and belongs to no account.
  ADD CONSTRAINT "sessions_scope_check" CHECK (
    (("scope" = 'ACCOUNT') = ("user_id" IS NOT NULL))
    AND (("scope" = 'SELLER_ONBOARDING') = ("seller_application_id" IS NOT NULL))),
  ADD CONSTRAINT "sessions_validity_check" CHECK ("expires_at" > "created_at"),
  ADD CONSTRAINT "sessions_revocation_check" CHECK (
    (("revoked_at" IS NULL) = ("revoke_reason" IS NULL))
    AND ("revoke_reason" IS NULL OR btrim("revoke_reason") <> ''));

-- A session keeps its owner, its kind and its end; a revocation is not undone.
CREATE TRIGGER "sessions_write_once" BEFORE UPDATE ON "sessions"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite(
    'scope', 'frozen:user_id', 'frozen:seller_application_id', 'token_hash', 'expires_at',
    'second_factor_verified_at', 'revoked_at', 'revoke_reason');

ALTER TABLE "password_reset_tokens"
  ADD CONSTRAINT "password_reset_tokens_token_hash_check" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "password_reset_tokens_validity_check" CHECK ("expires_at" > "created_at");

-- One usable link per account: asking for a new one retires the previous one.
CREATE UNIQUE INDEX "password_reset_tokens_live_user_key" ON "password_reset_tokens" ("user_id") WHERE "used_at" IS NULL;

CREATE TRIGGER "password_reset_tokens_write_once" BEFORE UPDATE ON "password_reset_tokens"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('user_id', 'token_hash', 'expires_at', 'used_at');

ALTER TABLE "user_second_factors"
  -- The secret as written by the application: encrypted with the server key.
  ADD CONSTRAINT "user_second_factors_secret_check" CHECK ("secret_ciphertext" ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  ADD CONSTRAINT "user_second_factors_step_check" CHECK ("last_used_step" IS NULL OR "last_used_step" > 0);

-- Changing the authenticator app means removing the factor and setting it up again.
CREATE TRIGGER "user_second_factors_write_once" BEFORE UPDATE ON "user_second_factors"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('user_id', 'secret_ciphertext', 'confirmed_at');

ALTER TABLE "user_recovery_codes"
  ADD CONSTRAINT "user_recovery_codes_code_hash_check" CHECK ("code_hash" ~ '^[0-9a-f]{64}$');

CREATE TRIGGER "user_recovery_codes_write_once" BEFORE UPDATE ON "user_recovery_codes"
  FOR EACH ROW EXECUTE FUNCTION reject_overwrite('user_id', 'code_hash', 'used_at');

ALTER TABLE "rate_limit_counters"
  ADD CONSTRAINT "rate_limit_counters_key_check" CHECK (btrim("key") <> ''),
  ADD CONSTRAINT "rate_limit_counters_count_check" CHECK ("count" >= 1);
