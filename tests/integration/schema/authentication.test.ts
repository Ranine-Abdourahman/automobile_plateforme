/**
 * The rules of the authentication tables: nothing secret is stored in clear,
 * a session belongs to one account or to one seller application, and what
 * ended (a revoked session, a used link, a used code) stays ended.
 */
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { SQLSTATE, createAdmin, createApplication, createCustomer, minutesFromNow, violation } from "../fixtures";

const db = getDb();
const HASH = "a".repeat(64);
const OTHER_HASH = "b".repeat(64);
const PASSWORD_HASH = `scrypt$32768$8$3$${"s".repeat(22)}$${"k".repeat(43)}`;

async function sessionData(overrides: Record<string, unknown> = {}) {
  const user = await createAdmin();
  return { userId: user.id, tokenHash: HASH, expiresAt: minutesFromNow(60), ...overrides };
}

describe("credentials", () => {
  it("refuse a password stored in clear instead of its hash", async () => {
    const user = await createAdmin();

    const refused = await violation(db.userCredential.create({ data: { userId: user.id, passwordHash: "MotDePasse123!" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "user_credentials_password_hash_check" });
  });

  it("belong to one account for ever", async () => {
    const user = await createAdmin();
    const other = await createAdmin();
    await db.userCredential.create({ data: { userId: user.id, passwordHash: PASSWORD_HASH } });

    const refused = await violation(db.userCredential.update({ where: { userId: user.id }, data: { userId: other.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "user_credentials_write_once" });
  });
});

describe("sessions", () => {
  it("refuse a token stored in clear instead of its hash", async () => {
    const refused = await violation(db.session.create({ data: await sessionData({ tokenHash: "jeton-en-clair" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "sessions_token_hash_check" });
  });

  it("refuse the same token twice", async () => {
    await db.session.create({ data: await sessionData() });

    const refused = await violation(db.session.create({ data: await sessionData() }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "sessions_token_hash_key" });
  });

  it("belong to an account when they are account sessions", async () => {
    const refused = await violation(db.session.create({ data: await sessionData({ userId: null }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "sessions_scope_check" });
  });

  it("reach one seller application, and no account, when they are registration sessions", async () => {
    const application = await createApplication();
    const onboarding = { scope: "SELLER_ONBOARDING" as const, tokenHash: HASH, expiresAt: minutesFromNow(60) };

    const withoutApplication = await violation(db.session.create({ data: onboarding }));
    const withAccount = await violation(
      db.session.create({ data: { ...onboarding, sellerApplicationId: application.id, userId: (await createAdmin()).id } }),
    );
    const session = await db.session.create({ data: { ...onboarding, sellerApplicationId: application.id } });

    expect(withoutApplication).toEqual({ sqlState: SQLSTATE.check, constraint: "sessions_scope_check" });
    expect(withAccount).toEqual({ sqlState: SQLSTATE.check, constraint: "sessions_scope_check" });
    expect(session.userId).toBeNull();
  });

  it("end after they start", async () => {
    const refused = await violation(db.session.create({ data: await sessionData({ expiresAt: new Date(0) }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "sessions_validity_check" });
  });

  it("are revoked with a reason", async () => {
    const refused = await violation(db.session.create({ data: await sessionData({ revokedAt: new Date() }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "sessions_revocation_check" });
  });

  it("stay revoked once revoked", async () => {
    const session = await db.session.create({ data: await sessionData({ revokedAt: new Date(), revokeReason: "sign_out" }) });

    const refused = await violation(
      db.session.update({ where: { id: session.id }, data: { revokedAt: null, revokeReason: null } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "sessions_write_once" });
  });

  it("cannot be handed to another account, nor turned into another kind of session", async () => {
    const session = await db.session.create({ data: await sessionData() });
    const other = await createCustomer();

    const moved = await violation(db.session.update({ where: { id: session.id }, data: { userId: other.id } }));
    const extended = await violation(db.session.update({ where: { id: session.id }, data: { expiresAt: minutesFromNow(9999) } }));

    expect(moved).toEqual({ sqlState: SQLSTATE.check, constraint: "sessions_write_once" });
    expect(extended).toEqual({ sqlState: SQLSTATE.check, constraint: "sessions_write_once" });
  });
});

describe("password reset links", () => {
  async function linkData(overrides: Record<string, unknown> = {}) {
    const user = await createAdmin();
    return { userId: user.id, tokenHash: HASH, expiresAt: minutesFromNow(30), ...overrides };
  }

  it("refuse a token stored in clear instead of its hash", async () => {
    const refused = await violation(db.passwordResetToken.create({ data: await linkData({ tokenHash: "lien" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "password_reset_tokens_token_hash_check" });
  });

  it("allow one usable link per account: a new one replaces the previous one", async () => {
    const data = await linkData();
    await db.passwordResetToken.create({ data });

    const refused = await violation(db.passwordResetToken.create({ data: { ...data, tokenHash: OTHER_HASH } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "password_reset_tokens_live_user_key" });
  });

  it("work once: a used link cannot be made usable again", async () => {
    const link = await db.passwordResetToken.create({ data: await linkData({ usedAt: new Date() }) });

    const refused = await violation(db.passwordResetToken.update({ where: { id: link.id }, data: { usedAt: null } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "password_reset_tokens_write_once" });
  });

  it("end after they start", async () => {
    const refused = await violation(db.passwordResetToken.create({ data: await linkData({ expiresAt: new Date(0) }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "password_reset_tokens_validity_check" });
  });
});

describe("second factor", () => {
  it("refuses a secret stored in clear instead of its encrypted form", async () => {
    const user = await createAdmin();

    const refused = await violation(
      db.userSecondFactor.create({ data: { userId: user.id, secretCiphertext: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "user_second_factors_secret_check" });
  });

  it("keeps its secret and its confirmation: changing the app means setting it up again", async () => {
    const user = await createAdmin();
    await db.userSecondFactor.create({
      data: { userId: user.id, secretCiphertext: "v1.aaaa.bbbb.cccc", confirmedAt: new Date() },
    });

    const swapped = await violation(
      db.userSecondFactor.update({ where: { userId: user.id }, data: { secretCiphertext: "v1.dddd.eeee.ffff" } }),
    );
    const unconfirmed = await violation(db.userSecondFactor.update({ where: { userId: user.id }, data: { confirmedAt: null } }));

    expect(swapped).toEqual({ sqlState: SQLSTATE.check, constraint: "user_second_factors_write_once" });
    expect(unconfirmed).toEqual({ sqlState: SQLSTATE.check, constraint: "user_second_factors_write_once" });
  });

  it("refuses a recovery code stored in clear, and never lets a used code work again", async () => {
    const user = await createAdmin();

    const clear = await violation(db.userRecoveryCode.create({ data: { userId: user.id, codeHash: "ABCD-EFGH" } }));
    const code = await db.userRecoveryCode.create({ data: { userId: user.id, codeHash: HASH, usedAt: new Date() } });
    const reused = await violation(db.userRecoveryCode.update({ where: { id: code.id }, data: { usedAt: null } }));

    expect(clear).toEqual({ sqlState: SQLSTATE.check, constraint: "user_recovery_codes_code_hash_check" });
    expect(reused).toEqual({ sqlState: SQLSTATE.check, constraint: "user_recovery_codes_write_once" });
  });
});

describe("attempt counters", () => {
  it("count from one", async () => {
    const refused = await violation(
      db.rateLimitCounter.create({ data: { key: "sign_in:demo", windowStart: new Date(), count: 0 } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "rate_limit_counters_count_check" });
  });

  it("are counted for something", async () => {
    const refused = await violation(db.rateLimitCounter.create({ data: { key: "  ", windowStart: new Date() } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "rate_limit_counters_key_check" });
  });
});

describe("the last code accepted from an authenticator app", () => {
  it("is a real time step, never zero or negative", async () => {
    const user = await createAdmin();

    const refused = await violation(
      db.userSecondFactor.create({ data: { userId: user.id, secretCiphertext: "v1.aaaa.bbbb.cccc", lastUsedStep: 0n } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "user_second_factors_step_check" });
  });
});
