/**
 * Lot 24, acceptance: the same operation sent several times at once, as two
 * tabs or two team members would. Each call runs in its own transaction on its
 * own connection; the platform must give one effect, and say so to the others.
 * Several rounds raise the chance that the calls really overlap.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { ForbiddenError, NotFoundError } from "@/core/errors/app-error";
import { approveRefund, executeRefund, requestRefund, reviewRefund } from "@/modules/aftersales";
import { addListingMedia, createListingDraft, installLaunchReferential, searchPublicListings, setListingHidden, submitListing } from "@/modules/catalog";
import { approvePayout, preparePayout, recordPayoutExecution, startPayout } from "@/modules/finance";
import type { Principal } from "@/modules/identity";
import { acceptQuote, confirmPayment, declarePayment, getCustomerDashboard, getOwnOrder, rejectPayment, setPaymentMethod } from "@/modules/sales";
import { createSeller, createValidatedPayoutDetails } from "../fixtures";
import { type AdminPrincipal, admin, quoted, recordTestRate, setUpSettings, verifiedCustomer } from "../customers/helpers";

const db = getDb();
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const ROUNDS = 3;
let counter = 0;
const next = () => `${Date.now()}-${++counter}`;
/** Test values only. */
const QUOTE = { price: "1000000", discount: "", fees: [] };

beforeEach(async () => {
  await setUpSettings();
  await recordTestRate("5.0000");
  await setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money", en: "Mobile money" }, instructions: null, isActive: true });
});

/** Runs the same call `times` times at once; answers how many succeeded. */
async function atOnce(times: number, call: () => Promise<unknown>) {
  const results = await Promise.allSettled(Array.from({ length: times }, () => call()));
  return { ok: results.filter((r) => r.status === "fulfilled").length, failed: results.filter((r) => r.status === "rejected").map((r) => (r as PromiseRejectedResult).reason) };
}

async function declared() {
  const sale = await quoted({ quote: QUOTE });
  const { orderReference } = await acceptQuote(sale.customer, { requestReference: sale.reference, versionId: sale.versionId });
  const { paymentReference } = await declarePayment(sale.customer, orderReference, { methodCode: "mobile_money", externalReference: `MM-C-${next()}`, proof: null });
  const order = await db.order.findUniqueOrThrow({ where: { reference: orderReference }, select: { id: true } });
  return { ...sale, orderReference, paymentReference, orderId: order.id };
}

async function paid(team: AdminPrincipal) {
  const sale = await declared();
  await confirmPayment(team, sale.paymentReference);
  return sale;
}

describe("payments confirmed at the same moment (REC07)", () => {
  it("confirms once: one commission, one set of ledger lines, one trace", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const team = await admin();
      const other = await admin();
      // Two team members confirm the same payment at once.
      const again = await declared();
      const race = await Promise.allSettled([confirmPayment(team, again.paymentReference), confirmPayment(other, again.paymentReference)]);
      expect(race.filter((r) => r.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
      expect(await db.commissionSnapshot.count({ where: { orderId: again.orderId } })).toBe(1);
      expect(await db.sellerLedgerEntry.count({ where: { orderId: again.orderId } })).toBe(2);
      expect(await db.auditLog.count({ where: { action: "sales.payment.confirmed", entityId: (await db.payment.findUniqueOrThrow({ where: { reference: again.paymentReference } })).id } })).toBe(1);
    }
  });

  it("never both confirms and rejects the same payment", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const team = await admin();
      const sale = await declared();
      const race = await Promise.allSettled([confirmPayment(team, sale.paymentReference), rejectPayment(team, sale.paymentReference, { reason: "Montant non reçu (fictif)" })]);
      expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const payment = await db.payment.findUniqueOrThrow({ where: { reference: sale.paymentReference }, select: { status: true } });
      const snapshots = await db.commissionSnapshot.count({ where: { orderId: sale.orderId } });
      expect(payment.status === "CONFIRMED" ? snapshots : 0).toBe(payment.status === "CONFIRMED" ? 1 : 0);
      if (payment.status === "REJECTED") expect(snapshots).toBe(0);
    }
  });
});

describe("payouts handled at the same moment (REC09)", () => {
  it("approves, starts and executes a payout once, whoever clicks twice", async () => {
    const team = await admin();
    const sale = await paid(team);
    await db.delivery.create({ data: { orderId: sale.orderId, status: "DELIVERED", deliveredAt: new Date(), recipientName: "Destinataire fictif", deliveryConfirmedById: team.userId, proofJustification: "Remise fictive (test)" } });
    await createValidatedPayoutDetails(sale.vehicle.seller);
    const { reference } = await preparePayout(team, sale.vehicle.seller.id, "DJF");

    expect((await atOnce(4, () => approvePayout(team, reference))).ok).toBe(1);
    expect((await atOnce(4, () => startPayout(team, reference))).ok).toBe(1);
    const execution = { executionReference: `VIR-C-${next()}`, amount: "950000", proof: { originalName: "virement.png", data: PNG } };
    const executed = await atOnce(4, () => recordPayoutExecution(team, reference, execution));
    expect(executed.ok).toBeGreaterThanOrEqual(1);
    const payout = await db.payout.findUniqueOrThrow({ where: { reference }, select: { id: true, status: true } });
    expect(payout.status).toBe("EXECUTED");
    expect(await db.statusTransition.count({ where: { entityType: "PAYOUT", entityId: payout.id, toStatus: "EXECUTED" } })).toBe(1);
    expect(await db.auditLog.count({ where: { action: "finance.payout.executed", entityId: payout.id } })).toBe(1);
  });
});

