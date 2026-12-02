import { beforeEach, describe, expect, it } from "vitest";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { BusinessRuleError, ConflictError, TooManyRequestsError, UnauthorizedError, ValidationError } from "@/core/errors/app-error";
import { processOutboxBatch } from "@/core/events/outbox";
import type { MailMessage, MailTransport } from "@/core/mail/mail-transport";
import {
  INVALID_LINK_MESSAGE,
  INVITATION_EVENTS,
  acceptApplication,
  admissionEventHandlers,
  getApplicationReview,
  getOnboardingRegistration,
  inspectInvitation,
  invitationActions,
  readOnboardingSettings,
  requestInvitationCode,
  resendInvitation,
  revokeInvitation,
  setOnboardingSettings,
  submitSellerApplication,
  verifyInvitationCode,
} from "@/modules/admissions";
import { type Principal, resolveOnboardingSession, resolvePrincipal } from "@/modules/identity";
import { createAdmin } from "../fixtures";

const db = getDb();
/** Test values only: CT-07 is not decided. */
const SETTINGS = { invitationHours: 48, codeMinutes: 10, codeMaxAttempts: 3, codeResendSeconds: 60 };
const EMAIL = "contact@garage.example.test";
const HOUR = 3_600_000;

async function verifiedAdmin(): Promise<Extract<Principal, { kind: "admin" }>> {
  const admin = await createAdmin();
  return { kind: "admin", userId: admin.id, sessionId: "00000000-0000-7000-8000-000000000000", secondFactor: "verified" };
}

function recordingMail(): MailTransport & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return { name: "disabled", configured: true, sent, async send(message) { sent.push(message); return { messageId: `m-${sent.length}` }; } };
}

async function deliver() {
  const mail = recordingMail();
  const env = getEnv();
  await processOutboxBatch(admissionEventHandlers({ mail, encryptionKey: env.AUTH_ENCRYPTION_KEY, baseUrl: "http://localhost:3000" }), {
    retry: { baseSeconds: 0, maxSeconds: 0 },
  });
  return mail.sent;
}

const tokenOf = (messages: MailMessage[]) => {
  const match = /\/inscription-vendeur\/([A-Za-z0-9_-]{43})/.exec(messages.find((m) => m.text.includes("/inscription-vendeur/"))?.text ?? "");
  if (!match?.[1]) throw new Error("No invitation link was sent.");
  return match[1];
};
const codeOf = (messages: MailMessage[]) => {
  const match = /: (\d{6})/.exec(messages.find((m) => /code/i.test(m.subject))?.text ?? "");
  if (!match?.[1]) throw new Error("No code was sent.");
  return match[1];
};

async function application(locale: "fr" | "en" = "fr") {
  await submitSellerApplication({ companyName: "Garage Test SARL", email: EMAIL, phone: "+25377000001", ip: null, locale });
  return db.sellerApplication.findFirstOrThrow({ where: { email: EMAIL } });
}

/** An accepted application and the token of its link, as the applicant receives it. */
async function invited() {
  const admin = await verifiedAdmin();
  const app = await application();
  await acceptApplication(admin, app.id, { expected: "RECEIVED" });
  const token = tokenOf(await deliver());
  return { admin, app, token };
}

/** Invited, then a code asked and received. */
async function withCode() {
  const context = await invited();
  await requestInvitationCode({ token: context.token, email: EMAIL, ip: null });
  return { ...context, code: codeOf(await deliver()) };
}

beforeEach(async () => {
  await setOnboardingSettings(SETTINGS, null);
});

