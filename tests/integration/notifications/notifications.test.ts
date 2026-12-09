import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/core/errors/app-error";
import { type OutboxEventEnvelope, enqueueEvent, processOutboxBatch } from "@/core/events/outbox";
import { MailDeliveryError, type MailMessage, type MailTransport } from "@/core/mail/mail-transport";
import { INVITATION_EVENTS, admissionEventHandlers, reportExpiredInvitations } from "@/modules/admissions";
import { customerEventHandlers, requestCustomerEmailCode } from "@/modules/customers";
import { ANONYMOUS, type Principal } from "@/modules/identity";
import {
  announce,
  countUnreadNotifications,
  getDeliveryOverview,
  listEmailDeliveries,
  listFailedEvents,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  retryFailedEvent,
} from "@/modules/notifications";
import { ORDER_EVENTS, salesEventHandlers } from "@/modules/sales";
import { type SaleFixture, createAdmin, createApplication, createCustomer, createSale } from "../fixtures";
import { type AdminPrincipal, admin, recordingMail, setUpSettings } from "../customers/helpers";

const db = getDb();
const NO_DELAY = { baseSeconds: 0, maxSeconds: 0 };
const PAGE = { page: 1, pageSize: 50 };

/** A provider that can be switched off and on, refusing the way an SMTP server does. */
function switchableMail(): MailTransport & { sent: MailMessage[]; down: boolean; refuse: Set<string> } {
  const transport = {
    name: "smtp" as const,
    configured: true,
    sent: [] as MailMessage[],
    down: true,
    refuse: new Set<string>(),
    async send(message: MailMessage) {
      if (transport.down || transport.refuse.has(message.to)) throw new MailDeliveryError('ECONNECTION answer 421 "Service not available"');
      transport.sent.push(message);
      return { messageId: `<m-${transport.sent.length}@test>` };
    },
  };
  return transport;
}

async function orderCreated(sale: SaleFixture): Promise<void> {
  await withTransaction((tx) =>
    enqueueEvent(tx, {
      type: ORDER_EVENTS.created,
      aggregateType: "order",
      aggregateId: sale.order.id,
      payload: { orderId: sale.order.id },
      dedupeKey: `${ORDER_EVENTS.created}:${sale.order.id}`,
    }),
  );
}

async function envelopeOf(type: string): Promise<OutboxEventEnvelope> {
  const event = await db.outboxEvent.findFirstOrThrow({ where: { type } });
  return { id: event.id, type: event.type, aggregateType: event.aggregateType, aggregateId: event.aggregateId, payload: event.payload, attempts: 1 };
}

const customerOf = (sale: SaleFixture): Principal => ({ kind: "customer", userId: sale.customer.id, sessionId: "00000000-0000-7000-8000-000000000031" });

