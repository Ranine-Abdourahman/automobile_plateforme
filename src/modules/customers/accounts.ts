import { recordAudit } from "@/core/audit/audit-log";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { isLanguage } from "@/core/i18n/language";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  TooManyRequestsError,
  ValidationError,
} from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { type RateLimitRule, takeAttempt } from "@/core/security/rate-limit";
import { encryptSecret } from "@/core/security/secret-box";
import { generateNumericCode, hashCode, sameDigest } from "@/core/security/tokens";
import { SETTINGS_MISSING_MESSAGE, type OnboardingSettings, normalizePhone, readOnboardingSettings } from "@/modules/admissions";
import { type IssuedSession, type Principal, createCustomerAccount } from "@/modules/identity";
import { CUSTOMER_EVENTS } from "./events";

/**
 * The customer account (lot 13, CLI-05): creation, proof of the address by a
 * code, profile with billing and delivery details. The code follows the
 * values of CT-07 (decision of 2 December 2026): the same settings as the
 * seller invitation, read from `platform_settings`.
 */

const MINUTE = 60_000;
const CODE_PATTERN = /^\d{6}$/;
const LIVE_CODE_RULE = "otp_challenges_live_user_key";
const COUNTRY = /^[A-Z]{2}$/;

/** Technical limits against flooding; not business rules. */
const LIMITS = {
  signUpPerIp: { limit: 10, windowSeconds: 60 * 60 },
  codePerAccount: { limit: 20, windowSeconds: 15 * 60 },
} satisfies Record<string, RateLimitRule>;

type CustomerPrincipal = Extract<Principal, { kind: "customer" }>;

function encryptionKey(): string {
  const key = getEnv().AUTH_ENCRYPTION_KEY;
  if (!key) throw new ServiceUnavailableError("encryption");
  return key;
}

async function requireCodeSettings(): Promise<OnboardingSettings> {
  const settings = await readOnboardingSettings();
  if (!settings) throw new BusinessRuleError(SETTINGS_MISSING_MESSAGE, "SETTINGS_MISSING");
  return settings;
}

export function assertCustomer(principal: Principal): asserts principal is CustomerPrincipal {
  if (principal.kind === "customer") return;
  throw new NotFoundError();
}

/** A new code for this account; the previous one stops working. Inside the caller's transaction. */
async function issueCode(tx: DbTransaction, user: { id: string; email: string }, settings: OnboardingSettings, now: Date): Promise<void> {
  const key = encryptionKey();
  await tx.otpChallenge.updateMany({ where: { userId: user.id, consumedAt: null, invalidatedAt: null }, data: { invalidatedAt: now } });
  const code = generateNumericCode();
  const challenge = await tx.otpChallenge.create({
    data: {
      purpose: "EMAIL_VERIFICATION",
      userId: user.id,
      email: user.email,
      codeHash: hashCode(code, key, user.id),
      maxAttempts: settings.codeMaxAttempts,
      expiresAt: new Date(now.getTime() + settings.codeMinutes * MINUTE),
      createdAt: now,
    },
    select: { id: true },
  });
  // The code is never logged nor stored readable: it travels encrypted to the e-mail handler.
  await enqueueEvent(tx, {
    type: CUSTOMER_EVENTS.codeRequested,
    aggregateType: "user",
    aggregateId: user.id,
    payload: { userId: user.id, challengeId: challenge.id, sealedCode: encryptSecret(code, key, challenge.id) },
    dedupeKey: `${CUSTOMER_EVENTS.codeRequested}:${challenge.id}`,
  });
}

/**
 * Creates the account, signs it in and sends the first code, in one
 * transaction: an account never exists without its code on the way.
 */
