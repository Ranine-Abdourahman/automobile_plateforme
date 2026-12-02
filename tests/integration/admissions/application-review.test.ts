import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { ConflictError, ForbiddenError, NotFoundError, ServiceUnavailableError, UnauthorizedError, ValidationError } from "@/core/errors/app-error";
import { processOutboxBatch } from "@/core/events/outbox";
import type { MailMessage, MailTransport } from "@/core/mail/mail-transport";
import {
  APPLICATION_EVENTS,
  APPLICATION_RECEIVED_MESSAGE,
  addApplicationNote,
  admissionEventHandlers,
  availableReviewActions,
  countApplicationsByStatus,
  getApplicationReview,
  listApplications,
  reviewApplication,
  submitSellerApplication,
} from "@/modules/admissions";
import type { Principal } from "@/modules/identity";
import { createAdmin, createCustomer } from "../fixtures";

const db = getDb();
const PAGE = { page: 1, pageSize: 20 };

async function verifiedAdmin(): Promise<Extract<Principal, { kind: "admin" }>> {
  const admin = await createAdmin();
  return { kind: "admin", userId: admin.id, sessionId: "00000000-0000-7000-8000-000000000000", secondFactor: "verified" };
}

function recordingMail(): MailTransport & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return { name: "disabled", configured: true, sent, async send(message) { sent.push(message); return { messageId: `m-${sent.length}` }; } };
}

const refusingMail: MailTransport = {
  name: "disabled",
  configured: false,
  async send() {
    throw new ServiceUnavailableError("mail");
  },
};

async function apply(overrides: Partial<{ companyName: string; email: string; phone: string; locale: "fr" | "en" }> = {}) {
  await submitSellerApplication({ companyName: "Garage Test SARL", email: "contact@garage.example.test", phone: "+25377000001", ip: null, ...overrides });
  return db.sellerApplication.findFirstOrThrow({ where: { email: overrides.email ?? "contact@garage.example.test" }, orderBy: { createdAt: "desc" } });
}

const deliver = (mail: MailTransport) => processOutboxBatch(admissionEventHandlers({ mail }), { retry: { baseSeconds: 0, maxSeconds: 0 } });

describe("a new application", () => {
  it("starts its history and queues its acknowledgement in the same transaction", async () => {
    const application = await apply();

    const transitions = await db.statusTransition.findMany({ where: { entityId: application.id } });
    const events = await db.outboxEvent.findMany({ where: { aggregateId: application.id } });
    expect(transitions).toMatchObject([{ fromStatus: null, toStatus: "RECEIVED", actorId: null }]);
    expect(events).toMatchObject([{ type: APPLICATION_EVENTS.received, status: "PENDING" }]);
  });

  it("queues nothing more when the same address applies again", async () => {
    await apply();
    await apply({ companyName: "Autre nom" });

    expect(await db.outboxEvent.count()).toBe(1);
  });

  it("sends the acknowledgement with the exact sentence, in the language of the page, and notifies every administrator", async () => {
    const [first, second] = await Promise.all([createAdmin(), createAdmin()]);
    const english = await apply({ email: "english@garage.example.test", locale: "en" });
    await apply({ email: "french@garage.example.test" });
    const mail = recordingMail();

    expect(await deliver(mail)).toEqual({ delivered: 2, retried: 0, failed: 0 });

    const toEnglish = mail.sent.find((message) => message.to === "english@garage.example.test");
    const toFrench = mail.sent.find((message) => message.to === "french@garage.example.test");
    expect(toEnglish?.text).toContain(APPLICATION_RECEIVED_MESSAGE.en);
    expect(toFrench?.text).toContain(APPLICATION_RECEIVED_MESSAGE.fr);
    const notified = await db.notification.findMany({ where: { params: { path: ["applicationId"], equals: english.id } } });
    expect(notified.map((n) => n.recipientId).sort()).toEqual([first.id, second.id].sort());
  });

  it("notifies the administrators once even when the event is delivered again", async () => {
    await createAdmin();
    const application = await apply();
    const handlers = admissionEventHandlers({ mail: recordingMail() });
    const event = await db.outboxEvent.findFirstOrThrow({ where: { aggregateId: application.id } });
    const envelope = { id: event.id, type: event.type, aggregateType: event.aggregateType, aggregateId: event.aggregateId, payload: event.payload, attempts: 1 };

    await handlers[APPLICATION_EVENTS.received]!(envelope);
    await handlers[APPLICATION_EVENTS.received]!(envelope);

    expect(await db.notification.count()).toBe(1);
  });

  it("is kept when the e-mail cannot leave, and the failure is visible to the administration", async () => {
    const admin = await verifiedAdmin();
    const application = await apply();

    expect(await deliver(refusingMail)).toEqual({ delivered: 0, retried: 1, failed: 0 });

    const review = await getApplicationReview(admin, application.id);
    expect(review.application.status).toBe("RECEIVED");
    expect(review.emails).toMatchObject([{ type: APPLICATION_EVENTS.received, status: "PENDING", attempts: 1, lastError: "L’envoi d’e-mails n’est pas configuré." }]);
    // The notification of the administrators was written before the e-mail failed.
    expect(await db.notification.count()).toBe(1);
  });
});

