import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { generatePublicReference } from "@/core/references/public-reference";
import {
  SQLSTATE,
  createConfirmedPayment,
  createCustomer,
  createSale,
  createSaleEntry,
  createSeller,
  createStoredFile,
  executedRefundData,
  refundData,
  violation,
} from "../fixtures";

const db = getDb();

/** The rules of lot 19: claims and their messages, the steps of a refund, the cancellation of a paid order. */

function claimData(orderId: string, customerId: string, overrides: Record<string, unknown> = {}) {
  return { reference: generatePublicReference("claim"), orderId, customerId, reason: "DELAY", description: "Description fictive", ...overrides };
}

async function claimOnSale() {
  const sale = await createSale({ order: { status: "CONFIRMED" } });
  const claim = await db.claim.create({ data: claimData(sale.order.id, sale.customer.id) });
  return { sale, claim };
}

describe("claims, lot 19", () => {
  it("wait for the customer or the seller, never for an internal note, and only while awaiting a reply", async () => {
    const { sale } = await claimOnSale();
    const other = await createSale({ customer: sale.customer });

    const internal = await violation(
      db.claim.create({ data: claimData(other.order.id, sale.customer.id, { status: "AWAITING_REPLY", awaitingParty: "INTERNAL" }) }),
    );
    const nobody = await violation(db.claim.create({ data: claimData(other.order.id, sale.customer.id, { status: "AWAITING_REPLY" }) }));
    const notWaiting = await violation(db.claim.create({ data: claimData(other.order.id, sale.customer.id, { awaitingParty: "CUSTOMER" }) }));

    expect(internal).toEqual({ sqlState: SQLSTATE.check, constraint: "claims_awaiting_party_check" });
    expect(nobody).toEqual({ sqlState: SQLSTATE.check, constraint: "claims_awaiting_party_check" });
    expect(notWaiting).toEqual({ sqlState: SQLSTATE.check, constraint: "claims_awaiting_party_check" });
  });

  it("are one in progress per order; a closed claim leaves room for a new one", async () => {
    const { sale, claim } = await claimOnSale();

    const second = await violation(db.claim.create({ data: claimData(sale.order.id, sale.customer.id) }));
    await db.claim.update({
      where: { id: claim.id },
      data: { status: "CLOSED", closureReason: "Motif fictif", closedAt: new Date(), closedById: sale.admin.id },
    });
    const afterClosing = await db.claim.create({ data: claimData(sale.order.id, sale.customer.id) });

    expect(second).toEqual({ sqlState: SQLSTATE.unique, constraint: "claims_one_open_per_order" });
    expect(afterClosing.status).toBe("OPEN");
  });

  it("stay closed once closed, and go back to review when a resolution is disputed", async () => {
    const { sale, claim } = await claimOnSale();
    await db.claim.update({ where: { id: claim.id }, data: { status: "RESOLVED", resolution: "Résolution fictive" } });
    const disputed = await db.claim.update({ where: { id: claim.id }, data: { status: "IN_REVIEW" } });
    await db.claim.update({
      where: { id: claim.id },
      data: { status: "CLOSED", closureReason: "Motif fictif", closedAt: new Date(), closedById: sale.admin.id },
    });

    const reopened = await violation(db.claim.update({ where: { id: claim.id }, data: { status: "OPEN" } }));

    expect(disputed.status).toBe("IN_REVIEW");
    expect(reopened).toEqual({ sqlState: SQLSTATE.check, constraint: "claims_status_transition" });
  });
});

