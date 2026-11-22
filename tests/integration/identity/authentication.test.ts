import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { ForbiddenError, ServiceUnavailableError, TooManyRequestsError, UnauthorizedError, ValidationError } from "@/core/errors/app-error";
import { createMailTransport } from "@/core/mail/mail-transport";
import { hashToken } from "@/core/security/tokens";
import {
  changePassword,
  requestPasswordReset,
  resetPassword,
  resolveOnboardingSession,
  resolvePrincipal,
  revokeOtherSessions,
  signIn,
  signOut,
} from "@/modules/identity";
import { createAdmin, createApplication, createCustomer, createSeller, minutesFromNow } from "../fixtures";
import { PASSWORD, givePassword, recordingMail, tokenInMail } from "./helpers";

const db = getDb();
const IP = "203.0.113.10";

async function customerWithPassword() {
  const customer = await createCustomer();
  await givePassword(customer.user);
  return customer;
}

async function signedInCustomer() {
  const customer = await customerWithPassword();
  const session = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });
  return { customer, session };
}

describe("sign-in", () => {
  it("opens a session for the right e-mail and password", async () => {
    const customer = await customerWithPassword();

    const session = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });
    const principal = await resolvePrincipal(session.sessionToken);

    expect(session.next).toBe("ready");
    expect(principal).toMatchObject({ kind: "customer", userId: customer.id });
  });

  it("accepts the e-mail whatever its case and the spaces around it", async () => {
    const customer = await customerWithPassword();

    const session = await signIn({ email: `  ${customer.user.email.toUpperCase()} `, password: PASSWORD, ip: IP });

    expect(session.role).toBe("CUSTOMER");
  });

  it("answers the same thing for a wrong password, an unknown e-mail and an account without password", async () => {
    const customer = await customerWithPassword();
    const withoutPassword = await createCustomer();

    const attempts = await Promise.allSettled([
      signIn({ email: customer.user.email, password: "pas-le-bon-mot-de-passe", ip: IP }),
      signIn({ email: "inconnu@example.test", password: PASSWORD, ip: IP }),
      signIn({ email: withoutPassword.user.email, password: PASSWORD, ip: IP }),
    ]);

    const reasons = attempts.map((attempt) => (attempt.status === "rejected" ? attempt.reason : undefined));
    expect(reasons.every((reason) => reason instanceof UnauthorizedError)).toBe(true);
    expect(new Set(reasons.map((reason) => (reason instanceof Error ? reason.message : ""))).size).toBe(1);
    expect(await db.session.count()).toBe(0);
  });

  it("refuses a disabled account, even with the right password", async () => {
    const customer = await customerWithPassword();
    await db.user.update({ where: { id: customer.id }, data: { status: "DISABLED" } });

    await expect(signIn({ email: customer.user.email, password: PASSWORD, ip: IP })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.session.count()).toBe(0);
  });

  it("stores the hash of the session token, never the token", async () => {
    const { session } = await signedInCustomer();

    const stored = await db.session.findFirstOrThrow();
    expect(stored.tokenHash).toBe(hashToken(session.sessionToken));
    expect(JSON.stringify(stored)).not.toContain(session.sessionToken);
  });

  it("slows down guessing: after too many failures for one e-mail, even the right password must wait", async () => {
    const customer = await customerWithPassword();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await signIn({ email: customer.user.email, password: "mauvais-mot-de-passe", ip: IP }).catch(() => undefined);
    }

    await expect(signIn({ email: customer.user.email, password: PASSWORD, ip: IP })).rejects.toBeInstanceOf(TooManyRequestsError);
  });

  it("slows down guessing from one address across many e-mails", async () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await signIn({ email: `cible-${attempt}@example.test`, password: "mauvais-mot-de-passe", ip: IP }).catch(() => undefined);
    }
    const customer = await customerWithPassword();

    await expect(signIn({ email: customer.user.email, password: PASSWORD, ip: IP })).rejects.toBeInstanceOf(TooManyRequestsError);
    await expect(signIn({ email: customer.user.email, password: PASSWORD, ip: "198.51.100.7" })).resolves.toMatchObject({ next: "ready" });
  });

  it("tells an administrator what comes next: setting up the second factor", async () => {
    const admin = await givePassword(await createAdmin());

    const session = await signIn({ email: admin.email, password: PASSWORD, ip: IP });

    expect(session.next).toBe("second_factor_enrollment");
    expect(await resolvePrincipal(session.sessionToken)).toMatchObject({ kind: "admin", secondFactor: "not_enrolled" });
  });
});

