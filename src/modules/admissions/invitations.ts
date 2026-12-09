import { recordAudit } from "@/core/audit/audit-log";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { type RateLimitRule, takeAttempt } from "@/core/security/rate-limit";
import { encryptSecret } from "@/core/security/secret-box";
import { generateNumericCode, generateToken, hashCode, hashToken, sameDigest } from "@/core/security/tokens";
import type { SellerApplicationStatus } from "@/generated/prisma/client";
import { type IssuedSession, type Principal, assertAdministrator, assertCan, createOnboardingSession } from "@/modules/identity";
import { INVITATION_EVENTS } from "./events";
import { type OnboardingSettings, requireOnboardingSettings } from "./onboarding-settings";

/**
 * Lots 07 and 08: the first acceptance, the invitation link, the one-time code
 * and the restricted session that opens the registration form.
 *
 * - Accepting an application sends an invitation; it does NOT make a seller.
 * - The link is personal, bound to one application, limited in time,
 *   revocable; a new link revokes the previous one. Only its hash is stored.
 * - The page of the link asks for the address of the application again, then
 *   sends a code to that address. Only a keyed hash of the code is stored.
 * - A right code, consumed atomically, opens a session that reaches this
 *   application only. It is not an activation either: the final validation
 *   of the dossier is lot 09.
 *
 * The values that govern all this are decision CT-07 (see onboarding-settings).
 */

const HOUR = 3_600_000;
const MINUTE = 60_000;
const CODE_PATTERN = /^\d{6}$/;
const LIVE_INVITATION_RULE = "seller_invitations_live_application_key";
const LIVE_CODE_RULE = "otp_challenges_live_invitation_key";

/** Technical limits against guessing and flooding; not business rules. */
const LIMITS = {
  perIp: { limit: 30, windowSeconds: 15 * 60 },
  perLink: { limit: 10, windowSeconds: 15 * 60 },
} satisfies Record<string, RateLimitRule>;

/** The same words for an unknown, expired, revoked or used link: the page tells nothing more. */
export const INVALID_LINK_MESSAGE = "Ce lien d’inscription n’est plus valable. Contactez notre équipe pour en recevoir un nouveau.";

function encryptionKey(): string {
  const key = getEnv().AUTH_ENCRYPTION_KEY;
  if (!key) throw new ServiceUnavailableError("encryption");
  return key;
}

// ───────────────────────────── Administration (lot 07)

const ACCEPTABLE: SellerApplicationStatus[] = ["RECEIVED", "IN_REVIEW", "INFO_REQUESTED"];

/** Creates a link, records it and queues its e-mail, inside the caller's transaction. */
async function issueInvitation(
  tx: DbTransaction,
  applicationId: string,
  adminId: string,
  settings: OnboardingSettings,
  key: string,
  now: Date,
): Promise<string> {
  const token = generateToken();
  let invitation: { id: string };
  try {
    invitation = await tx.sellerInvitation.create({
      data: {
        applicationId,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + settings.invitationHours * HOUR),
        createdById: adminId,
        createdAt: now,
      },
      select: { id: true },
    });
  } catch (error) {
    if (readConstraintViolation(error)?.constraint === LIVE_INVITATION_RULE) {
      throw new ConflictError("Une invitation vient d’être envoyée pour cette candidature. Rechargez la page.", { cause: error });
    }
    throw error;
  }
  await tx.statusTransition.create({
    data: { entityType: "SELLER_INVITATION", entityId: invitation.id, toStatus: "SENT", actorId: adminId },
  });
  await recordAudit(tx, {
    actorId: adminId,
    action: "admissions.invitation.sent",
    entityType: "seller_invitation",
    entityId: invitation.id,
    metadata: { applicationId, expiresAt: new Date(now.getTime() + settings.invitationHours * HOUR).toISOString() },
  });
  // The link leaves after commit. Its token travels encrypted and bound to this invitation:
  // the event can be delivered again without a new acceptance, and nobody reads it in the table.
  await enqueueEvent(tx, {
    type: INVITATION_EVENTS.sent,
    aggregateType: "seller_application",
    aggregateId: applicationId,
    payload: { applicationId, invitationId: invitation.id, sealedToken: encryptSecret(token, key, invitation.id) },
    dedupeKey: `${INVITATION_EVENTS.sent}:${invitation.id}`,
  });
  return invitation.id;
}

/**
 * First acceptance (VEN-06): the application becomes ACCEPTED and an
 * invitation is sent. No seller account exists afterwards: the company and
 * its rights come with the code (lot 08) and the final validation (lot 09).
 */
