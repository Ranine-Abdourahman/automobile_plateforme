import { randomBytes } from "node:crypto";
import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { withTransaction } from "@/core/db/transaction";
import { ConflictError, NotFoundError, ServiceUnavailableError, UnauthorizedError, ValidationError } from "@/core/errors/app-error";
import { releaseAttempt, takeAttempt } from "@/core/security/rate-limit";
import { decryptSecret, encryptSecret } from "@/core/security/secret-box";
import { hashToken } from "@/core/security/tokens";
import { generateTotpSecret, totpUri, verifyTotp } from "@/core/security/totp";
import type { AdminPrincipal, Principal } from "./principal";
import { LIMITS, RECOVERY_CODE_COUNT } from "./settings";

export type SecondFactorDependencies = {
  /** Server key that encrypts the shared secret (AUTH_ENCRYPTION_KEY). */
  encryptionKey: string | undefined;
  /** Name shown in the authenticator app next to the account. */
  issuer: string;
  now?: Date;
};

const WRONG_CODE = "Ce code n’est pas valable.";
const UNIQUE_VIOLATION = "23505";
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function assertAdmin(principal: Principal): asserts principal is AdminPrincipal {
  if (principal.kind === "anonymous") throw new UnauthorizedError();
  // The second factor only exists for administrators: for anyone else there is nothing here.
  if (principal.kind !== "admin") throw new NotFoundError();
}

function requireKey(dependencies: SecondFactorDependencies): string {
  if (!dependencies.encryptionKey) throw new ServiceUnavailableError("second_factor");
  return dependencies.encryptionKey;
}

/** A recovery code: 80 random bits, written as XXXX-XXXX-XXXX-XXXX. */
function generateRecoveryCode(): string {
  const bytes = randomBytes(16);
  let code = "";
  for (const [index, byte] of bytes.entries()) {
    if (index > 0 && index % 4 === 0) code += "-";
    code += RECOVERY_ALPHABET.charAt(byte % RECOVERY_ALPHABET.length);
  }
  return code;
}

/** What is hashed and stored: the code without its dashes, in upper case. */
function normalizeRecoveryCode(code: string): string {
  return code.replace(/[\s-]/g, "").toUpperCase();
}

/**
 * Starts the set-up of an administrator's authenticator app and returns the
 * secret to enter in it. Nothing is active until a code of the app confirms it.
 */
export async function beginSecondFactorEnrollment(
  principal: Principal,
  dependencies: SecondFactorDependencies,
): Promise<{ secret: string; uri: string }> {
  assertAdmin(principal);
  const key = requireKey(dependencies);

  const db = getDb();
  const user = await db.user.findUniqueOrThrow({
    where: { id: principal.userId },
    select: { email: true, secondFactor: { select: { confirmedAt: true } } },
  });
  if (user.secondFactor?.confirmedAt) {
    throw new ConflictError("La double authentification est déjà configurée sur ce compte.");
  }

  const secret = generateTotpSecret();
  try {
    await withTransaction(async (tx) => {
      // A set-up that was started and never confirmed is simply replaced.
      await tx.userSecondFactor.deleteMany({ where: { userId: principal.userId, confirmedAt: null } });
      await tx.userSecondFactor.create({
        // Bound to the account: the stored value cannot be read from another row.
        data: { userId: principal.userId, secretCiphertext: encryptSecret(secret, key, principal.userId) },
      });
    });
  } catch (error) {
    // The same account started a set-up in another window at the same moment: that one stands.
    if (readConstraintViolation(error)?.sqlState === UNIQUE_VIOLATION) {
      throw new ConflictError("Une configuration vient d’être démarrée ailleurs. Rechargez la page.", { cause: error });
    }
    throw error;
  }
  return { secret, uri: totpUri({ secret, account: user.email, issuer: dependencies.issuer }) };
}

/**
 * Confirms the set-up with a code of the app. The factor becomes active, this
 * session gets administrator rights, and the recovery codes are returned once:
 * only their hashes are stored.
 */