export async function signUpCustomer(
  input: { email: string; fullName: string; password: string; confirmation: string; phone: string; locale: string | null; ip: string | null },
  now: Date = new Date(),
): Promise<IssuedSession> {
  const settings = await requireCodeSettings();
  encryptionKey();
  if (input.password !== input.confirmation) throw new ValidationError(undefined, { confirmation: ["Les deux saisies ne sont pas identiques."] });
  let phone: string | null = null;
  if (input.phone.trim()) {
    phone = normalizePhone(input.phone);
    if (!phone) throw new ValidationError(undefined, { phone: ["Indiquez le numéro avec son indicatif, par exemple +25377000000."] });
  }
  if (input.ip) await takeAttempt(`customer-sign-up:ip:${input.ip}`, LIMITS.signUpPerIp, now);

  return withTransaction(async (tx) => {
    const account = await createCustomerAccount(
      tx,
      { email: input.email, fullName: input.fullName, password: input.password, phone, locale: isLanguage(input.locale) ? input.locale : null },
      now,
    );
    await issueCode(tx, { id: account.userId, email: account.email }, settings, now);
    return account.session;
  });
}

/** What the customer space shows about the account itself. */
export async function getCustomerAccount(principal: Principal) {
  assertCustomer(principal);
  const user = await getDb().user.findUniqueOrThrow({
    where: { id: principal.userId },
    select: {
      email: true,
      fullName: true,
      phone: true,
      emailVerifiedAt: true,
      customerProfile: {
        select: {
          billingName: true,
          billingAddress: true,
          billingCity: true,
          billingCountryCode: true,
          deliveryAddress: true,
          deliveryCity: true,
          deliveryCountryCode: true,
        },
      },
    },
  });
  const pending = user.emailVerifiedAt
    ? null
    : await getDb().otpChallenge.findFirst({
        where: { userId: principal.userId, purpose: "EMAIL_VERIFICATION" },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true, expiresAt: true },
      });
  return { ...user, lastCode: pending };
}

/** Throws unless the address of the customer is proven: nothing that commits the customer happens before. */
export async function assertVerifiedCustomer(principal: Principal, tx: DbTransaction | null = null): Promise<CustomerPrincipal> {
  assertCustomer(principal);
  const user = await (tx ?? getDb()).user.findUniqueOrThrow({ where: { id: principal.userId }, select: { emailVerifiedAt: true } });
  if (!user.emailVerifiedAt) throw new ForbiddenError("Confirmez d’abord votre adresse e-mail avec le code reçu.");
  return principal;
}

/** Sends a new code, spaced by the configured wait. */
export async function requestCustomerEmailCode(principal: Principal, now: Date = new Date()): Promise<{ codeMinutes: number }> {
  assertCustomer(principal);
  const settings = await requireCodeSettings();
  const user = await getDb().user.findUniqueOrThrow({ where: { id: principal.userId }, select: { id: true, email: true, emailVerifiedAt: true } });
  if (user.emailVerifiedAt) throw new ConflictError("Votre adresse e-mail est déjà confirmée.");
  await takeAttempt(`customer-code:${user.id}`, LIMITS.codePerAccount, now);

  const last = await getDb().otpChallenge.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  if (last) {
    const waitMs = last.createdAt.getTime() + settings.codeResendSeconds * 1000 - now.getTime();
    if (waitMs > 0) throw new TooManyRequestsError(Math.ceil(waitMs / 1000));
  }
  try {
    await withTransaction((tx) => issueCode(tx, user, settings, now));
  } catch (error) {
    if (readConstraintViolation(error)?.constraint === LIVE_CODE_RULE) {
      throw new ConflictError("Un code vient d’être envoyé. Consultez votre messagerie avant d’en demander un autre.", { cause: error });
    }
    throw error;
  }
  return { codeMinutes: settings.codeMinutes };
}

/**
 * Checks the code. A right code is consumed in the same write that checks it
 * is still live, so two simultaneous checks cannot both pass; the address is
 * then recorded as proven, once.
 */