export async function acceptApplication(
  principal: Principal,
  applicationId: string,
  input: { expected: string },
  now: Date = new Date(),
): Promise<void> {
  assertAdministrator(principal);
  const settings = await requireOnboardingSettings();
  const key = encryptionKey();
  const expected = input.expected as SellerApplicationStatus;
  if (!ACCEPTABLE.includes(expected)) throw new ConflictError("Cette action n’est pas possible dans l’état actuel de la candidature.");

  await withTransaction(async (tx) => {
    const changed = await tx.sellerApplication.updateMany({
      where: { id: applicationId, status: expected },
      data: { status: "ACCEPTED", decidedById: principal.userId, decidedAt: now },
    });
    if (changed.count !== 1) {
      const exists = await tx.sellerApplication.findUnique({ where: { id: applicationId }, select: { id: true } });
      if (!exists) throw new NotFoundError();
      throw new ConflictError("Cette candidature a changé entre-temps. Rechargez la page.");
    }
    await tx.statusTransition.create({
      data: { entityType: "SELLER_APPLICATION", entityId: applicationId, fromStatus: expected, toStatus: "ACCEPTED", actorId: principal.userId },
    });
    await recordAudit(tx, {
      actorId: principal.userId,
      action: "admissions.application.accept",
      entityType: "seller_application",
      entityId: applicationId,
      metadata: { from: expected, to: "ACCEPTED" },
    });
    await issueInvitation(tx, applicationId, principal.userId, settings, key, now);
  });
}

/** Revokes the live link of an application, if any, inside the caller's transaction. */
async function revokeLiveInvitation(tx: DbTransaction, applicationId: string, adminId: string, now: Date, reason: string): Promise<boolean> {
  const live = await tx.sellerInvitation.findFirst({ where: { applicationId, status: "SENT" }, select: { id: true } });
  if (!live) return false;
  const revoked = await tx.sellerInvitation.updateMany({
    where: { id: live.id, status: "SENT" },
    data: { status: "REVOKED", revokedAt: now, revokedById: adminId },
  });
  if (revoked.count !== 1) throw new ConflictError("Cette invitation a changé entre-temps. Rechargez la page.");
  // A code sent for that link stops working with it.
  await tx.otpChallenge.updateMany({ where: { invitationId: live.id, consumedAt: null, invalidatedAt: null }, data: { invalidatedAt: now } });
  await tx.statusTransition.create({
    data: { entityType: "SELLER_INVITATION", entityId: live.id, fromStatus: "SENT", toStatus: "REVOKED", actorId: adminId, reason },
  });
  await recordAudit(tx, { actorId: adminId, action: "admissions.invitation.revoked", entityType: "seller_invitation", entityId: live.id, reason });
  return true;
}

/**
 * Sends a new link, for example after the previous one expired or was lost.
 * The previous link stops working. Possible as long as the registration form
 * has not been submitted: the application, its company and its draft are kept.
 */
export async function resendInvitation(principal: Principal, applicationId: string, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const settings = await requireOnboardingSettings();
  const key = encryptionKey();

  await withTransaction(async (tx) => {
    const application = await tx.sellerApplication.findUnique({
      where: { id: applicationId },
      select: { status: true, company: { select: { status: true } } },
    });
    if (!application) throw new NotFoundError();
    if (application.status !== "ACCEPTED") throw new ConflictError("Une invitation ne s’envoie qu’à une candidature acceptée.");
    if (application.company && application.company.status !== "REGISTRATION_IN_PROGRESS") {
      throw new ConflictError("Le dossier a déjà été soumis : une nouvelle invitation n’est plus utile.");
    }
    await revokeLiveInvitation(tx, applicationId, principal.userId, now, "replaced_by_new_invitation");
    await issueInvitation(tx, applicationId, principal.userId, settings, key, now);
  });
}

/** Revokes the live link of an application without sending another one. */
export async function revokeInvitation(principal: Principal, applicationId: string, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  await withTransaction(async (tx) => {
    const exists = await tx.sellerApplication.findUnique({ where: { id: applicationId }, select: { id: true } });
    if (!exists) throw new NotFoundError();
    if (!(await revokeLiveInvitation(tx, applicationId, principal.userId, now, "revoked_by_administrator"))) {
      throw new ConflictError("Aucune invitation en cours pour cette candidature.");
    }
  });
}

// ───────────────────────────── The link and the code (lots 07 and 08)

async function liveInvitation(token: string, now: Date) {
  if (!token || token.length > 128) return null;
  const invitation = await getDb().sellerInvitation.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      status: true,
      expiresAt: true,
      application: { select: { id: true, companyName: true, email: true, phone: true, locale: true, status: true } },
    },
  });
  if (!invitation || invitation.status !== "SENT" || invitation.expiresAt <= now || invitation.application.status !== "ACCEPTED") {
    return null;
  }
  return invitation;
}