export async function confirmSecondFactorEnrollment(
  principal: Principal,
  code: string,
  dependencies: SecondFactorDependencies,
): Promise<{ recoveryCodes: string[] }> {
  assertAdmin(principal);
  const key = requireKey(dependencies);
  const now = dependencies.now ?? new Date();
  const limitKey = `second_factor:user:${principal.userId}`;

  const factor = await getDb().userSecondFactor.findUnique({
    where: { userId: principal.userId },
    select: { secretCiphertext: true, confirmedAt: true },
  });
  if (!factor || factor.confirmedAt) {
    throw new ConflictError("Aucune configuration de double authentification n’est en cours.");
  }

  // Counted before the code is checked and given back when it is right, as in `signIn`.
  await takeAttempt(limitKey, LIMITS.secondFactorPerUser, now);
  const step = verifyTotp(decryptSecret(factor.secretCiphertext, key, principal.userId), code.trim(), now.getTime());
  if (step === null) {
    throw new ValidationError(undefined, { code: [WRONG_CODE] });
  }
  await releaseAttempt(limitKey, LIMITS.secondFactorPerUser, now);

  const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
  await withTransaction(async (tx) => {
    const confirmed = await tx.userSecondFactor.updateMany({
      where: { userId: principal.userId, confirmedAt: null },
      data: { confirmedAt: now, lastUsedStep: BigInt(step) },
    });
    if (confirmed.count !== 1) {
      throw new ConflictError("Aucune configuration de double authentification n’est en cours.");
    }
    await tx.userRecoveryCode.createMany({
      data: recoveryCodes.map((recoveryCode) => ({
        userId: principal.userId,
        codeHash: hashToken(normalizeRecoveryCode(recoveryCode)),
      })),
    });
    await tx.session.updateMany({
      where: { id: principal.sessionId, secondFactorVerifiedAt: null },
      data: { secondFactorVerifiedAt: now },
    });
    await recordAudit(tx, {
      actorId: principal.userId,
      action: "identity.second_factor.enabled",
      entityType: "user",
      entityId: principal.userId,
    });
  });
  return { recoveryCodes };
}

/**
 * Passes the second factor in this session, with a code of the app or with a
 * recovery code. A code of the app works once; so does a recovery code.
 */
export async function verifySecondFactor(
  principal: Principal,
  code: string,
  dependencies: SecondFactorDependencies,
): Promise<void> {
  assertAdmin(principal);
  if (principal.secondFactor === "verified") return;
  const key = requireKey(dependencies);
  const now = dependencies.now ?? new Date();
  const limitKey = `second_factor:user:${principal.userId}`;

  const factor = await getDb().userSecondFactor.findUnique({
    where: { userId: principal.userId },
    select: { secretCiphertext: true, confirmedAt: true, lastUsedStep: true },
  });
  if (!factor?.confirmedAt) {
    throw new ConflictError("La double authentification n’est pas encore configurée sur ce compte.");
  }

  // Counted before the code is checked and given back when it is right, as in `signIn`.
  await takeAttempt(limitKey, LIMITS.secondFactorPerUser, now);
  const typed = code.trim();
  const lastUsedStep = factor.lastUsedStep === null ? undefined : Number(factor.lastUsedStep);
  const step = verifyTotp(decryptSecret(factor.secretCiphertext, key, principal.userId), typed, now.getTime(), lastUsedStep);

  const accepted = await withTransaction(async (tx) => {
    let usedRecoveryCode = false;
    if (step !== null) {
      // The step is claimed by this write: the same code cannot pass twice, even at the same moment.
      const claimed = await tx.userSecondFactor.updateMany({
        where: { userId: principal.userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: BigInt(step) } }] },
        data: { lastUsedStep: BigInt(step) },
      });
      if (claimed.count !== 1) return false;
    } else {
      const consumed = await tx.userRecoveryCode.updateMany({
        where: { userId: principal.userId, codeHash: hashToken(normalizeRecoveryCode(typed)), usedAt: null },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) return false;
      usedRecoveryCode = true;
    }

    await tx.session.updateMany({
      where: { id: principal.sessionId, secondFactorVerifiedAt: null },
      data: { secondFactorVerifiedAt: now },
    });
    // Every session that gains administrator rights leaves a trace, and a recovery code a distinct one.
    await recordAudit(tx, {
      actorId: principal.userId,
      action: usedRecoveryCode ? "identity.second_factor.recovery_code_used" : "identity.second_factor.verified",
      entityType: "user",
      entityId: principal.userId,
      metadata: { sessionId: principal.sessionId },
    });
    return true;
  });

  if (!accepted) {
    throw new ValidationError(undefined, { code: [WRONG_CODE] });
  }
  await releaseAttempt(limitKey, LIMITS.secondFactorPerUser, now);
}
