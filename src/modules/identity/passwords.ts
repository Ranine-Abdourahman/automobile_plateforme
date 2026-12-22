import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { ServiceUnavailableError, UnauthorizedError, ValidationError } from "@/core/errors/app-error";
import { logger } from "@/core/logging/logger";
import { deliverMail } from "@/core/mail/deliveries";
import type { MailTransport } from "@/core/mail/mail-transport";
import { hashPassword, verifyAgainstNothing, verifyPassword } from "@/core/security/password-hash";
import { releaseAttempt, takeAttempt } from "@/core/security/rate-limit";
import { generateToken, hashToken } from "@/core/security/tokens";
import { type AccountLocale, isAccountLocale } from "./locale";
import type { Principal } from "./principal";
import { assertAccount, revokeSessionsOfUser } from "./sessions";
import { LIMITS, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_RESET_LINK_MINUTES } from "./settings";
import { emailLimitKey, normalizeEmail } from "./sign-in";

const MINUTE = 60_000;

/** The database rule that allows one usable recovery link per account. */
const ONE_LIVE_LINK_RULE = "password_reset_tokens_live_user_key";

/** Throws a `ValidationError` on `field` when the password cannot be accepted. */
export function assertAcceptablePassword(password: string, field = "newPassword"): void {
  let problem: string | undefined;
  if (password.length < PASSWORD_MIN_LENGTH) {
    problem = `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`;
  } else if (password.length > PASSWORD_MAX_LENGTH) {
    problem = `Le mot de passe ne peut pas dépasser ${PASSWORD_MAX_LENGTH} caractères.`;
  } else if (new Set(password).size < 4) {
    problem = "Le mot de passe est trop simple.";
  }
  if (problem) throw new ValidationError(undefined, { [field]: [problem] });
}

/**
 * Writes the password of an account. For callers that have already decided the
 * account may set one: administrator creation, recovery, seller registration.
 */
export async function setPassword(tx: DbTransaction, userId: string, password: string, now: Date = new Date()): Promise<void> {
  assertAcceptablePassword(password);
  const passwordHash = await hashPassword(password);
  await tx.userCredential.upsert({
    where: { userId },
    create: { userId, passwordHash, passwordChangedAt: now },
    update: { passwordHash, passwordChangedAt: now },
  });
}

/**
 * Changes the caller's own password. The current password is required, every
 * other session of the account ends, the recovery links still pending stop
 * working, and the change leaves an audit trace. An administrator must have
 * passed the second factor in this session.
 */
export async function changePassword(
  principal: Principal,
  input: { currentPassword: string; newPassword: string },
  now: Date = new Date(),
): Promise<void> {
  assertAccount(principal);
  const limitKey = `password_check:user:${principal.userId}`;
  // Counted before the check and given back when the password is right, as in `signIn`.
  await takeAttempt(limitKey, LIMITS.passwordCheckPerUser, now);

  const credential = await getDb().userCredential.findUnique({
    where: { userId: principal.userId },
    select: { passwordHash: true },
  });
  const currentIsRight = credential
    ? await verifyPassword(input.currentPassword, credential.passwordHash)
    : await verifyAgainstNothing(input.currentPassword);
  if (!currentIsRight) {
    throw new UnauthorizedError("Le mot de passe actuel est incorrect.");
  }
  await releaseAttempt(limitKey, LIMITS.passwordCheckPerUser, now);
  assertAcceptablePassword(input.newPassword);

  // Hashing is slow: it is done once, before the transaction, which may be retried.
  const passwordHash = await hashPassword(input.newPassword);
  await withTransaction(async (tx) => {
    await tx.userCredential.update({
      where: { userId: principal.userId },
      data: { passwordHash, passwordChangedAt: now },
    });
    // A recovery link asked before the change must not be able to undo it.
    await tx.passwordResetToken.updateMany({ where: { userId: principal.userId, usedAt: null }, data: { usedAt: now } });
    const ended = await revokeSessionsOfUser(tx, principal.userId, "password_changed", {
      exceptSessionId: principal.sessionId,
      now,
    });
    await recordAudit(tx, {
      actorId: principal.userId,
      action: "identity.password.changed",
      entityType: "user",
      entityId: principal.userId,
      metadata: { otherSessionsEnded: ended },
    });
  });
}

export type RecoveryDependencies = {
  mail: MailTransport;
  /** Public address of the site, from the configuration: never from the request. */
  baseUrl: string;
  /**
   * Runs work once the answer has been given. The web layer passes Next's
   * `after`. Without it the work is simply awaited.
   */
  defer?: (work: () => Promise<void>) => void;
  now?: Date;
};

/**
 * Sends a recovery link to the address, if an active account has it.
 *
 * The caller must learn nothing about the account, not even from the time the
 * answer takes. So the request only counts the attempt, then hands everything
 * that depends on the account (looking it up, creating the link, sending the
 * message) to `defer`: the answer is the same, in the same time, whether the
 * account exists or not and whether the message could be sent or not.
 *
 * Without an e-mail provider nothing can be sent, and that is said plainly,
 * before looking anything up.
 */