export async function verifyCustomerEmail(principal: Principal, input: { code: string }, now: Date = new Date()): Promise<void> {
  assertCustomer(principal);
  const key = encryptionKey();
  await takeAttempt(`customer-code:${principal.userId}`, LIMITS.codePerAccount, now);
  const code = input.code.replace(/\s/g, "");
  if (!CODE_PATTERN.test(code)) throw new ValidationError(undefined, { code: ["Le code comporte six chiffres."] });

  const user = await getDb().user.findUniqueOrThrow({ where: { id: principal.userId }, select: { emailVerifiedAt: true } });
  if (user.emailVerifiedAt) return;
  const challenge = await getDb().otpChallenge.findFirst({
    where: { userId: principal.userId, purpose: "EMAIL_VERIFICATION", consumedAt: null, invalidatedAt: null },
    select: { id: true, codeHash: true, attempts: true, maxAttempts: true, expiresAt: true },
  });
  if (!challenge) throw new ValidationError(undefined, { code: ["Aucun code n’est en cours : demandez-en un."] });
  if (challenge.expiresAt <= now) throw new ValidationError(undefined, { code: ["Ce code a expiré : demandez-en un nouveau."] });
  if (challenge.attempts >= challenge.maxAttempts) throw new ValidationError(undefined, { code: ["Trop d’essais pour ce code : demandez-en un nouveau."] });

  if (!sameDigest(hashCode(code, key, principal.userId), challenge.codeHash)) {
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

  await withTransaction(async (tx) => {
    const consumed = await tx.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, invalidatedAt: null, attempts: { lt: challenge.maxAttempts }, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) throw new ValidationError(undefined, { code: ["Ce code a expiré : demandez-en un nouveau."] });
    await tx.user.updateMany({ where: { id: principal.userId, emailVerifiedAt: null }, data: { emailVerifiedAt: now } });
    await recordAudit(tx, { actorId: principal.userId, action: "customers.email.verified", entityType: "user", entityId: principal.userId });
  });
}

export type CustomerProfileInput = {
  fullName: string;
  phone: string;
  billingName: string;
  billingAddress: string;
  billingCity: string;
  billingCountryCode: string;
  deliveryAddress: string;
  deliveryCity: string;
  deliveryCountryCode: string;
};

/**
 * Changes the profile. An order keeps the details it was concluded with (its
 * customer snapshot): nothing here reaches an operation already recorded.
 */
export async function updateCustomerProfile(principal: Principal, input: CustomerProfileInput): Promise<void> {
  assertCustomer(principal);
  const fieldErrors: Record<string, string[]> = {};
  const text = (name: keyof CustomerProfileInput, max: number): string | null => {
    const value = input[name].trim().replace(/[ \t]+/g, " ");
    if (value.length > max) fieldErrors[name] = [`${max} caractères au plus.`];
    return value || null;
  };
  const country = (name: "billingCountryCode" | "deliveryCountryCode"): string | null => {
    const value = input[name].trim().toUpperCase();
    if (value && !COUNTRY.test(value)) fieldErrors[name] = ["Choisissez un pays de la liste."];
    return value || null;
  };
  const fullName = text("fullName", 200);
  if (!fullName) fieldErrors.fullName = ["Indiquez votre nom complet."];
  let phone: string | null = null;
  if (input.phone.trim()) {
    phone = normalizePhone(input.phone);
    if (!phone) fieldErrors.phone = ["Indiquez le numéro avec son indicatif, par exemple +25377000000."];
  }
  const profile = {
    billingName: text("billingName", 200),
    billingAddress: text("billingAddress", 500),
    billingCity: text("billingCity", 120),
    billingCountryCode: country("billingCountryCode"),
    deliveryAddress: text("deliveryAddress", 500),
    deliveryCity: text("deliveryCity", 120),
    deliveryCountryCode: country("deliveryCountryCode"),
  };
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  await withTransaction(async (tx) => {
    await tx.user.update({ where: { id: principal.userId }, data: { fullName: fullName!, phone } });
    await tx.customerProfile.update({ where: { userId: principal.userId }, data: profile });
    await recordAudit(tx, { actorId: principal.userId, action: "customers.profile.updated", entityType: "user", entityId: principal.userId });
  });
}