describe("claim messages", () => {
  it("carry a text or a file", async () => {
    const { sale, claim } = await claimOnSale();

    const empty = await violation(db.claimMessage.create({ data: { claimId: claim.id, channel: "CUSTOMER", authorId: sale.customer.id, body: "  " } }));
    const file = await createStoredFile();
    const fileOnly = await db.claimMessage.create({ data: { claimId: claim.id, channel: "CUSTOMER", authorId: sale.customer.id, attachmentFileId: file.id } });

    expect(empty).toEqual({ sqlState: SQLSTATE.check, constraint: "claim_messages_content_check" });
    expect(fileOnly.body).toBeNull();
  });

  it("are written by the customer on their channel, by the seller of the sale on theirs, and internal notes by the team alone", async () => {
    const { sale, claim } = await claimOnSale();
    const stranger = await createCustomer();
    const otherSeller = await createSeller();
    const message = (channel: "CUSTOMER" | "SELLER" | "INTERNAL", authorId: string) =>
      db.claimMessage.create({ data: { claimId: claim.id, channel, authorId, body: "Message fictif" } });

    await message("CUSTOMER", sale.customer.id);
    await message("SELLER", sale.seller.user.id);
    await message("INTERNAL", sale.admin.id);
    await message("SELLER", sale.admin.id);

    const refusals = [
      await violation(message("SELLER", sale.customer.id)),
      await violation(message("INTERNAL", sale.customer.id)),
      await violation(message("CUSTOMER", stranger.id)),
      await violation(message("CUSTOMER", sale.seller.user.id)),
      await violation(message("SELLER", otherSeller.user.id)),
      await violation(message("INTERNAL", sale.seller.user.id)),
    ];

    expect(refusals).toEqual(Array(6).fill({ sqlState: SQLSTATE.check, constraint: "claim_messages_author" }));
  });

  it("are kept as written", async () => {
    const { sale, claim } = await claimOnSale();
    const message = await db.claimMessage.create({ data: { claimId: claim.id, channel: "CUSTOMER", authorId: sale.customer.id, body: "Message fictif" } });

    const changed = await violation(db.claimMessage.update({ where: { id: message.id }, data: { body: "Autre texte" } }));
    const removed = await violation(db.claimMessage.delete({ where: { id: message.id } }));

    expect(changed).toEqual({ sqlState: SQLSTATE.check, constraint: "claim_messages_permanent" });
    expect(removed).toEqual({ sqlState: SQLSTATE.check, constraint: "claim_messages_permanent" });
  });

  it("name their claim, their author and their file", async () => {
    const { sale, claim } = await claimOnSale();
    const missing = "00000000-0000-4000-8000-000000000000";

    const noClaim = await violation(db.claimMessage.create({ data: { claimId: missing, channel: "INTERNAL", authorId: sale.admin.id, body: "Note fictive" } }));
    const noAuthor = await violation(db.claimMessage.create({ data: { claimId: claim.id, channel: "INTERNAL", authorId: missing, body: "Note fictive" } }));
    const noFile = await violation(
      db.claimMessage.create({ data: { claimId: claim.id, channel: "INTERNAL", authorId: sale.admin.id, attachmentFileId: missing } }),
    );

    expect(noClaim).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "claim_messages_claim_id_fkey" });
    // The author is looked up first by the guard; a missing author is refused by it or by the key.
    expect(["claim_messages_author_id_fkey", "claim_messages_author"]).toContain(noAuthor.constraint);
    expect(noFile).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "claim_messages_attachment_file_id_fkey" });
  });
});

describe("refunds, lot 19", () => {
  async function paidSale() {
    const sale = await createSale({ order: { status: "CONFIRMED" } });
    const payment = await createConfirmedPayment(sale);
    return { sale, payment, admin: sale.admin };
  }

  it("go through review and approval before execution, and stay executed or rejected", async () => {
    const { payment, admin } = await paidSale();
    const requested = await db.refund.create({ data: refundData(payment, admin.id) });
    const executed = await db.refund.create({ data: executedRefundData(payment, admin.id, { amountMinor: 200_000n }) });
    const rejected = await db.refund.create({ data: refundData(payment, admin.id, { status: "REJECTED", amountMinor: 50_000n }) });

    const skipped = await violation(
      db.refund.update({ where: { id: requested.id }, data: { status: "APPROVED", approvedById: admin.id, approvedAt: new Date() } }),
    );
    const undone = await violation(db.refund.update({ where: { id: executed.id }, data: { status: "REJECTED" } }));
    const revived = await violation(db.refund.update({ where: { id: rejected.id }, data: { status: "REQUESTED" } }));

    expect(skipped).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_status_transition" });
    expect(undone).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_status_transition" });
    expect(revived).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_status_transition" });
  });

  it("keep the proof of their transfer as given, which names a stored file", async () => {
    const { payment, admin } = await paidSale();
    const proof = await createStoredFile();
    const refund = await db.refund.create({ data: executedRefundData(payment, admin.id, { proofFileId: proof.id }) });
    const other = await createStoredFile();

    const replaced = await violation(db.refund.update({ where: { id: refund.id }, data: { proofFileId: other.id } }));
    const unknown = await violation(
      db.refund.create({ data: executedRefundData(payment, admin.id, { amountMinor: 1_000n, proofFileId: "00000000-0000-4000-8000-000000000000" }) }),
    );

    expect(replaced).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_write_once" });
    expect(unknown).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "refunds_proof_file_id_fkey" });
  });

  it("reach the seller's account only once executed", async () => {
    const { sale, payment, admin } = await paidSale();
    const approved = await db.refund.create({ data: refundData(payment, admin.id, { status: "APPROVED", approvedById: admin.id, approvedAt: new Date() }) });
    const executed = await db.refund.create({ data: executedRefundData(payment, admin.id, { amountMinor: 50_000n }) });

    const early = await violation(createSaleEntry(sale, { entryType: "REFUND", amountMinor: -100_000n, refundId: approved.id }));
    const line = await createSaleEntry(sale, { entryType: "REFUND", amountMinor: -50_000n, refundId: executed.id });

    expect(early).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_ledger_entries_refund_executed" });
    expect(line.amountMinor).toBe(-50_000n);
  });
});

describe("orders, lot 19", () => {
  it("may be cancelled by the team until the hand-over, in transport included", async () => {
    const sale = await createSale({ order: { status: "IN_DELIVERY" } });

    const cancelled = await db.order.update({ where: { id: sale.order.id }, data: { status: "CANCELLED"} });

    expect(cancelled.status).toBe("CANCELLED");
  });

  it("stay delivered once delivered", async () => {
    const sale = await createSale({ order: { status: "DELIVERED" } });

    const refused = await violation(db.order.update({ where: { id: sale.order.id }, data: { status: "CANCELLED"} }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "orders_status_transition" });
  });
});