describe("notifications of an event (lot 21)", () => {
  it("keeps the operation through a provider outage, retries within limits, and sends once when the provider is back", async () => {
    const team: AdminPrincipal = await admin();
    const sale = await createSale();
    await orderCreated(sale);
    const mail = switchableMail();
    const handlers = salesEventHandlers({ mail });
    const options = { retry: NO_DELAY, maxAttempts: 2 };

    expect(await processOutboxBatch(handlers, options)).toEqual({ delivered: 0, retried: 1, failed: 0 });
    // The order is untouched, and both readers already have their notification: it needs no outside service.
    expect(await db.order.findUniqueOrThrow({ where: { id: sale.order.id }, select: { status: true } })).toEqual({ status: sale.order.status });
    expect(await countUnreadNotifications(team)).toBe(1);
    expect(await countUnreadNotifications(customerOf(sale))).toBe(1);
    const line = await db.emailDelivery.findFirstOrThrow();
    expect(line).toMatchObject({ status: "FAILED", attempts: 1, template: "sales.order.created.customer", category: "OPERATIONAL", recipientEmail: sale.customer.user.email });
    expect(line.lastError).toContain("421");

    expect(await processOutboxBatch(handlers, options)).toEqual({ delivered: 0, retried: 0, failed: 1 });
    expect(await processOutboxBatch(handlers, options)).toEqual({ delivered: 0, retried: 0, failed: 0 });
    const failed = await listFailedEvents(team, PAGE);
    expect(failed.items).toMatchObject([{ type: ORDER_EVENTS.created, attempts: 2 }]);
    expect(failed.items[0].lastError).toContain("421");

    await retryFailedEvent(team, failed.items[0].id);
    expect(await db.auditLog.findFirstOrThrow({ where: { action: "notifications.event.retried" } })).toMatchObject({ actorId: team.userId, entityId: failed.items[0].id });
    await expect(retryFailedEvent(team, failed.items[0].id)).rejects.toThrow("n’est plus en échec");

    mail.down = false;
    expect(await processOutboxBatch(handlers, options)).toEqual({ delivered: 1, retried: 0, failed: 0 });
    expect(mail.sent.map((message) => message.to)).toEqual([sale.customer.user.email]);
    expect(await db.emailDelivery.findFirstOrThrow()).toMatchObject({ status: "SENT", attempts: 3, lastError: null, providerMessageId: "<m-1@test>" });
    // No notification twice, whatever the attempts: one per administrator, one for the customer.
    expect(await db.notification.count()).toBe((await db.user.count({ where: { role: "ADMIN" } })) + 1);
  });

  it("sends nothing twice when an event is delivered again", async () => {
    await createAdmin();
    const sale = await createSale();
    await orderCreated(sale);
    const mail = recordingMail();
    const handlers = salesEventHandlers({ mail });
    await processOutboxBatch(handlers, { retry: NO_DELAY });
    const event = await envelopeOf(ORDER_EVENTS.created);

    await handlers[ORDER_EVENTS.created](event);
    await handlers[ORDER_EVENTS.created]({ ...event, attempts: 2 });

    expect(mail.sent).toHaveLength(1);
    expect(await db.notification.count()).toBe((await db.user.count({ where: { role: "ADMIN" } })) + 1);
    expect(await db.emailDelivery.count()).toBe(1);
  });

  it("lets another worker take over an event whose worker stopped after sending, without a second e-mail", async () => {
    const sale = await createSale();
    await orderCreated(sale);
    const mail = recordingMail();
    const handlers = salesEventHandlers({ mail });
    // The first worker sent the e-mail, then stopped before recording the event as done.
    await handlers[ORDER_EVENTS.created](await envelopeOf(ORDER_EVENTS.created));
    await db.outboxEvent.updateMany({ data: { status: "PROCESSING", attempts: 1, lockedAt: new Date(Date.now() - 10 * 60_000) } });
    expect((await getDeliveryOverview(await admin())).staleLocks).toBe(1);

    expect(await processOutboxBatch(handlers, { retry: NO_DELAY, lockTimeoutSeconds: 300 })).toEqual({ delivered: 1, retried: 0, failed: 0 });

    expect(mail.sent).toHaveLength(1);
    expect(await db.outboxEvent.findFirstOrThrow()).toMatchObject({ status: "DONE", attempts: 2 });
  });

  it("tries every address, and a retry sends only the e-mail that had not left", async () => {
    const sale = await createSale();
    await orderCreated(sale);
    const event = await envelopeOf(ORDER_EVENTS.created);
    const other = await createCustomer();
    const mail = switchableMail();
    mail.down = false;
    mail.refuse.add(sale.customer.user.email);
    const announcement = {
      type: "test.announcement",
      params: { reference: sale.order.reference },
      users: [sale.customer.id, other.id],
      mails: [
        { audience: "customer", to: { userId: sale.customer.id, email: sale.customer.user.email, locale: null }, message: { subject: "Sujet", text: "Texte" } },
        { audience: "customer", to: { userId: other.id, email: other.user.email, locale: null }, message: { subject: "Sujet", text: "Texte" } },
      ],
    };

    await expect(announce(mail, event, announcement)).rejects.toBeInstanceOf(MailDeliveryError);
    expect(mail.sent.map((message) => message.to)).toEqual([other.user.email]);

    mail.refuse.clear();
    await announce(mail, event, announcement);
    expect(mail.sent.map((message) => message.to)).toEqual([other.user.email, sale.customer.user.email]);
    expect(await db.notification.count()).toBe(2);
  });
});