describe("sessions", () => {
  it("make an unknown or missing token an anonymous visitor", async () => {
    expect(await resolvePrincipal(undefined)).toEqual({ kind: "anonymous" });
    expect(await resolvePrincipal("jeton-inconnu")).toEqual({ kind: "anonymous" });
  });

  it("end at sign-out, for that browser only", async () => {
    const { customer, session } = await signedInCustomer();
    const other = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });

    await signOut(session.sessionToken);

    expect(await resolvePrincipal(session.sessionToken)).toEqual({ kind: "anonymous" });
    expect(await resolvePrincipal(other.sessionToken)).toMatchObject({ kind: "customer" });
  });

  it("can all be ended at once, except the one in use", async () => {
    const { customer, session } = await signedInCustomer();
    const other = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });
    const principal = await resolvePrincipal(session.sessionToken);

    await revokeOtherSessions(principal);

    expect(await resolvePrincipal(session.sessionToken)).toMatchObject({ kind: "customer" });
    expect(await resolvePrincipal(other.sessionToken)).toEqual({ kind: "anonymous" });
  });

  it("stop working when they reach their end", async () => {
    const { session } = await signedInCustomer();
    const stored = await db.session.findFirstOrThrow();

    const later = new Date(stored.expiresAt.getTime() + 1000);

    expect(await resolvePrincipal(session.sessionToken, later)).toEqual({ kind: "anonymous" });
  });

  it("stop working after a long inactivity, before their end", async () => {
    const { session } = await signedInCustomer();
    const stored = await db.session.findFirstOrThrow();

    const idle = new Date(stored.lastSeenAt.getTime() + 25 * 60 * 60 * 1000);

    expect(idle.getTime()).toBeLessThan(stored.expiresAt.getTime());
    expect(await resolvePrincipal(session.sessionToken, idle)).toEqual({ kind: "anonymous" });
  });

  it("stop working at once when the account is disabled", async () => {
    const { customer, session } = await signedInCustomer();

    await db.user.update({ where: { id: customer.id }, data: { status: "DISABLED" } });

    expect(await resolvePrincipal(session.sessionToken)).toEqual({ kind: "anonymous" });
  });

  it("carry the state of the seller account as it is now, not as it was at sign-in", async () => {
    const seller = await createSeller();
    await givePassword(seller.user);
    const session = await signIn({ email: seller.user.email, password: PASSWORD, ip: IP });

    const before = await resolvePrincipal(session.sessionToken);
    await db.sellerCompany.update({ where: { id: seller.id }, data: { status: "SUSPENDED" } });
    const after = await resolvePrincipal(session.sessionToken);

    expect(before).toMatchObject({ kind: "seller", sellerCompanyId: seller.id, companyStatus: "ACTIVE" });
    expect(after).toMatchObject({ kind: "seller", sellerCompanyId: seller.id, companyStatus: "SUSPENDED" });
  });

  it("keep the restricted session of a registration apart from an account session", async () => {
    const application = await createApplication();
    const token = "t".repeat(43);
    await db.session.create({
      data: {
        scope: "SELLER_ONBOARDING",
        sellerApplicationId: application.id,
        tokenHash: hashToken(token),
        expiresAt: minutesFromNow(30),
      },
    });

    const principal = await resolveOnboardingSession(token);

    expect(principal).toMatchObject({ kind: "seller_onboarding", sellerApplicationId: application.id });
    expect(principal).not.toHaveProperty("userId");
    expect(await resolvePrincipal(token)).toEqual({ kind: "anonymous" });
  });
});

describe("changing a password", () => {
  it("needs the current password", async () => {
    const { session } = await signedInCustomer();
    const principal = await resolvePrincipal(session.sessionToken);

    const attempt = changePassword(principal, { currentPassword: "pas-le-bon", newPassword: "un-nouveau-mot-de-passe-2" });

    await expect(attempt).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("refuses a new password that is too short", async () => {
    const { session } = await signedInCustomer();
    const principal = await resolvePrincipal(session.sessionToken);

    const attempt = changePassword(principal, { currentPassword: PASSWORD, newPassword: "court" });

    await expect(attempt).rejects.toBeInstanceOf(ValidationError);
  });

  it("replaces the password, ends the other sessions and leaves a trace", async () => {
    const { customer, session } = await signedInCustomer();
    const other = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });
    const principal = await resolvePrincipal(session.sessionToken);

    await changePassword(principal, { currentPassword: PASSWORD, newPassword: "un-nouveau-mot-de-passe-2" });

    await expect(signIn({ email: customer.user.email, password: PASSWORD, ip: IP })).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(signIn({ email: customer.user.email, password: "un-nouveau-mot-de-passe-2", ip: IP })).resolves.toBeTruthy();
    expect(await resolvePrincipal(session.sessionToken)).toMatchObject({ kind: "customer" });
    expect(await resolvePrincipal(other.sessionToken)).toEqual({ kind: "anonymous" });
    const trace = await db.auditLog.findFirstOrThrow({ where: { action: "identity.password.changed" } });
    expect(trace).toMatchObject({ actorId: customer.id, entityType: "user", entityId: customer.id });
    expect(JSON.stringify(trace)).not.toContain("un-nouveau-mot-de-passe-2");
  });
});

