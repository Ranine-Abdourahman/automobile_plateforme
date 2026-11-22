/**
 * What an attacker who can send many requests at once, or who holds only part
 * of what an account needs, must not be able to do.
 */
import { randomBytes, scryptSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { ConflictError, ForbiddenError, TooManyRequestsError, UnauthorizedError } from "@/core/errors/app-error";
import { purgeExpiredAttempts, releaseAttempt, takeAttempt } from "@/core/security/rate-limit";
import { hashToken } from "@/core/security/tokens";
import { totpCode } from "@/core/security/totp";
import {
  beginSecondFactorEnrollment,
  changePassword,
  confirmSecondFactorEnrollment,
  requestPasswordReset,
  resetPassword,
  resolveOnboardingSession,
  resolvePrincipal,
  revokeOtherSessions,
  signIn,
} from "@/modules/identity";
import { createAdmin, createApplication, createCustomer, minutesFromNow } from "../fixtures";
import { ENCRYPTION_KEY, PASSWORD, givePassword, recordingMail, tokenInMail } from "./helpers";

const db = getDb();
const IP = "203.0.113.10";
const secondFactor = { encryptionKey: ENCRYPTION_KEY, issuer: "Marketplace (test)" };
const recovery = () => ({ mail: recordingMail(), baseUrl: "https://example.test" });

function countByKind(outcomes: PromiseSettledResult<unknown>[]) {
  const reasons = outcomes.flatMap((outcome) => (outcome.status === "rejected" ? [outcome.reason] : []));
  return {
    fulfilled: outcomes.filter((outcome) => outcome.status === "fulfilled").length,
    unauthorized: reasons.filter((reason) => reason instanceof UnauthorizedError).length,
    limited: reasons.filter((reason) => reason instanceof TooManyRequestsError).length,
  };
}

describe("attempt counters", () => {
  const rule = { limit: 3, windowSeconds: 60 };

  it("let exactly the allowed number of simultaneous attempts through", async () => {
    const outcomes = await Promise.allSettled(Array.from({ length: 12 }, () => takeAttempt("burst:demo", rule)));

    expect(countByKind(outcomes)).toMatchObject({ fulfilled: 3, limited: 9 });
  });

  it("give an attempt back when it turns out to be legitimate", async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await takeAttempt("refund:demo", rule);
      await releaseAttempt("refund:demo", rule);
    }

    await expect(takeAttempt("refund:demo", rule)).resolves.toBeUndefined();
  });

  it("forget the windows that are long past, so the table does not grow for ever", async () => {
    const now = new Date("2026-11-22T12:00:00Z");
    await db.rateLimitCounter.createMany({
      data: [
        { key: "old:demo", windowStart: new Date("2026-11-20T12:00:00Z") },
        { key: "recent:demo", windowStart: new Date("2026-11-22T11:59:00Z") },
      ],
    });

    const removed = await purgeExpiredAttempts(now);

    expect(removed).toBe(1);
    expect((await db.rateLimitCounter.findMany()).map((counter) => counter.key)).toEqual(["recent:demo"]);
  });
});

describe("a burst of sign-in attempts", () => {
  it("is cut at the limit even when every request arrives at the same moment", async () => {
    const customer = await createCustomer();
    await givePassword(customer.user);

    const outcomes = await Promise.allSettled(
      Array.from({ length: 12 }, () => signIn({ email: customer.user.email, password: "mauvais-mot-de-passe", ip: null })),
    );

    expect(countByKind(outcomes)).toEqual({ fulfilled: 0, unauthorized: 5, limited: 7 });
  });

  it("does not count the sign-ins that succeed", async () => {
    const customer = await createCustomer();
    await givePassword(customer.user);

    for (let attempt = 0; attempt < 7; attempt += 1) {
      await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });
    }

    await expect(signIn({ email: customer.user.email, password: PASSWORD, ip: IP })).resolves.toMatchObject({ next: "ready" });
  });
});

describe("a password stored with an older, cheaper setting", () => {
  /** A hash as this application would have written it before the cost was raised. */
  function olderHash(password: string): string {
    const salt = randomBytes(16);
    const key = scryptSync(password, salt, 32, { N: 32_768, r: 8, p: 1, maxmem: 256 * 32_768 * 8 });
    return ["scrypt", 32_768, 8, 1, salt.toString("base64url"), key.toString("base64url")].join("$");
  }

  it("still opens the account, and is rewritten with the current setting at that sign-in", async () => {
    const customer = await createCustomer();
    await db.userCredential.create({ data: { userId: customer.id, passwordHash: olderHash(PASSWORD) } });

    await expect(signIn({ email: customer.user.email, password: PASSWORD, ip: IP })).resolves.toMatchObject({ next: "ready" });

    const stored = await db.userCredential.findUniqueOrThrow({ where: { userId: customer.id } });
    expect(stored.passwordHash).toMatch(/^scrypt\$32768\$8\$3\$/);
    await expect(signIn({ email: customer.user.email, password: PASSWORD, ip: IP })).resolves.toBeTruthy();
  });
});

describe("setting up the authenticator app twice at the same moment", () => {
  it("never fails with an unexplained error, and leaves one pending set-up", async () => {
    const admin = await givePassword(await createAdmin());
    const session = await signIn({ email: admin.email, password: PASSWORD, ip: IP });
    const principal = await resolvePrincipal(session.sessionToken);

    const outcomes = await Promise.allSettled([
      beginSecondFactorEnrollment(principal, secondFactor),
      beginSecondFactorEnrollment(principal, secondFactor),
    ]);

    const failures = outcomes.flatMap((outcome) => (outcome.status === "rejected" ? [outcome.reason] : []));
    expect(outcomes.some((outcome) => outcome.status === "fulfilled")).toBe(true);
    expect(failures.every((failure) => failure instanceof ConflictError)).toBe(true);
    expect(await db.userSecondFactor.count({ where: { userId: admin.id } })).toBe(1);
  });
});