/** What the page of a link may show: the company name, or nothing at all. */
export async function inspectInvitation(token: string, now: Date = new Date()): Promise<{ valid: true; companyName: string } | { valid: false }> {
  const invitation = await liveInvitation(token, now);
  return invitation ? { valid: true, companyName: invitation.application.companyName } : { valid: false };
}

async function countAttempt(token: string, ip: string | null, now: Date): Promise<void> {
  if (ip) await takeAttempt(`seller-invitation:ip:${ip}`, LIMITS.perIp, now);
  await takeAttempt(`seller-invitation:link:${hashToken(token)}`, LIMITS.perLink, now);
}

/**
 * Step 1 of the link: the person types the address of the application again;
 * a code is sent to that same address. A new code makes the previous one
 * stop working. Codes are spaced by the configured wait.
 */
export async function requestInvitationCode(
  input: { token: string; email: string; ip: string | null },
  now: Date = new Date(),
): Promise<{ codeMinutes: number; resendSeconds: number }> {
  const settings = await requireOnboardingSettings();
  const key = encryptionKey();
  await countAttempt(input.token, input.ip, now);

  const invitation = await liveInvitation(input.token, now);
  if (!invitation) throw new UnauthorizedError(INVALID_LINK_MESSAGE);
  const email = input.email.trim().toLowerCase();
  if (!email) throw new ValidationError(undefined, { email: ["L’adresse e-mail est obligatoire."] });
  if (email !== invitation.application.email) {
    throw new ValidationError(undefined, { email: ["Cette adresse ne correspond pas à celle de la demande."] });
  }

  const last = await getDb().otpChallenge.findFirst({
    where: { invitationId: invitation.id },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (last) {
    const waitMs = last.createdAt.getTime() + settings.codeResendSeconds * 1000 - now.getTime();
    if (waitMs > 0) throw new TooManyRequestsError(Math.ceil(waitMs / 1000));
  }

  try {
    await withTransaction(async (tx) => {
      await tx.otpChallenge.updateMany({
        where: { invitationId: invitation.id, consumedAt: null, invalidatedAt: null },
        data: { invalidatedAt: now },
      });
      const code = generateNumericCode();
      const challenge = await tx.otpChallenge.create({
        data: {
          purpose: "SELLER_INVITATION",
          invitationId: invitation.id,
          email,
          codeHash: hashCode(code, key, invitation.id),
          maxAttempts: settings.codeMaxAttempts,
          expiresAt: new Date(now.getTime() + settings.codeMinutes * MINUTE),
          createdAt: now,
        },
        select: { id: true },
      });
      // The code is never logged nor stored readable: it travels encrypted to the e-mail handler.
      await enqueueEvent(tx, {
        type: INVITATION_EVENTS.codeRequested,
        aggregateType: "seller_application",
        aggregateId: invitation.application.id,
        payload: { applicationId: invitation.application.id, challengeId: challenge.id, sealedCode: encryptSecret(code, key, challenge.id) },
        dedupeKey: `${INVITATION_EVENTS.codeRequested}:${challenge.id}`,
      });
    });
  } catch (error) {
    if (readConstraintViolation(error)?.constraint === LIVE_CODE_RULE) {
      throw new ConflictError("Un code vient d’être envoyé. Consultez votre messagerie avant d’en demander un autre.", { cause: error });
    }
    throw error;
  }
  return { codeMinutes: settings.codeMinutes, resendSeconds: settings.codeResendSeconds };
}

/**
 * Step 2 of the link: the code. A right code is consumed in the same write
 * that checks it is still live, so two simultaneous checks cannot both pass;
 * the link is used up, the company of the application is created if it does
 * not exist yet, and the restricted session is opened. Nothing here activates
 * a seller.
 */
export async function verifyInvitationCode(
  input: { token: string; code: string; ip: string | null },
  now: Date = new Date(),
): Promise<IssuedSession> {
  const key = encryptionKey();
  await countAttempt(input.token, input.ip, now);

  const invitation = await liveInvitation(input.token, now);
  if (!invitation) throw new UnauthorizedError(INVALID_LINK_MESSAGE);
  const code = input.code.replace(/\s/g, "");
  if (!CODE_PATTERN.test(code)) throw new ValidationError(undefined, { code: ["Le code comporte six chiffres."] });

  const challenge = await getDb().otpChallenge.findFirst({
    where: { invitationId: invitation.id, consumedAt: null, invalidatedAt: null },
    select: { id: true, codeHash: true, attempts: true, maxAttempts: true, expiresAt: true },
  });
  if (!challenge) throw new ValidationError(undefined, { code: ["Aucun code n’est en cours : demandez-en un."] });
  if (challenge.expiresAt <= now) throw new ValidationError(undefined, { code: ["Ce code a expiré : demandez-en un nouveau."] });
  if (challenge.attempts >= challenge.maxAttempts) {
    throw new ValidationError(undefined, { code: ["Trop d’essais pour ce code : demandez-en un nouveau."] });
  }

  if (!sameDigest(hashCode(code, key, invitation.id), challenge.codeHash)) {
    const counted = await getDb().otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, invalidatedAt: null, attempts: { lt: challenge.maxAttempts } },
      data: { attempts: { increment: 1 } },
    });
    const left = challenge.maxAttempts - challenge.attempts - 1;
    if (counted.count !== 1 || left <= 0) {
      throw new ValidationError(undefined, { code: ["Code incorrect. Ce code ne fonctionne plus : demandez-en un nouveau."] });
    }
    throw new ValidationError(undefined, { code: [`Code incorrect. Essais restants : ${left}.`] });
  }

  return withTransaction(async (tx) => {
    const consumed = await tx.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, invalidatedAt: null, attempts: { lt: challenge.maxAttempts }, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    const used = await tx.sellerInvitation.updateMany({
      where: { id: invitation.id, status: "SENT" },
      data: { status: "CONSUMED", consumedAt: now },
    });
    if (consumed.count !== 1 || used.count !== 1) throw new UnauthorizedError(INVALID_LINK_MESSAGE);

    const application = invitation.application;
    const company = await tx.sellerCompany.findUnique({ where: { applicationId: application.id }, select: { id: true } });
    if (!company) {
      const created = await tx.sellerCompany.create({
        data: { applicationId: application.id, legalName: application.companyName, contactEmail: application.email, phone: application.phone },
        select: { id: true },
      });
      await tx.statusTransition.create({
        data: { entityType: "SELLER_COMPANY", entityId: created.id, toStatus: "REGISTRATION_IN_PROGRESS" },
      });
    }
    await tx.statusTransition.create({
      data: { entityType: "SELLER_INVITATION", entityId: invitation.id, fromStatus: "SENT", toStatus: "CONSUMED" },
    });
    await recordAudit(tx, {
      actorId: null,
      action: "admissions.invitation.verified",
      entityType: "seller_invitation",
      entityId: invitation.id,
      metadata: { applicationId: application.id },
    });
    return createOnboardingSession(tx, application.id, now);
  });
}

