import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import type { Prisma } from "@/generated/prisma/client";
import { SQLSTATE, violation } from "../fixtures";

const db = getDb();

/** The rules of lot 21 on the delivery log: one line per e-mail, kept, never its text. */

let sequence = 0;
function line(overrides: Partial<Prisma.EmailDeliveryUncheckedCreateInput> = {}): Prisma.EmailDeliveryUncheckedCreateInput {
  sequence += 1;
  return { dedupeKey: `test:${sequence}`, category: "OPERATIONAL", template: "sales.order.created.customer", recipientEmail: `client-${sequence}@example.test`, ...overrides };
}

const sentNow = () => ({ status: "SENT" as const, attempts: 1, lastAttemptAt: new Date(), sentAt: new Date() });

describe("email deliveries, lot 21", () => {
  it("are one line per key: a second e-mail with the same key is refused", async () => {
    await db.emailDelivery.create({ data: line({ dedupeKey: "same" }) });

    expect(await violation(db.emailDelivery.create({ data: line({ dedupeKey: "same" }) }))).toEqual({ sqlState: SQLSTATE.unique, constraint: "email_deliveries_dedupe_key_key" });
  });

  it("say why and to whom, briefly", async () => {
    expect(await violation(db.emailDelivery.create({ data: line({ template: " " }) }))).toEqual({ sqlState: SQLSTATE.check, constraint: "email_deliveries_template_check" });
    expect(await violation(db.emailDelivery.create({ data: line({ recipientEmail: "" }) }))).toEqual({ sqlState: SQLSTATE.check, constraint: "email_deliveries_recipient_email_check" });
    expect(await violation(db.emailDelivery.create({ data: line({ lastError: "x".repeat(501) }) }))).toEqual({ sqlState: SQLSTATE.check, constraint: "email_deliveries_error_check" });
  });

  it("count attempts from zero and leave PENDING only through one", async () => {
    expect(await violation(db.emailDelivery.create({ data: line({ attempts: -1 }) }))).toEqual({ sqlState: SQLSTATE.check, constraint: "email_deliveries_attempts_check" });
    expect(await violation(db.emailDelivery.create({ data: line({ status: "FAILED" }) }))).toEqual({ sqlState: SQLSTATE.check, constraint: "email_deliveries_attempted_check" });
  });

  it("have a sending date exactly when sent", async () => {
    expect(await violation(db.emailDelivery.create({ data: line({ ...sentNow(), sentAt: null }) }))).toEqual({ sqlState: SQLSTATE.check, constraint: "email_deliveries_sent_check" });
    expect(await violation(db.emailDelivery.create({ data: line({ attempts: 1, lastAttemptAt: new Date(), status: "FAILED", sentAt: new Date() }) }))).toEqual({
      sqlState: SQLSTATE.check,
      constraint: "email_deliveries_sent_check",
    });
  });

  it("point to an existing event and account", async () => {
    expect(await violation(db.emailDelivery.create({ data: line({ eventId: randomUUID() }) }))).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "email_deliveries_event_id_fkey" });
    expect(await violation(db.emailDelivery.create({ data: line({ recipientId: randomUUID() }) }))).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "email_deliveries_recipient_id_fkey" });
  });

  it("stay sent, keep who and why, and are never deleted", async () => {
    const sent = await db.emailDelivery.create({ data: line(sentNow()) });

    expect(await violation(db.emailDelivery.update({ where: { id: sent.id }, data: { status: "FAILED", sentAt: null } }))).toMatchObject({ constraint: "email_deliveries_final_status" });
    expect(await violation(db.emailDelivery.update({ where: { id: sent.id }, data: { template: "autre" } }))).toMatchObject({ constraint: "email_deliveries_write_once" });
    expect(await violation(db.emailDelivery.delete({ where: { id: sent.id } }))).toMatchObject({ constraint: "email_deliveries_no_delete" });
  });

  it("may fail, then succeed on a later attempt", async () => {
    const failed = await db.emailDelivery.create({ data: line({ status: "FAILED", attempts: 1, lastAttemptAt: new Date(), lastError: "ECONNECTION" }) });

    const sent = await db.emailDelivery.update({ where: { id: failed.id }, data: { ...sentNow(), attempts: 2, lastError: null } });

    expect(sent).toMatchObject({ status: "SENT", attempts: 2 });
  });
});