export async function requestPasswordReset(
  input: { email: string; ip: string | null },
  dependencies: RecoveryDependencies,
): Promise<void> {
  if (!dependencies.mail.configured) throw new ServiceUnavailableError("mail");

  const now = dependencies.now ?? new Date();
  const email = normalizeEmail(input.email);
  // Every request counts, whatever comes of it: nothing is given back.
  if (input.ip) await takeAttempt(`password_reset:ip:${input.ip}`, LIMITS.resetPerIp, now);
  await takeAttempt(emailLimitKey("password_reset", email), LIMITS.resetPerEmail, now);

  const work = async (): Promise<void> => {
    try {
      await sendRecoveryLink(email, dependencies, now);
    } catch (error) {
      // Reported to us, never to the caller: a failure here would tell that the account exists.
      logger.error({ err: error }, "the password recovery link could not be created or sent");
    }
  };
  if (dependencies.defer) dependencies.defer(work);
  else await work();
}

async function sendRecoveryLink(email: string, dependencies: RecoveryDependencies, now: Date): Promise<void> {
  const user = await getDb().user.findUnique({ where: { email }, select: { id: true, status: true, locale: true } });
  if (!user || user.status !== "ACTIVE") return;

  const token = generateToken();
  let linkId: string;
  try {
    linkId = await withTransaction(async (tx) => {
      // One usable link per account: the previous one is retired.
      await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
      const created = await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(token),
          createdAt: now,
          expiresAt: new Date(now.getTime() + PASSWORD_RESET_LINK_MINUTES * MINUTE),
        },
      });
      return created.id;
    });
  } catch (error) {
    // Two requests for the same account at the same moment: the other one has
    // just created the usable link and sends it. This one has nothing to add.
    if (readConstraintViolation(error)?.constraint === ONE_LIVE_LINK_RULE) return;
    throw error;
  }

  // The token exists only here and in the message: it is not stored and not queued.
  // The delivery log keeps the address and the outcome, never the link (lot 21).
  const link = new URL(`/reinitialisation/${token}`, dependencies.baseUrl).toString();
  await deliverMail(dependencies.mail, {
    key: `identity.password_reset:${linkId}`,
    category: "SECURITY",
    template: "identity.password_reset",
    recipientId: user.id,
    message: { to: email, ...recoveryMessage(link, isAccountLocale(user.locale) ? user.locale : "fr") },
  });
}

/** The recovery e-mail, in the language of the account; French when none was chosen. */
export function recoveryMessage(link: string, locale: AccountLocale): { subject: string; text: string } {
  if (locale === "en") {
    return {
      subject: "Reset your password",
      text: [
        "Hello,",
        "",
        "A password reset was requested for your account.",
        `This link is valid for ${PASSWORD_RESET_LINK_MINUTES} minutes and works only once:`,
        link,
        "",
        "If you did not make this request, ignore this message: your password stays unchanged.",
      ].join("\n"),
    };
  }
  if (locale === "zh") {
    return {
      subject: "重置您的密码",
      text: [
        "您好：",
        "",
        "有人为您的账户申请了重置密码。",
        `此链接 ${PASSWORD_RESET_LINK_MINUTES} 分钟内有效，且只能使用一次：`,
        link,
        "",
        "如果不是您本人操作，请忽略此邮件：您的密码不会改变。",
      ].join("\n"),
    };
  }
  return {
    subject: "Réinitialisation de votre mot de passe",
    text: [
      "Bonjour,",
      "",
      "Une réinitialisation du mot de passe a été demandée pour votre compte.",
      `Ce lien est valable ${PASSWORD_RESET_LINK_MINUTES} minutes et ne fonctionne qu’une fois :`,
      link,
      "",
      "Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.",
    ].join("\n"),
  };
}

const INVALID_LINK = "Ce lien n’est plus valable. Demandez-en un nouveau.";

/**
 * Sets a new password from a recovery link. The link works once; every session
 * of the account ends. An unknown, used or expired link gets the same answer.
 */
export async function resetPassword(
  input: { token: string; newPassword: string },
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const link = await getDb().passwordResetToken.findUnique({
    where: { tokenHash: hashToken(input.token) },
    select: { id: true, userId: true, expiresAt: true, usedAt: true, user: { select: { status: true } } },
  });
  if (!link || link.usedAt || link.expiresAt <= now || link.user.status !== "ACTIVE") {
    throw new UnauthorizedError(INVALID_LINK);
  }
  assertAcceptablePassword(input.newPassword);

  const passwordHash = await hashPassword(input.newPassword);
  await withTransaction(async (tx) => {
    // The link is consumed by this very write: two simultaneous uses cannot both pass.
    const consumed = await tx.passwordResetToken.updateMany({ where: { id: link.id, usedAt: null }, data: { usedAt: now } });
    if (consumed.count !== 1) throw new UnauthorizedError(INVALID_LINK);

    await tx.userCredential.upsert({
      where: { userId: link.userId },
      create: { userId: link.userId, passwordHash, passwordChangedAt: now },
      update: { passwordHash, passwordChangedAt: now },
    });
    const ended = await revokeSessionsOfUser(tx, link.userId, "password_reset", { now });
    await recordAudit(tx, {
      actorId: link.userId,
      action: "identity.password.reset",
      entityType: "user",
      entityId: link.userId,
      metadata: { sessionsEnded: ended },
    });
  });
}