describe("the notification centre (lot 21)", () => {
  async function twoReaders() {
    const sale = await createSale();
    await orderCreated(sale);
    await processOutboxBatch(salesEventHandlers({ mail: recordingMail() }), { retry: NO_DELAY });
    const team = await db.user.findFirstOrThrow({ where: { role: "ADMIN" } });
    const teamPrincipal: Principal = { kind: "admin", userId: team.id, sessionId: "00000000-0000-7000-8000-000000000032", secondFactor: "verified" };
    return { sale, customer: customerOf(sale), team: teamPrincipal };
  }

  it("counts per reader, and reading changes the state of its reader only", async () => {
    const { customer, team } = await twoReaders();
    expect(await countUnreadNotifications(customer)).toBe(1);
    expect(await countUnreadNotifications(team)).toBe(1);

    const [own] = (await listNotifications(customer, PAGE)).items;
    // Listing them marked nothing.
    expect(own.readAt).toBeNull();
    const read = await markNotificationRead(customer, own.id);
    expect(read.readAt).not.toBeNull();
    // Reading it again keeps the first date.
    expect((await markNotificationRead(customer, own.id)).readAt).toEqual(read.readAt);

    expect(await countUnreadNotifications(customer)).toBe(0);
    expect(await countUnreadNotifications(team)).toBe(1);
    expect((await listNotifications(customer, PAGE, "unread")).items).toHaveLength(0);
  });

  it("hides the notifications of others: listing, reading and marking all reach only one's own", async () => {
    const { customer, team } = await twoReaders();
    const [teamNotification] = (await listNotifications(team, PAGE)).items;

    expect((await listNotifications(customer, PAGE)).items.map((item) => item.id)).not.toContain(teamNotification.id);
    await expect(markNotificationRead(customer, teamNotification.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(markNotificationRead(customer, "not-an-id")).rejects.toBeInstanceOf(NotFoundError);
    expect(await markAllNotificationsRead(customer)).toBe(1);
    expect(await countUnreadNotifications(team)).toBe(1);
  });

  it("is closed to visitors and to an administrator without the second factor", async () => {
    const { team } = await twoReaders();
    await expect(countUnreadNotifications(ANONYMOUS)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(countUnreadNotifications({ ...team, kind: "admin", secondFactor: "required" } as Principal)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      countUnreadNotifications({ kind: "seller_onboarding", sessionId: "00000000-0000-7000-8000-000000000033", sellerApplicationId: "00000000-0000-7000-8000-000000000034" }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("security messages and the delivery log (lot 21)", () => {
  it("never puts a one-time code in a notification, in the log or in the delivered event", async () => {
    await setUpSettings();
    const customer = await createCustomer();
    const principal: Principal = { kind: "customer", userId: customer.id, sessionId: "00000000-0000-7000-8000-000000000035" };
    await requestCustomerEmailCode(principal);
    const mail = recordingMail();

    await processOutboxBatch(customerEventHandlers({ mail }), { retry: NO_DELAY });

    const code = /\b(\d{6})\b/.exec(mail.sent[0].text)?.[1];
    expect(code).toBeDefined();
    expect(await db.notification.count()).toBe(0);
    const lines = await db.emailDelivery.findMany();
    expect(lines).toMatchObject([{ category: "SECURITY", template: "customers.email_code.requested.customer", status: "SENT" }]);
    const event = await db.outboxEvent.findFirstOrThrow();
    expect(event.status).toBe("DONE");
    expect(Object.keys(event.payload as object)).not.toContain("sealedCode");
    expect(JSON.stringify({ lines, event })).not.toContain(code);
  });

  it("shows the log and the overview to the team only, without the text of any e-mail", async () => {
    const team = await admin();
    const sale = await createSale();
    await orderCreated(sale);
    await processOutboxBatch(salesEventHandlers({ mail: recordingMail() }), { retry: NO_DELAY });

    const log = await listEmailDeliveries(team, PAGE);
    expect(log.items).toHaveLength(1);
    expect(Object.keys(log.items[0])).not.toContain("subject");
    expect(await getDeliveryOverview(team)).toMatchObject({ events: { DONE: 1, FAILED: 0 }, emails: { SENT: 1 } });
    await expect(listEmailDeliveries(customerOf(sale), PAGE)).rejects.toBeInstanceOf(NotFoundError);
    await expect(retryFailedEvent(customerOf(sale), (await db.outboxEvent.findFirstOrThrow()).id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("keeps the log: a sent e-mail stays sent and no line is deleted", async () => {
    const sale = await createSale();
    await orderCreated(sale);
    await processOutboxBatch(salesEventHandlers({ mail: recordingMail() }), { retry: NO_DELAY });
    const line = await db.emailDelivery.findFirstOrThrow();

    await expect(db.emailDelivery.update({ where: { id: line.id }, data: { status: "FAILED" } })).rejects.toThrow("SENT is final");
    await expect(db.emailDelivery.update({ where: { id: line.id }, data: { recipientEmail: "autre@example.test" } })).rejects.toThrow("cannot change");
    await expect(db.emailDelivery.delete({ where: { id: line.id } })).rejects.toThrow("not permitted");
  });
});

describe("expired invitations (lot 21)", () => {
  it("reports an invitation that expired unused once to the team, and not one that was used", async () => {
    const team = await admin();
    const decided = { status: "ACCEPTED" as const, decidedById: team.userId, decidedAt: new Date() };
    const application = await createApplication(decided);
    const used = await createApplication(decided);
    const past = new Date(Date.now() - 60_000);
    const created = new Date(Date.now() - 3 * 24 * 3_600_000);
    const expired = await db.sellerInvitation.create({ data: { applicationId: application.id, tokenHash: "e".repeat(64), expiresAt: past, createdAt: created, createdById: team.userId } });
    await db.sellerInvitation.create({ data: { applicationId: used.id, tokenHash: "u".repeat(64), expiresAt: past, createdAt: created, createdById: team.userId, status: "CONSUMED", consumedAt: created } });

    expect(await reportExpiredInvitations()).toEqual({ reported: 1 });
    expect(await reportExpiredInvitations()).toEqual({ reported: 0 });
    const handlers = admissionEventHandlers({ mail: recordingMail() });
    await processOutboxBatch(handlers, { retry: NO_DELAY });
    await handlers[INVITATION_EVENTS.expired](await envelopeOf(INVITATION_EVENTS.expired));

    const notifications = await listNotifications(team, PAGE);
    expect(notifications.items).toMatchObject([{ type: INVITATION_EVENTS.expired, params: { applicationId: application.id, companyName: application.companyName } }]);
    expect(await db.outboxEvent.findFirstOrThrow({ where: { type: INVITATION_EVENTS.expired } })).toMatchObject({ aggregateId: application.id, payload: { invitationId: expired.id } });
  });
});
