import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { generatePublicReference } from "@/core/references/public-reference";
import { SQLSTATE, createAdmin, createSale, createStoredFile, violation } from "../fixtures";

const db = getDb();

describe("documents", () => {
  async function documentData(overrides: Record<string, unknown> = {}) {
    const sale = await createSale();
    const file = await createStoredFile();
    return {
      reference: generatePublicReference("document"),
      type: "ORDER_CONFIRMATION" as const,
      fileId: file.id,
      customerId: sale.customer.id,
      orderId: sale.order.id,
      ...overrides,
    };
  }

  it("have exactly one recipient, a customer or a seller", async () => {
    const nobody = await violation(db.document.create({ data: await documentData({ customerId: null }) }));

    expect(nobody).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_recipient_check" });
  });

  it("have a unique public reference", async () => {
    const first = await db.document.create({ data: await documentData() });

    const refused = await violation(db.document.create({ data: await documentData({ reference: first.reference }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "documents_reference_key" });
  });

  it("are permanent once issued", async () => {
    const document = await db.document.create({ data: await documentData() });

    const refused = await violation(db.document.update({ where: { id: document.id }, data: { type: "INVOICE" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_permanent" });
  });
});

describe("notifications", () => {
  it("are not created twice for the same user and the same event", async () => {
    const admin = await createAdmin();
    const data = { recipientId: admin.id, type: "seller.application.received", params: {}, dedupeKey: "application:1" };
    await db.notification.create({ data });

    const refused = await violation(db.notification.create({ data }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "notifications_recipient_id_dedupe_key_key" });
  });

  it("are read by one user without changing what another user sees", async () => {
    const first = await createAdmin();
    const second = await createAdmin();
    const event = { type: "order.created", params: { order: "CMD-DEMO0001" }, dedupeKey: "order:1" };
    const mine = await db.notification.create({ data: { ...event, recipientId: first.id } });
    await db.notification.create({ data: { ...event, recipientId: second.id } });

    await db.notification.update({ where: { id: mine.id }, data: { readAt: new Date() } });

    expect(await db.notification.count({ where: { recipientId: second.id, readAt: null } })).toBe(1);
  });
});

describe("status history and audit log", () => {
  it("keep every transition with its author, date and reason, for ever", async () => {
    const admin = await createAdmin();
    const transition = await db.statusTransition.create({
      data: {
        entityType: "SELLER_COMPANY",
        entityId: "018f0000-0000-7000-8000-000000000001",
        fromStatus: "PENDING_VALIDATION",
        toStatus: "ACTIVE",
        actorId: admin.id,
        reason: "Dossier complet (fictif)",
      },
    });

    const changed = await violation(db.statusTransition.update({ where: { id: transition.id }, data: { reason: "réécrit" } }));
    const removed = await violation(db.statusTransition.delete({ where: { id: transition.id } }));

    expect(changed).toEqual({ sqlState: SQLSTATE.check, constraint: "status_transitions_permanent" });
    expect(removed).toEqual({ sqlState: SQLSTATE.check, constraint: "status_transitions_permanent" });
  });

  it("refuse a transition that changes nothing", async () => {
    const refused = await violation(
      db.statusTransition.create({
        data: { entityType: "ORDER", entityId: "018f0000-0000-7000-8000-000000000002", fromStatus: "CONFIRMED", toStatus: "CONFIRMED" },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "status_transitions_change_check" });
  });

  it("keep the audit log as written: no line is changed or removed", async () => {
    const admin = await createAdmin();
    const line = await db.auditLog.create({
      data: { actorId: admin.id, action: "seller.payout_details.validated", entityType: "seller_payout_details", entityId: "1" },
    });

    const changed = await violation(db.auditLog.update({ where: { id: line.id }, data: { action: "autre.action" } }));
    const removed = await violation(db.auditLog.delete({ where: { id: line.id } }));

    expect(changed).toEqual({ sqlState: SQLSTATE.check, constraint: "audit_logs_permanent" });
    expect(removed).toEqual({ sqlState: SQLSTATE.check, constraint: "audit_logs_permanent" });
  });
});

describe("platform settings", () => {
  it("refuse a key that is not a lower-case dotted name", async () => {
    const refused = await violation(db.platformSetting.create({ data: { key: "Durée OTP", value: 10 } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "platform_settings_key_format_check" });
  });
});