describe("settings of decision CT-07", () => {
  it("are refused out of their bounds, and read back as recorded", async () => {
    await expect(setOnboardingSettings({ ...SETTINGS, codeMaxAttempts: 0 }, null)).rejects.toBeInstanceOf(ValidationError);
    expect(await readOnboardingSettings()).toEqual(SETTINGS);
  });

  it("keep acceptance closed while they are not set", async () => {
    await db.platformSetting.deleteMany();
    const admin = await verifiedAdmin();
    const app = await application();

    const refused = await acceptApplication(admin, app.id, { expected: "RECEIVED" }).catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(BusinessRuleError);
    expect((await db.sellerApplication.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("RECEIVED");
    expect(await db.sellerInvitation.count()).toBe(0);
  });
});

describe("first acceptance and invitation (lot 07)", () => {
  it("accepts, records who decided, and sends one link that expires as configured", async () => {
    const admin = await verifiedAdmin();
    const app = await application();
    const before = Date.now();

    await acceptApplication(admin, app.id, { expected: "RECEIVED" });

    const row = await db.sellerApplication.findUniqueOrThrow({ where: { id: app.id }, include: { invitations: true } });
    expect(row).toMatchObject({ status: "ACCEPTED", decidedById: admin.userId });
    expect(row.invitations).toHaveLength(1);
    expect(row.invitations[0]!.status).toBe("SENT");
    const lifetime = row.invitations[0]!.expiresAt.getTime() - before;
    expect(lifetime).toBeGreaterThan(SETTINGS.invitationHours * HOUR - 60_000);
    expect(lifetime).toBeLessThanOrEqual(SETTINGS.invitationHours * HOUR + 60_000);
  });

  it("does not make a seller: no company, no seller account, no right", async () => {
    await invited();

    expect(await db.sellerCompany.count()).toBe(0);
    expect(await db.user.count({ where: { role: "SELLER" } })).toBe(0);
  });

  it("keeps the token out of the database: only its hash, and an encrypted copy for the e-mail", async () => {
    const { token } = await invited();

    const invitation = await db.sellerInvitation.findFirstOrThrow();
    const events = JSON.stringify(await db.outboxEvent.findMany({ select: { payload: true } }));
    const audit = JSON.stringify(await db.auditLog.findMany({ select: { metadata: true } }));
    expect(invitation.tokenHash).not.toContain(token);
    expect(events).not.toContain(token);
    expect(audit).not.toContain(token);
  });

  it("sends the link to the address of the application, in its language", async () => {
    const admin = await verifiedAdmin();
    const app = await application("en");
    await acceptApplication(admin, app.id, { expected: "RECEIVED" });

    const sent = await deliver();

    const invitation = sent.find((message) => message.subject === "Complete your seller registration");
    expect(invitation?.to).toBe(EMAIL);
    expect(await inspectInvitation(tokenOf(sent))).toEqual({ valid: true, companyName: "Garage Test SARL" });
  });

  it("replaces the previous link when a new one is sent", async () => {
    const { admin, app, token: first } = await invited();

    await resendInvitation(admin, app.id);
    const second = tokenOf(await deliver());

    expect(await inspectInvitation(first)).toEqual({ valid: false });
    expect(await inspectInvitation(second)).toMatchObject({ valid: true });
    expect(await db.sellerInvitation.count({ where: { status: "SENT" } })).toBe(1);
  });

  it("does not send a link that was revoked before it left", async () => {
    const admin = await verifiedAdmin();
    const app = await application();
    await acceptApplication(admin, app.id, { expected: "RECEIVED" });
    await revokeInvitation(admin, app.id);

    expect((await deliver()).some((message) => message.text.includes("/inscription-vendeur/"))).toBe(false);
  });

  it("makes a revoked or expired link say the same thing as an unknown one", async () => {
    const { admin, app, token } = await invited();
    const later = new Date(Date.now() + (SETTINGS.invitationHours + 1) * HOUR);

    expect(await inspectInvitation(token, later)).toEqual({ valid: false });
    await revokeInvitation(admin, app.id);
    expect(await inspectInvitation(token)).toEqual({ valid: false });
    expect(await inspectInvitation("inconnu")).toEqual({ valid: false });
  });

  it("offers a new link while the form is not submitted, and no more after", async () => {
    const { admin, app } = await withCode().then(async (context) => {
      await verifyInvitationCode({ token: context.token, code: context.code, ip: null });
      return context;
    });

    const review = await getApplicationReview(admin, app.id);
    expect(invitationActions(review.application)).toEqual({ accept: false, resend: true, revoke: false });
    await db.sellerCompany.updateMany({ data: { status: "PENDING_VALIDATION", submittedAt: new Date() } });
    await expect(resendInvitation(admin, app.id)).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("the code sent from the link (lot 08)", () => {
  it("is sent only to the address of the application", async () => {
    const { token } = await invited();

    const refused = await requestInvitationCode({ token, email: "autre@example.test", ip: null }).catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(ValidationError);
    expect((refused as ValidationError).fieldErrors).toHaveProperty("email");
    expect(await db.otpChallenge.count()).toBe(0);
  });

  it("accepts the address whatever its case", async () => {
    const { token } = await invited();
    await expect(requestInvitationCode({ token, email: `  ${EMAIL.toUpperCase()} `, ip: null })).resolves.toEqual({
      codeMinutes: SETTINGS.codeMinutes,
      resendSeconds: SETTINGS.codeResendSeconds,
    });
  });

  it("is refused on a link that no longer works", async () => {
    const { admin, app, token } = await invited();
    await revokeInvitation(admin, app.id);

    await expect(requestInvitationCode({ token, email: EMAIL, ip: null })).rejects.toThrow(INVALID_LINK_MESSAGE);
  });

  it("is never stored nor queued readable", async () => {
    const { code } = await withCode();

    const challenge = await db.otpChallenge.findFirstOrThrow();
    const events = JSON.stringify(await db.outboxEvent.findMany({ select: { payload: true } }));
    expect(challenge.codeHash).not.toContain(code);
    expect(events).not.toContain(code);
  });

  it("waits the configured delay before another code, which then replaces the first", async () => {
    const { token, code: first } = await withCode();

    await expect(requestInvitationCode({ token, email: EMAIL, ip: null })).rejects.toBeInstanceOf(TooManyRequestsError);

    const later = new Date(Date.now() + (SETTINGS.codeResendSeconds + 1) * 1000);
    await requestInvitationCode({ token, email: EMAIL, ip: null }, later);
    const second = codeOf(await deliver());
    const refused = await verifyInvitationCode({ token, code: first === second ? "000000" : first, ip: null }, later).catch((e: unknown) => e);

    expect(refused).toBeInstanceOf(ValidationError);
    expect(await db.otpChallenge.count({ where: { invalidatedAt: { not: null } } })).toBe(1);
  });

  it("counts wrong codes and stops after the configured number", async () => {
    const { token, code } = await withCode();
    const wrong = code === "123456" ? "654321" : "123456";

    const messages = [];
    for (let attempt = 0; attempt < SETTINGS.codeMaxAttempts; attempt += 1) {
      const refused = (await verifyInvitationCode({ token, code: wrong, ip: null }).catch((e: unknown) => e)) as ValidationError;
      messages.push(refused.fieldErrors.code?.[0]);
    }
    const afterwards = (await verifyInvitationCode({ token, code, ip: null }).catch((e: unknown) => e)) as ValidationError;

    expect(messages).toEqual(["Code incorrect. Essais restants : 2.", "Code incorrect. Essais restants : 1.", "Code incorrect. Ce code ne fonctionne plus : demandez-en un nouveau."]);
    expect(afterwards.fieldErrors.code).toEqual(["Trop d’essais pour ce code : demandez-en un nouveau."]);
  });

  it("expires after the configured time", async () => {
    const { token, code } = await withCode();
    const later = new Date(Date.now() + (SETTINGS.codeMinutes + 1) * 60_000);

    const refused = (await verifyInvitationCode({ token, code, ip: null }, later).catch((e: unknown) => e)) as ValidationError;

    expect(refused.fieldErrors.code).toEqual(["Ce code a expiré : demandez-en un nouveau."]);
  });
});

describe("a right code", () => {
  it("opens a session restricted to this application, without any seller right", async () => {
    const { app, token, code } = await withCode();

    const session = await verifyInvitationCode({ token, code, ip: null });

    const onboarding = await resolveOnboardingSession(session.sessionToken);
    expect(onboarding).toEqual({ kind: "seller_onboarding", sessionId: expect.any(String), sellerApplicationId: app.id });
    // The same token is nobody as an account session: two kinds, never standing in for each other.
    expect(await resolvePrincipal(session.sessionToken)).toEqual({ kind: "anonymous" });
    expect(await getOnboardingRegistration(onboarding)).toMatchObject({ companyName: "Garage Test SARL", status: "REGISTRATION_IN_PROGRESS" });
    expect(await db.user.count({ where: { role: "SELLER" } })).toBe(0);
  });

  it("uses up the link and the code: replaying them opens nothing", async () => {
    const { token, code } = await withCode();
    await verifyInvitationCode({ token, code, ip: null });

    await expect(verifyInvitationCode({ token, code, ip: null })).rejects.toBeInstanceOf(UnauthorizedError);
    expect(await inspectInvitation(token)).toEqual({ valid: false });
    expect(await db.session.count({ where: { scope: "SELLER_ONBOARDING" } })).toBe(1);
  });

  it("opens one session and one company only when checked twice at the same moment", async () => {
    const { token, code } = await withCode();

    const outcomes = await Promise.allSettled([
      verifyInvitationCode({ token, code, ip: null }),
      verifyInvitationCode({ token, code, ip: null }),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(await db.session.count({ where: { scope: "SELLER_ONBOARDING" } })).toBe(1);
    expect(await db.sellerCompany.count()).toBe(1);
  });

  it("keeps the company and its draft when a new link is used after the session ended", async () => {
    const { admin, app, token, code } = await withCode();
    await verifyInvitationCode({ token, code, ip: null });
    const company = await db.sellerCompany.findFirstOrThrow();
    await db.sellerCompany.update({ where: { id: company.id }, data: { city: "Djibouti" } });

    await resendInvitation(admin, app.id);
    const second = tokenOf(await deliver());
    await requestInvitationCode({ token: second, email: EMAIL, ip: null });
    await verifyInvitationCode({ token: second, code: codeOf(await deliver()), ip: null });

    expect(await db.sellerCompany.count()).toBe(1);
    expect((await db.sellerCompany.findFirstOrThrow()).city).toBe("Djibouti");
  });

  it("reaches its own application only", async () => {
    const { token, code } = await withCode();
    const session = await verifyInvitationCode({ token, code, ip: null });
    const onboarding = await resolveOnboardingSession(session.sessionToken);
    const other = await db.sellerApplication.create({ data: { companyName: "Autre", email: "autre@example.test", phone: "+25377000002" } });

    const forged: Principal = { ...(onboarding as Extract<Principal, { kind: "seller_onboarding" }>), sellerApplicationId: other.id };

    await expect(getOnboardingRegistration(forged)).rejects.toThrow();
    await expect(getOnboardingRegistration({ kind: "anonymous" })).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("leaves no code in the audit trail", async () => {
    const { token, code } = await withCode();
    await verifyInvitationCode({ token, code, ip: null });

    const audit = JSON.stringify(await db.auditLog.findMany());
    expect(audit).not.toContain(code);
    expect(await db.outboxEvent.count({ where: { type: INVITATION_EVENTS.codeRequested } })).toBe(1);
  });
});
