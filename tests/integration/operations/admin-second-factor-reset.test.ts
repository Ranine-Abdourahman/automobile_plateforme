/**
 * Lot 25: an administrator who lost the phone and the recovery codes gets the
 * second factor removed from the server. The password stays, every session
 * ends, the next sign-in sets up a new app, and the audit log keeps the
 * reason without any secret.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { NotFoundError, ValidationError } from "@/core/errors/app-error";
import { resetAdministratorSecondFactor } from "@/modules/identity";
import { createAdmin, createCustomer } from "../fixtures";

const db = getDb();
const REASON = "Téléphone perdu (motif fictif, test)";
const LATER = new Date(Date.now() + 86_400_000);
// Shapes accepted by the database rules; fictitious contents.
const hex = (text: string) => createHash("sha256").update(text).digest("hex");
const CIPHERTEXT = "v1.fictitious.ciphertext.value";
const PASSWORD_HASH = ["scrypt", "16384", "8", "1", "a".repeat(22), "b".repeat(43)].join("$");

async function enrolledAdmin() {
  const user = await createAdmin();
  await db.userSecondFactor.create({ data: { userId: user.id, secretCiphertext: CIPHERTEXT, confirmedAt: new Date(), lastUsedStep: 1n } });
  await db.userRecoveryCode.createMany({ data: [1, 2, 3].map((n) => ({ userId: user.id, codeHash: hex(`code-${user.id}-${n}`) })) });
  for (const n of [1, 2]) {
    await db.session.create({ data: { userId: user.id, tokenHash: hex(`token-${user.id}-${n}`), expiresAt: LATER, secondFactorVerifiedAt: new Date() } });
  }
  await db.rateLimitCounter.create({ data: { key: `second_factor:user:${user.id}`, windowStart: new Date(), count: 3 } });
  return user;
}

describe("resetAdministratorSecondFactor (lot 25)", () => {
  it("removes the factor and the codes, ends the sessions, clears the attempts and keeps the password", async () => {
    const user = await enrolledAdmin();
    await db.userCredential.create({ data: { userId: user.id, passwordHash: PASSWORD_HASH } });
    const other = await enrolledAdmin();

    const result = await resetAdministratorSecondFactor({ email: user.email.toUpperCase(), reason: REASON });
    expect(result).toEqual({ userId: user.id, recoveryCodes: 3, sessions: 2 });

    expect(await db.userSecondFactor.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.userRecoveryCode.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
    expect(await db.session.count({ where: { userId: user.id, revokeReason: "second_factor_reset" } })).toBe(2);
    expect(await db.rateLimitCounter.count({ where: { key: `second_factor:user:${user.id}` } })).toBe(0);
    expect(await db.userCredential.count({ where: { userId: user.id } })).toBe(1);

    // The other administrator is untouched.
    expect(await db.userSecondFactor.count({ where: { userId: other.id } })).toBe(1);
    expect(await db.session.count({ where: { userId: other.id, revokedAt: null } })).toBe(2);

    const audit = await db.auditLog.findMany({ where: { action: "identity.second_factor.reset" } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actorId: null, entityId: user.id, reason: REASON });
    expect(JSON.stringify(audit[0])).not.toContain(CIPHERTEXT);
  });

  it("refuses without a reason, for an unknown address and for an account that is not an administrator", async () => {
    const user = await enrolledAdmin();
    await expect(resetAdministratorSecondFactor({ email: user.email, reason: "  " })).rejects.toBeInstanceOf(ValidationError);
    await expect(resetAdministratorSecondFactor({ email: "nobody@example.test", reason: REASON })).rejects.toBeInstanceOf(NotFoundError);
    const customer = await createCustomer();
    await expect(resetAdministratorSecondFactor({ email: customer.user.email, reason: REASON })).rejects.toBeInstanceOf(NotFoundError);
    expect(await db.userSecondFactor.count({ where: { userId: user.id } })).toBe(1);
    expect(await db.auditLog.count({ where: { action: "identity.second_factor.reset" } })).toBe(0);
  });
});
