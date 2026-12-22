import { recordAudit } from "@/core/audit/audit-log";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { withTransaction } from "@/core/db/transaction";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { hashPassword } from "@/core/security/password-hash";
import { assertAcceptablePassword } from "./passwords";
import { revokeSessionsOfUser } from "./sessions";
import { emailLimitKey, normalizeEmail } from "./sign-in";

export type NewAdministrator = { email: string; fullName: string; password: string };

/**
 * Creates an administrator account with the password that was typed. There is
 * no default administrator and no default password anywhere: the first one is
 * created from the server, with `pnpm admin:create`. The administrator then
 * sets up the second factor at the first sign-in.
 */
export async function createAdministrator(input: NewAdministrator): Promise<{ id: string; email: string; role: "ADMIN" }> {
  const email = normalizeEmail(input.email);
  const fullName = input.fullName.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ValidationError(undefined, { email: ["Adresse e-mail invalide."] });
  }
  if (!fullName) {
    throw new ValidationError(undefined, { fullName: ["Le nom est obligatoire."] });
  }
  assertAcceptablePassword(input.password, "password");

  const passwordHash = await hashPassword(input.password);
  try {
    return await withTransaction(async (tx) => {
      const user = await tx.user.create({
        data: { email, fullName, role: "ADMIN", emailVerifiedAt: null },
        select: { id: true, email: true },
      });
      await tx.userCredential.create({ data: { userId: user.id, passwordHash } });
      await recordAudit(tx, {
        // Created from the server, not by a signed-in account.
        actorId: null,
        action: "identity.admin.created",
        entityType: "user",
        entityId: user.id,
        metadata: { email },
      });
      return { ...user, role: "ADMIN" as const };
    });
  } catch (error) {
    if (readConstraintViolation(error)?.constraint === "users_email_key") {
      throw new ConflictError("Un compte existe déjà avec cette adresse e-mail.", { cause: error });
    }
    throw error;
  }
}

/**
 * Gives a new password to an administrator who forgot it, from the server
 * only: `pnpm admin:reset-password`. Every session ends, the recovery links
 * still pending stop working and the failed sign-ins of the address are
 * forgotten. The second factor stays. The demonstration administrator has no
 * password and never gets one.
 */
export async function resetAdministratorPassword(input: { email: string; password: string }, now: Date = new Date()): Promise<{ userId: string; sessions: number }> {
  const email = normalizeEmail(input.email);
  assertAcceptablePassword(input.password, "password");

  const passwordHash = await hashPassword(input.password);
  return withTransaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { email }, select: { id: true, role: true, credential: { select: { userId: true } } } });
    if (!user?.credential || user.role !== "ADMIN") {
      throw new NotFoundError("Aucun administrateur avec cette adresse e-mail.");
    }
    await tx.userCredential.update({ where: { userId: user.id }, data: { passwordHash, passwordChangedAt: now } });
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
    const sessions = await revokeSessionsOfUser(tx, user.id, "password_reset", { now });
    await tx.rateLimitCounter.deleteMany({ where: { key: emailLimitKey("sign_in", email) } });
    await recordAudit(tx, {
      // Done from the server, not by a signed-in account.
      actorId: null,
      action: "identity.password.reset",
      entityType: "user",
      entityId: user.id,
      metadata: { sessionsEnded: sessions, fromServer: true },
    });
    return { userId: user.id, sessions };
  });
}

export type SecondFactorReset = { userId: string; recoveryCodes: number; sessions: number };

/**
 * Removes the second factor of an administrator who lost it (phone and
 * recovery codes), from the server only: `pnpm admin:reset-2fa` (lot 25).
 * The account keeps its password; every session ends, and the next sign-in
 * goes through the set-up of a new authenticator app. The reason is kept in
 * the audit log; no secret is written there.
 */
export async function resetAdministratorSecondFactor(input: { email: string; reason: string }, now: Date = new Date()): Promise<SecondFactorReset> {
  const email = normalizeEmail(input.email);
  const reason = input.reason.trim();
  if (reason.length < 5) {
    throw new ValidationError(undefined, { reason: ["Le motif est obligatoire (5 caractères au moins)."] });
  }
  return withTransaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { email }, select: { id: true, role: true } });
    if (!user || user.role !== "ADMIN") {
      throw new NotFoundError("Aucun administrateur avec cette adresse e-mail.");
    }
    const factor = await tx.userSecondFactor.deleteMany({ where: { userId: user.id } });
    const codes = await tx.userRecoveryCode.deleteMany({ where: { userId: user.id } });
    const sessions = await revokeSessionsOfUser(tx, user.id, "second_factor_reset", { now });
    await tx.rateLimitCounter.deleteMany({ where: { key: `second_factor:user:${user.id}` } });
    await recordAudit(tx, {
      // Done from the server, not by a signed-in account.
      actorId: null,
      action: "identity.second_factor.reset",
      entityType: "user",
      entityId: user.id,
      reason,
      metadata: { hadSecondFactor: factor.count > 0, recoveryCodes: codes.count, sessions },
    });
    return { userId: user.id, recoveryCodes: codes.count, sessions };
  });
}