describe("recovering access", () => {
  it("says plainly that it cannot work while no e-mail provider is configured", async () => {
    const customer = await customerWithPassword();
    const disabledMail = createMailTransport({ MAIL_TRANSPORT: "disabled" });

    const attempt = requestPasswordReset({ email: customer.user.email, ip: IP }, { mail: disabledMail, baseUrl: "https://example.test" });

    await expect(attempt).rejects.toBeInstanceOf(ServiceUnavailableError);
    expect(await db.passwordResetToken.count()).toBe(0);
  });

  it("sends a link to the account, and stores only the hash of its token", async () => {
    const customer = await customerWithPassword();
    const mail = recordingMail();

    await requestPasswordReset({ email: customer.user.email, ip: IP }, { mail, baseUrl: "https://example.test" });

    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.to).toBe(customer.user.email);
    const token = tokenInMail(mail.sent[0]);
    const stored = await db.passwordResetToken.findFirstOrThrow();
    expect(stored.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it("answers the same for an unknown e-mail, and sends nothing", async () => {
    const mail = recordingMail();

    await expect(
      requestPasswordReset({ email: "inconnu@example.test", ip: IP }, { mail, baseUrl: "https://example.test" }),
    ).resolves.toBeUndefined();

    expect(mail.sent).toHaveLength(0);
    expect(await db.passwordResetToken.count()).toBe(0);
  });

  it("sets the new password, ends every session and works once", async () => {
    const { customer, session } = await signedInCustomer();
    const mail = recordingMail();
    await requestPasswordReset({ email: customer.user.email, ip: IP }, { mail, baseUrl: "https://example.test" });
    const token = tokenInMail(mail.sent[0]);

    await resetPassword({ token, newPassword: "mot-de-passe-retrouve-3" });

    await expect(signIn({ email: customer.user.email, password: "mot-de-passe-retrouve-3", ip: IP })).resolves.toBeTruthy();
    expect(await resolvePrincipal(session.sessionToken)).toEqual({ kind: "anonymous" });
    await expect(resetPassword({ token, newPassword: "encore-un-autre-mot-4" })).rejects.toBeInstanceOf(UnauthorizedError);
    expect(await db.auditLog.count({ where: { action: "identity.password.reset" } })).toBe(1);
  });

  it("retires the previous link when a new one is asked", async () => {
    const customer = await customerWithPassword();
    const mail = recordingMail();
    await requestPasswordReset({ email: customer.user.email, ip: IP }, { mail, baseUrl: "https://example.test" });
    await requestPasswordReset({ email: customer.user.email, ip: IP }, { mail, baseUrl: "https://example.test" });

    const [first, second] = mail.sent.map(tokenInMail);

    await expect(resetPassword({ token: first ?? "", newPassword: "mot-de-passe-retrouve-3" })).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(resetPassword({ token: second ?? "", newPassword: "mot-de-passe-retrouve-3" })).resolves.toBeUndefined();
  });

  it("refuses an expired link and an unknown one with the same answer", async () => {
    const customer = await customerWithPassword();
    const mail = recordingMail();
    await requestPasswordReset({ email: customer.user.email, ip: IP }, { mail, baseUrl: "https://example.test" });
    const token = tokenInMail(mail.sent[0]);
    const stored = await db.passwordResetToken.findFirstOrThrow();
    const afterExpiry = new Date(stored.expiresAt.getTime() + 1000);

    const expired = await resetPassword({ token, newPassword: "mot-de-passe-retrouve-3" }, { now: afterExpiry }).catch((error: unknown) => error);
    const unknown = await resetPassword({ token: "x".repeat(43), newPassword: "mot-de-passe-retrouve-3" }).catch((error: unknown) => error);

    expect(expired).toBeInstanceOf(UnauthorizedError);
    expect(unknown).toBeInstanceOf(UnauthorizedError);
    expect(expired instanceof Error && unknown instanceof Error && expired.message === unknown.message).toBe(true);
  });

  it("slows down repeated requests for one e-mail", async () => {
    const customer = await customerWithPassword();
    const mail = recordingMail();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await requestPasswordReset({ email: customer.user.email, ip: IP }, { mail, baseUrl: "https://example.test" });
    }

    const attempt = requestPasswordReset({ email: customer.user.email, ip: IP }, { mail, baseUrl: "https://example.test" });

    await expect(attempt).rejects.toBeInstanceOf(TooManyRequestsError);
    expect(mail.sent).toHaveLength(3);
  });
});