describe("refunds requested and executed at the same moment (REC11)", () => {
  it("never lets two different requests together exceed what was paid", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const team = await admin();
      const sale = await paid(team);
      const race = await Promise.allSettled([
        requestRefund(team, sale.orderReference, { amount: "600000", reason: "Remboursement fictif A" }),
        requestRefund(team, sale.orderReference, { amount: "600000", reason: "Remboursement fictif B" }),
      ]);
      expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const total = await db.refund.aggregate({ where: { orderId: sale.orderId }, _sum: { amountMinor: true } });
      expect(total._sum.amountMinor).toBe(600_000n);
    }
  });

  it("executes a refund once, even when the execution is recorded twice at once", async () => {
    const team = await admin();
    const sale = await paid(team);
    const { reference } = await requestRefund(team, sale.orderReference, { amount: "100000", reason: "Remboursement fictif" });
    await reviewRefund(team, reference);
    expect((await atOnce(3, () => approveRefund(team, reference))).ok).toBe(1);
    const execution = { executionReference: `REMB-C-${next()}`, amount: "100000", proof: { originalName: "transfert.png", data: PNG } };
    await atOnce(3, () => executeRefund(team, reference, execution));
    const refund = await db.refund.findUniqueOrThrow({ where: { reference }, select: { id: true, status: true } });
    expect(refund.status).toBe("EXECUTED");
    expect(await db.statusTransition.count({ where: { entityId: refund.id, toStatus: "EXECUTED" } })).toBe(1);
    expect(await db.sellerLedgerEntry.count({ where: { orderId: sale.orderId, entryType: "REFUND" } })).toBe(1);
  });
});

describe("one physical unit, two sellers at the same moment (REC06)", () => {
  it("submits a VIN once on the platform when two sellers send it together", async () => {
    await installLaunchReferential(db);
    const category = await db.vehicleCategory.findUniqueOrThrow({ where: { code: "car-suv" } });
    for (let round = 0; round < ROUNDS; round++) {
      const vin = `VF1CNCR${String(round).padStart(10, "0")}`;
      const sellers = await Promise.all([createSeller(), createSeller()]);
      const references = [];
      for (const fixture of sellers) {
        const owner: Principal = { kind: "seller", userId: fixture.user.id, sessionId: "00000000-0000-7000-8000-000000000090", sellerCompanyId: fixture.id, companyStatus: "ACTIVE" };
        const draft = await createListingDraft(owner, {
          categoryId: category.id, brand: "Marque", modelName: "Modèle", modelYear: "2020", condition: "USED", price: "1000000", currencyCode: "DJF",
          locationCity: "Djibouti", locationCountryCode: "DJ", description: "Véhicule fictif.", identifier: vin,
          attributes: { body_type: "suv", mileage_km: "1000", seats: "5", doors: "5", fuel_type: "diesel", transmission: "manual" },
        });
        await addListingMedia(owner, draft.reference, { kind: "PHOTO", originalName: "face.png", data: PNG });
        references.push({ owner, reference: draft.reference });
      }
      const race = await Promise.allSettled(references.map(({ owner, reference }) => submitListing(owner, reference)));
      expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    }
  });
});

describe("isolation and states not yet covered (REC03, REC04, REC05)", () => {
  it("keeps a customer's order and dashboard from another customer, whatever reference is typed", async () => {
    const team = await admin();
    const sale = await paid(team);
    const intruder = await verifiedCustomer();
    await expect(getOwnOrder(intruder, sale.orderReference)).rejects.toBeInstanceOf(NotFoundError);
    const dashboard = await getCustomerDashboard(intruder);
    expect(JSON.stringify(dashboard, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v))).not.toContain(sale.orderReference);
    expect(JSON.stringify(await getCustomerDashboard(sale.customer), (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v))).toContain(sale.orderReference);
  });

  it("refuses a submission to a seller waiting for validation, and hides a hidden listing from a text search", async () => {
    await installLaunchReferential(db);
    const category = await db.vehicleCategory.findUniqueOrThrow({ where: { code: "car-suv" } });
    const fixture = await createSeller();
    const active: Principal = { kind: "seller", userId: fixture.user.id, sessionId: "00000000-0000-7000-8000-000000000091", sellerCompanyId: fixture.id, companyStatus: "ACTIVE" };
    const draft = await createListingDraft(active, {
      categoryId: category.id, brand: "Marquecherchable", modelName: "Modèle", modelYear: "2020", condition: "USED", price: "1000000", currencyCode: "DJF",
      locationCity: "Djibouti", locationCountryCode: "DJ", description: "Véhicule fictif.", identifier: "VF1HDDN0000000001",
      attributes: { body_type: "suv", mileage_km: "1000", seats: "5", doors: "5", fuel_type: "diesel", transmission: "manual" },
    });
    await addListingMedia(active, draft.reference, { kind: "PHOTO", originalName: "face.png", data: PNG });
    await expect(submitListing({ ...active, companyStatus: "PENDING_VALIDATION" }, draft.reference)).rejects.toBeInstanceOf(ForbiddenError);

    await submitListing(active, draft.reference);
    const revision = await db.listingRevision.findFirstOrThrow({ where: { vehicle: { reference: draft.reference }, status: "SUBMITTED" } });
    const { decideListingRevision } = await import("@/modules/catalog");
    await decideListingRevision(await admin(), revision.id, { decision: "approve" });
    const page = { page: 1, pageSize: 20 };
    expect((await searchPublicListings({ query: "Marquecherchable" }, page)).total).toBe(1);
    await setListingHidden(active, draft.reference, true);
    expect((await searchPublicListings({ query: "Marquecherchable" }, page)).total).toBe(0);
  });
});