describe("an administrator session that has not passed the second factor", () => {
  async function unverifiedAdminSession() {
    const admin = await givePassword(await createAdmin());
    const first = await signIn({ email: admin.email, password: PASSWORD, ip: IP });
    const firstPrincipal = await resolvePrincipal(first.sessionToken);
    const { secret } = await beginSecondFactorEnrollment(firstPrincipal, secondFactor);
    await confirmSecondFactorEnrollment(firstPrincipal, totpCode(secret, Date.now()), secondFactor);

    // Someone who only has the password signs in: the second factor is still required.
    const intruder = await signIn({ email: admin.email, password: PASSWORD, ip: IP });
    return { admin, verified: first, intruder: await resolvePrincipal(intruder.sessionToken) };
  }

  it("cannot change the password of the account", async () => {
    const { admin, intruder } = await unverifiedAdminSession();

    const attempt = changePassword(intruder, { currentPassword: PASSWORD, newPassword: "mot-de-passe-du-voleur-1" });

    await expect(attempt).rejects.toBeInstanceOf(ForbiddenError);
    await expect(signIn({ email: admin.email, password: PASSWORD, ip: IP })).resolves.toBeTruthy();
  });

  it("cannot close the sessions of the real administrator", async () => {
    const { verified, intruder } = await unverifiedAdminSession();

    await expect(revokeOtherSessions(intruder)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await resolvePrincipal(verified.sessionToken)).toMatchObject({ kind: "admin", secondFactor: "verified" });
  });
});

describe("recovery links", () => {
  it("answer normally when two requests for the same account arrive at the same moment", async () => {
    const customer = await createCustomer();
    await givePassword(customer.user);
    const dependencies = recovery();

    const outcomes = await Promise.allSettled([
      requestPasswordReset({ email: customer.user.email, ip: null }, dependencies),
      requestPasswordReset({ email: customer.user.email, ip: null }, dependencies),
    ]);

    expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await db.passwordResetToken.count({ where: { userId: customer.id, usedAt: null } })).toBe(1);
  });

  it("stop working once the password was changed by its owner", async () => {
    const customer = await createCustomer();
    await givePassword(customer.user);
    const dependencies = recovery();
    await requestPasswordReset({ email: customer.user.email, ip: null }, dependencies);
    const stolenLink = tokenInMail(dependencies.mail.sent[0]);
    const session = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });

    await changePassword(await resolvePrincipal(session.sessionToken), {
      currentPassword: PASSWORD,
      newPassword: "le-nouveau-mot-de-passe-7",
    });

    const attempt = resetPassword({ token: stolenLink, newPassword: "mot-de-passe-du-voleur-1" });
    await expect(attempt).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("do not make the answer wait for the e-mail, which would tell that the account exists", async () => {
    const customer = await createCustomer();
    await givePassword(customer.user);
    const mail = recordingMail();
    const later: Array<() => Promise<void>> = [];

    await requestPasswordReset(
      { email: customer.user.email, ip: null },
      { mail, baseUrl: "https://example.test", defer: (work) => later.push(work) },
    );

    // Nothing that depends on the account has happened yet: no link, no message.
    expect(await db.passwordResetToken.count()).toBe(0);
    expect(mail.sent).toHaveLength(0);

    await Promise.all(later.map((work) => work()));

    expect(await db.passwordResetToken.count({ where: { userId: customer.id, usedAt: null } })).toBe(1);
    expect(mail.sent).toHaveLength(1);
  });

  it("put off the same amount of work for an address that has no account", async () => {
    const mail = recordingMail();
    const later: Array<() => Promise<void>> = [];

    await requestPasswordReset(
      { email: "inconnu@example.test", ip: null },
      { mail, baseUrl: "https://example.test", defer: (work) => later.push(work) },
    );

    expect(later).toHaveLength(1);
    await Promise.all(later.map((work) => work()));
    expect(mail.sent).toHaveLength(0);
  });

  it("answer the same when the e-mail provider fails", async () => {
    const customer = await createCustomer();
    await givePassword(customer.user);
    const failingMail = {
      ...recordingMail(),
      send: async () => {
        throw new Error("the provider does not answer");
      },
    };

    const attempt = requestPasswordReset({ email: customer.user.email, ip: null }, { mail: failingMail, baseUrl: "https://example.test" });

    await expect(attempt).resolves.toBeUndefined();
  });
});

describe("the registration session and the account session", () => {
  async function onboardingToken() {
    const application = await createApplication();
    const token = "o".repeat(43);
    await db.session.create({
      data: {
        scope: "SELLER_ONBOARDING",
        sellerApplicationId: application.id,
        tokenHash: hashToken(token),
        expiresAt: minutesFromNow(30),
      },
    });
    return { application, token };
  }

  it("are read from two different places: a registration token is nobody in the account cookie", async () => {
    const { application, token } = await onboardingToken();

    expect(await resolvePrincipal(token)).toEqual({ kind: "anonymous" });
    expect(await resolveOnboardingSession(token)).toMatchObject({
      kind: "seller_onboarding",
      sellerApplicationId: application.id,
    });
  });

  it("do not let an account token open a registration", async () => {
    const customer = await createCustomer();
    await givePassword(customer.user);
    const session = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });

    expect(await resolveOnboardingSession(session.sessionToken)).toEqual({ kind: "anonymous" });
  });
});
