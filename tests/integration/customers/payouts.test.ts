/**
 * Payouts to sellers (lot 17, decision BD-02 of 5 December 2026): a sale is
 * payable once its delivery is delivered and no claim of its order is open;
 * one administrator prepares, approves and records the transfer; what the
 * seller owes is deducted from the next payouts. Amounts and rates are
 * explicitly fictitious test values.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { processOutboxBatch } from "@/core/events/outbox";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { generatePublicReference } from "@/core/references/public-reference";
import {
  approvePayout,
  failPayout,
  getPayout,
  getSellerPayouts,
  holdPayout,
  payoutEventHandlers,
  preparePayout,
  recordLedgerAdjustment,
  recordPayoutExecution,
  resumePayout,
  startPayout,
  withdrawPayout,
} from "@/modules/finance";
import type { Principal } from "@/modules/identity";
import { acceptQuote, confirmPayment, declarePayment, setPaymentMethod } from "@/modules/sales";
import { createValidatedPayoutDetails } from "../fixtures";
import { type AdminPrincipal, admin, quoted, recordTestRate, recordingMail, setUpSettings } from "./helpers";

const db = getDb();
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const EXAMPLE = { price: "1000000", discount: "50000", fees: [{ label: "Livraison", amount: "30000" }] };
let counter = 0;
const next = () => `${Date.now()}-${++counter}`;

beforeEach(async () => {
  await setUpSettings();
  await recordTestRate("5.0000");
  await setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money", en: "Mobile money" }, instructions: null, isActive: true });
});

type Setup = Awaited<ReturnType<typeof quoted>>;

/** A sale paid and confirmed: 950 000 sold, 47 500 withheld, 902 500 for the seller. */
async function paidSale(team: AdminPrincipal, setup?: Setup) {
  const sale = setup ?? (await quoted({ quote: EXAMPLE }));
  const { orderReference } = await acceptQuote(sale.customer, { requestReference: sale.reference, versionId: sale.versionId });
  const { paymentReference } = await declarePayment(sale.customer, orderReference, { methodCode: "mobile_money", externalReference: `MM-P-${next()}`, proof: null });
  await confirmPayment(team, paymentReference);
  const order = await db.order.findUniqueOrThrow({ where: { reference: orderReference }, select: { id: true, customerId: true } });
  const seller: Principal = { kind: "seller", userId: sale.vehicle.seller.user.id, sessionId: "00000000-0000-7000-8000-000000000050", sellerCompanyId: sale.vehicle.seller.id, companyStatus: "ACTIVE" };
  return { ...sale, orderReference, order, seller, company: sale.vehicle.seller };
}

/** The delivery of lot 18, written directly: delivered, with its recipient and a justification. */
async function deliver(team: AdminPrincipal, orderId: string) {
  await db.delivery.create({
    data: { orderId, status: "DELIVERED", deliveredAt: new Date(), recipientName: "Destinataire fictif", deliveryConfirmedById: team.userId, proofJustification: "Remise fictive (test)" },
  });
}

async function openClaim(order: { id: string; customerId: string }) {
  return db.claim.create({ data: { reference: generatePublicReference("claim"), orderId: order.id, customerId: order.customerId, reason: "Réclamation fictive", description: "Test" } });
}

/** A delivered sale of a seller with validated payout details. */
async function payableSale(team: AdminPrincipal) {
  const sale = await paidSale(team);
  await deliver(team, sale.order.id);
  await createValidatedPayoutDetails(sale.company);
  return sale;
}

const execute = (team: AdminPrincipal, reference: string, overrides: Partial<Parameters<typeof recordPayoutExecution>[2]> = {}) =>
  recordPayoutExecution(team, reference, { executionReference: `VIR-${next()}`, amount: "902500", proof: { originalName: "virement.png", data: PNG }, ...overrides });

const fields = async (promise: Promise<unknown>) => Object.keys(((await promise.catch((e: unknown) => e)) as ValidationError).fieldErrors);