describe("the list of applications", () => {
  it("is for administrators who passed the second factor only", async () => {
    const customer = await createCustomer();
    const admin = await createAdmin();

    await expect(listApplications({ kind: "anonymous" }, {}, PAGE)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(listApplications({ kind: "customer", userId: customer.id, sessionId: "s" }, {}, PAGE)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      listApplications({ kind: "admin", userId: admin.id, sessionId: "s", secondFactor: "required" }, {}, PAGE),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("finds an application by company, e-mail or phone, and filters by state", async () => {
    const admin = await verifiedAdmin();
    await apply({ companyName: "Garage Alpha", email: "alpha@example.test", phone: "+25377111111" });
    const beta = await apply({ companyName: "Beta Motors", email: "beta@example.test", phone: "+25377222222" });
    await reviewApplication(admin, beta.id, { action: "start_review", expected: "RECEIVED" });

    const byName = await listApplications(admin, { search: "alpha" }, PAGE);
    const byEmail = await listApplications(admin, { search: "BETA@EXAMPLE" }, PAGE);
    const byPhone = await listApplications(admin, { search: "77 22 22" }, PAGE);
    const inReview = await listApplications(admin, { status: "IN_REVIEW" }, PAGE);

    expect(byName.items.map((item) => item.companyName)).toEqual(["Garage Alpha"]);
    expect(byEmail.items.map((item) => item.companyName)).toEqual(["Beta Motors"]);
    expect(byPhone.items.map((item) => item.companyName)).toEqual(["Beta Motors"]);
    expect(inReview.total).toBe(1);
    expect(await countApplicationsByStatus(admin)).toMatchObject({ RECEIVED: 1, IN_REVIEW: 1 });
  });

  it("is paginated, newest first", async () => {
    const admin = await verifiedAdmin();
    for (let n = 1; n <= 3; n += 1) await apply({ companyName: `Garage ${n}`, email: `g${n}@example.test` });

    const page = await listApplications(admin, {}, { page: 2, pageSize: 2 });

    expect(page).toMatchObject({ total: 3, pageCount: 2 });
    expect(page.items.map((item) => item.companyName)).toEqual(["Garage 1"]);
  });
});

describe("internal notes", () => {
  it("record a contact with its author, and are listed on the application", async () => {
    const admin = await verifiedAdmin();
    const application = await apply();

    await addApplicationNote(admin, application.id, { channel: "PHONE", body: "  Appel au gérant : stock de 12 véhicules.  " });

    const review = await getApplicationReview(admin, application.id);
    expect(review.application.notes).toMatchObject([{ channel: "PHONE", body: "Appel au gérant : stock de 12 véhicules." }]);
  });

  it("refuse an empty note or an unknown channel", async () => {
    const admin = await verifiedAdmin();
    const application = await apply();

    const refused = await addApplicationNote(admin, application.id, { channel: "FAX", body: " " }).catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(ValidationError);
    expect(Object.keys((refused as ValidationError).fieldErrors).sort()).toEqual(["body", "channel"]);
  });

  it("never reach the applicant: no e-mail carries them", async () => {
    const admin = await verifiedAdmin();
    const application = await apply();
    const secret = "NOTE-INTERNE-NE-PAS-ENVOYER";
    await addApplicationNote(admin, application.id, { channel: "OTHER", body: secret });
    await reviewApplication(admin, application.id, { action: "request_information", expected: "RECEIVED", text: "Merci d’envoyer votre registre du commerce." });
    await reviewApplication(admin, application.id, { action: "reject", expected: "INFO_REQUESTED", text: "Pièces non transmises." });
    const mail = recordingMail();

    await deliver(mail);

    expect(mail.sent).toHaveLength(3);
    expect(mail.sent.some((message) => message.text.includes(secret) || message.subject.includes(secret))).toBe(false);
    const payloads = JSON.stringify(await db.outboxEvent.findMany({ select: { payload: true } }));
    expect(payloads).not.toContain(secret);
  });
});

describe("review of an application", () => {
  it("offers the actions allowed by each state", () => {
    expect(availableReviewActions("RECEIVED")).toEqual(["start_review", "request_information", "reject"]);
    expect(availableReviewActions("IN_REVIEW")).toEqual(["request_information", "reject"]);
    expect(availableReviewActions("INFO_REQUESTED")).toEqual(["start_review", "reject"]);
    expect(availableReviewActions("REJECTED")).toEqual([]);
  });

  it("records each change with its author and reason, in the history and the audit log", async () => {
    const admin = await verifiedAdmin();
    const application = await apply();

    await reviewApplication(admin, application.id, { action: "start_review", expected: "RECEIVED" });
    await reviewApplication(admin, application.id, { action: "request_information", expected: "IN_REVIEW", text: "Copie du registre du commerce." });

    const review = await getApplicationReview(admin, application.id);
    expect(review.application.status).toBe("INFO_REQUESTED");
    expect(review.history.map((step) => [step.fromStatus, step.toStatus, step.reason])).toEqual([
      ["IN_REVIEW", "INFO_REQUESTED", "Copie du registre du commerce."],
      ["RECEIVED", "IN_REVIEW", null],
      [null, "RECEIVED", null],
    ]);
    expect(await db.auditLog.count({ where: { entityId: application.id, actorId: admin.userId } })).toBe(2);
  });

  it("sends the request for information to the applicant, in their language", async () => {
    const admin = await verifiedAdmin();
    const application = await apply({ locale: "en" });
    await reviewApplication(admin, application.id, { action: "request_information", expected: "RECEIVED", text: "Trade register copy." });
    const mail = recordingMail();

    await deliver(mail);

    const request = mail.sent.find((message) => message.subject.includes("more information"));
    expect(request?.text).toContain("Trade register copy.");
  });

  it("rejects with a reason, keeps the decision on the application and tells the applicant", async () => {
    const admin = await verifiedAdmin();
    const application = await apply();

    await reviewApplication(admin, application.id, { action: "reject", expected: "RECEIVED", text: "Activité hors du périmètre." });

    const row = await db.sellerApplication.findUniqueOrThrow({ where: { id: application.id } });
    expect(row).toMatchObject({ status: "REJECTED", decidedById: admin.userId, decisionReason: "Activité hors du périmètre." });
    expect(await db.outboxEvent.count({ where: { type: APPLICATION_EVENTS.rejected } })).toBe(1);
  });

  it("needs a text to reject or to ask for information", async () => {
    const admin = await verifiedAdmin();
    const application = await apply();

    for (const action of ["reject", "request_information"]) {
      const refused = await reviewApplication(admin, application.id, { action, expected: "RECEIVED", text: "  " }).catch((error: unknown) => error);
      expect(refused).toBeInstanceOf(ValidationError);
      expect((refused as ValidationError).fieldErrors).toHaveProperty("text");
    }
    expect((await db.sellerApplication.findUniqueOrThrow({ where: { id: application.id } })).status).toBe("RECEIVED");
  });

  it("changes nothing when the application moved since the administrator saw it", async () => {
    const [first, second] = await Promise.all([verifiedAdmin(), verifiedAdmin()]);
    const application = await apply();

    const outcomes = await Promise.allSettled([
      reviewApplication(first, application.id, { action: "reject", expected: "RECEIVED", text: "Motif A." }),
      reviewApplication(second, application.id, { action: "request_information", expected: "RECEIVED", text: "Question B." }),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const refused = outcomes.find((outcome) => outcome.status === "rejected") as PromiseRejectedResult;
    expect(refused.reason).toBeInstanceOf(ConflictError);
    expect(await db.statusTransition.count({ where: { entityId: application.id } })).toBe(2);
    expect(await db.outboxEvent.count({ where: { type: { not: APPLICATION_EVENTS.received } } })).toBe(1);
  });

  it("refuses an action the state does not allow, and an unknown application", async () => {
    const admin = await verifiedAdmin();
    const application = await apply();
    await reviewApplication(admin, application.id, { action: "reject", expected: "RECEIVED", text: "Motif." });

    await expect(reviewApplication(admin, application.id, { action: "start_review", expected: "REJECTED" })).rejects.toBeInstanceOf(ConflictError);
    await expect(
      reviewApplication(admin, "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b", { action: "start_review", expected: "RECEIVED" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(getApplicationReview(admin, "pas-un-identifiant")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("gives no right to publish nor to sell: no seller account exists yet", async () => {
    const admin = await verifiedAdmin();
    const application = await apply();
    await reviewApplication(admin, application.id, { action: "start_review", expected: "RECEIVED" });

    expect(await db.sellerCompany.count()).toBe(0);
    expect(await db.user.count({ where: { role: "SELLER" } })).toBe(0);
  });
});