/** The registration reached by a restricted session: this application only. */
export async function getOnboardingRegistration(principal: Principal) {
  if (principal.kind !== "seller_onboarding") throw new UnauthorizedError();
  assertCan("accessOnboarding", principal, principal.sellerApplicationId);
  const application = await getDb().sellerApplication.findUnique({
    where: { id: principal.sellerApplicationId },
    select: { companyName: true, email: true, company: { select: { status: true, legalName: true } } },
  });
  if (!application?.company) throw new NotFoundError();
  return { companyName: application.company.legalName, email: application.email, status: application.company.status };
}

/** At most this many expired links are reported per run; the next run takes the rest. */
const EXPIRED_INVITATIONS_PER_RUN = 100;

/**
 * Scheduled task (lot 21): an invitation link that reached its end unused is
 * reported once to the administrators, who may invite the company again. The
 * duration is the one recorded at its creation (CT-07); nothing is changed on
 * the invitation, which already refuses itself. Running it again finds the
 * event of each link by its key and reports nothing twice.
 */
export async function reportExpiredInvitations(now: Date = new Date()): Promise<{ reported: number }> {
  const expired = await getDb().$queryRaw<{ id: string; application_id: string }[]>`
    SELECT invitation.id, invitation.application_id
    FROM seller_invitations AS invitation
    WHERE invitation.status = 'SENT'
      AND invitation.expires_at <= ${now}
      AND NOT EXISTS (
        SELECT 1 FROM outbox_events AS event
        WHERE event.dedupe_key = ${`${INVITATION_EVENTS.expired}:`} || invitation.id::text
      )
    ORDER BY invitation.expires_at
    LIMIT ${EXPIRED_INVITATIONS_PER_RUN}`;
  for (const invitation of expired) {
    await withTransaction((tx) =>
      enqueueEvent(tx, {
        type: INVITATION_EVENTS.expired,
        aggregateType: "seller_application",
        aggregateId: invitation.application_id,
        payload: { applicationId: invitation.application_id, invitationId: invitation.id },
        dedupeKey: `${INVITATION_EVENTS.expired}:${invitation.id}`,
      }),
    );
  }
  return { reported: expired.length };
}