describe("eligibility", () => {
  it("keeps a sale not delivered out of any payout", async () => {
    const team = await admin();
    const sale = await paidSale(team);

    const { statement, openLines } = await getSellerPayouts(sale.seller);
    expect(statement).toEqual([expect.objectContaining({ currencyCode: "DJF", notEligibleMinor: 902_500n, eligibleMinor: 0n, inPayoutMinor: 0n, paidMinor: 0n })]);
    expect(openLines.map((line) => line.state)).toEqual(["awaiting_delivery", "awaiting_delivery"]);
    await expect(preparePayout(team, sale.company.id, "DJF")).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it("makes a delivered sale payable, unless a claim of its order is open", async () => {
    const team = await admin();
    const sale = await payableSale(team);
    expect((await getSellerPayouts(sale.seller)).statement[0]).toMatchObject({ eligibleMinor: 902_500n, notEligibleMinor: 0n });

    const claim = await openClaim(sale.order);
    expect((await getSellerPayouts(sale.seller)).openLines.map((line) => line.state)).toContain("open_claim");
    await expect(preparePayout(team, sale.company.id, "DJF")).rejects.toBeInstanceOf(BusinessRuleError);

    await db.claim.update({ where: { id: claim.id }, data: { status: "RESOLVED", resolution: "Résolue (fictif)" } });
    expect((await getSellerPayouts(sale.seller)).statement[0]?.eligibleMinor).toBe(902_500n);
  });
});

describe("the cycle of a payout", () => {
  it("prepares, approves, starts and records the transfer with its proof", async () => {
    const team = await admin();
    const sale = await payableSale(team);

    const { reference } = await preparePayout(team, sale.company.id, "DJF");
    expect(await getPayout(team, reference)).toMatchObject({ status: "ELIGIBLE", amountMinor: 902_500n, lines: [{ entryType: "SALE" }, { entryType: "COMMISSION" }] });
    expect((await getSellerPayouts(sale.seller)).statement[0]).toMatchObject({ eligibleMinor: 0n, inPayoutMinor: 902_500n });

    await approvePayout(team, reference);
    await startPayout(team, reference);
    expect(await fields(execute(team, reference, { amount: "900000" }))).toEqual(["amount"]);
    expect(await fields(execute(team, reference, { proof: null }))).toEqual(["proof"]);
    await execute(team, reference, { executionReference: "VIR-FICTIF-0001" });

    const payout = await getPayout(sale.seller, reference);
    expect(payout).toMatchObject({ status: "EXECUTED", executionReference: "VIR-FICTIF-0001", executedAmountMinor: 902_500n, amountMinor: 902_500n });
    expect(payout.payoutDetails?.accountHolderName).toBeTruthy();
    expect(payout.history.map((step) => step.toStatus)).toEqual(["ELIGIBLE", "APPROVED", "IN_PROGRESS", "EXECUTED"]);
    expect((await getSellerPayouts(sale.seller)).statement[0]).toMatchObject({ inPayoutMinor: 0n, paidMinor: 902_500n, eligibleMinor: 0n });

    const mail = recordingMail();
    await processOutboxBatch(payoutEventHandlers({ mail }), { retry: { baseSeconds: 0, maxSeconds: 0 } });
    expect(mail.sent.map((message) => message.subject)).toContain(`Reversement ${reference} : virement effectué`);
  });

  it("takes the same sums once, even when two payouts are prepared at the same time", async () => {
    const team = await admin();
    const sale = await payableSale(team);

    const outcomes = await Promise.allSettled([preparePayout(team, sale.company.id, "DJF"), preparePayout(team, sale.company.id, "DJF")]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(await db.payout.count({ where: { sellerCompanyId: sale.company.id } })).toBe(1);
    expect(await db.payoutAllocation.count({ where: { sellerCompanyId: sale.company.id, releasedAt: null } })).toBe(2);
  });

  it("refuses the approval without validated payout details", async () => {
    const team = await admin();
    const sale = await paidSale(team);
    await deliver(team, sale.order.id);
    const { reference } = await preparePayout(team, sale.company.id, "DJF");

    await expect(approvePayout(team, reference)).rejects.toBeInstanceOf(BusinessRuleError);
    expect((await getPayout(team, reference)).status).toBe("ELIGIBLE");
  });

  it("releases the sums of a failed transfer for a new payout", async () => {
    const team = await admin();
    const sale = await payableSale(team);
    const first = await preparePayout(team, sale.company.id, "DJF");
    await approvePayout(team, first.reference);

    await failPayout(team, first.reference, { reason: "Virement rejeté par l’opérateur (fictif)" });
    await expect(startPayout(team, first.reference)).rejects.toBeInstanceOf(ConflictError);
    const second = await preparePayout(team, sale.company.id, "DJF");

    expect((await getPayout(team, first.reference)).status).toBe("FAILED");
    expect((await getPayout(team, second.reference)).amountMinor).toBe(902_500n);
  });

  it("refuses to approve a payout whose sale got a claim, and lets it be withdrawn", async () => {
    const team = await admin();
    const sale = await payableSale(team);
    const { reference } = await preparePayout(team, sale.company.id, "DJF");
    await openClaim(sale.order);

    await expect(approvePayout(team, reference)).rejects.toBeInstanceOf(BusinessRuleError);
    await holdPayout(team, reference, { reason: "Réclamation en cours" });
    await expect(resumePayout(team, reference)).rejects.toBeInstanceOf(BusinessRuleError);
    await withdrawPayout(team, reference, { reason: "Réclamation ouverte sur la vente" });

    expect((await getPayout(team, reference)).status).toBe("NOT_ELIGIBLE");
    expect(await db.payoutAllocation.count({ where: { releasedAt: null } })).toBe(0);
  });

  it("refuses a transfer reference already used by another payout", async () => {
    const team = await admin();
    const first = await payableSale(team);
    const second = await payableSale(team);
    const a = await preparePayout(team, first.company.id, "DJF");
    const b = await preparePayout(team, second.company.id, "DJF");
    await approvePayout(team, a.reference);
    await approvePayout(team, b.reference);
    await execute(team, a.reference, { executionReference: "VIR-FICTIF-0002" });

    expect(await fields(execute(team, b.reference, { executionReference: "VIR-FICTIF-0002" }))).toEqual(["executionReference"]);
  });
});

describe("what the seller owes after a payout", () => {
  it("deducts it from the next payout, without taking anything from the seller", async () => {
    const team = await admin();
    const first = await payableSale(team);
    const paid = await preparePayout(team, first.company.id, "DJF");
    await approvePayout(team, paid.reference);
    await execute(team, paid.reference);

    // A refund to the customer after the payout: the seller owes the sum (BD-06 sets the amount; fictitious here).
    await recordLedgerAdjustment(team, first.company.id, { currencyCode: "DJF", amount: "95000", direction: "debit", reason: "Remboursement après reversement (fictif)", orderReference: first.orderReference });
    expect((await getSellerPayouts(first.seller)).statement[0]).toMatchObject({ eligibleMinor: -95_000n, paidMinor: 902_500n });
    await expect(preparePayout(team, first.company.id, "DJF")).rejects.toBeInstanceOf(BusinessRuleError);

    const second = await paidSale(team, await quoted({ quote: EXAMPLE, seller: first.company }));
    await deliver(team, second.order.id);
    const { reference } = await preparePayout(team, first.company.id, "DJF");

    const payout = await getPayout(team, reference);
    expect(payout.amountMinor).toBe(807_500n);
    expect(payout.lines.map((line) => line.entryType).sort()).toEqual(["ADJUSTMENT", "COMMISSION", "SALE"]);
  });
});

describe("rights", () => {
  it("leaves every step to the team, and each seller to their own payouts", async () => {
    const team = await admin();
    const mine = await payableSale(team);
    const theirs = await payableSale(team);
    const { reference } = await preparePayout(team, theirs.company.id, "DJF");

    await expect(preparePayout(mine.seller, mine.company.id, "DJF")).rejects.toBeInstanceOf(NotFoundError);
    await expect(approvePayout(mine.seller, reference)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getPayout(mine.seller, reference)).rejects.toBeInstanceOf(NotFoundError);
    expect((await getSellerPayouts(mine.seller)).payouts).toEqual([]);
  });
});
