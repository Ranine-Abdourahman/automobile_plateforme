/**
 * Cancellations, claims and refunds (lot 19, decision BD-06 of 6 December
 * 2026): the team cancels a paid order until the hand-over; a refund is
 * requested, checked, approved and executed with its proof; the seller's
 * share of it is pro rata, net of the commission given back, and deducted
 * from the next payouts when the sale was already paid out. Amounts and rates
 * are explicitly fictitious test values.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { processOutboxBatch } from "@/core/events/outbox";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import {
  NOTIFICATION_CLAIM_ANSWERED,
  NOTIFICATION_CLAIM_OPENED,
  NOTIFICATION_REFUND_AFTER_PAYOUT,
  addClaimMessage,
  afterSalesEventHandlers,
  approveRefund,
  askClaimReply,
  closeClaim,
  executeRefund,
  getClaimForAdmin,
  getOwnClaim,
  getRefund,
  getSellerClaim,
  openClaim,
  recordRefundFailure,
  rejectRefund,
  requestRefund,
  resolveClaim,
  reviewRefund,
} from "@/modules/aftersales";
import { customerEventHandlers } from "@/modules/customers";
import { approvePayout, getSellerPayouts, payoutEventHandlers, preparePayout, recordPayoutExecution } from "@/modules/finance";
import { type Principal, authorizeFileRead } from "@/modules/identity";
import {
  acceptQuote,
  cancelOrder,
  confirmPayment,
  declarePayment,
  getOwnOrder,
  paymentEventHandlers,
  releaseVehicleAfterCheck,
  salesEventHandlers,
  setPaymentMethod,
} from "@/modules/sales";
import { createSeller, createValidatedPayoutDetails } from "../fixtures";
import { type AdminPrincipal, admin, quoted, recordTestRate, recordingMail, setUpSettings, verifiedCustomer } from "./helpers";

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

/** A sale paid and confirmed: 980 000 received, 950 000 sold, 47 500 withheld, 902 500 for the seller. */
async function paidSale(team: AdminPrincipal, setup?: Setup) {
  const sale = setup ?? (await quoted({ quote: EXAMPLE }));
  const { orderReference } = await acceptQuote(sale.customer, { requestReference: sale.reference, versionId: sale.versionId });
  const { paymentReference } = await declarePayment(sale.customer, orderReference, { methodCode: "mobile_money", externalReference: `MM-P-${next()}`, proof: null });
  await confirmPayment(team, paymentReference);
  const order = await db.order.findUniqueOrThrow({ where: { reference: orderReference }, select: { id: true, vehicleId: true } });
  const seller: Principal = { kind: "seller", userId: sale.vehicle.seller.user.id, sessionId: "00000000-0000-7000-8000-000000000060", sellerCompanyId: sale.vehicle.seller.id, companyStatus: "ACTIVE" };
  return { ...sale, orderReference, order, seller, company: sale.vehicle.seller };
}

/** The delivery of lot 18, written directly: delivered, with its recipient and a justification. */
async function delivered(team: AdminPrincipal, orderId: string) {
  await db.delivery.create({
    data: { orderId, status: "DELIVERED", deliveredAt: new Date(), recipientName: "Destinataire fictif", deliveryConfirmedById: team.userId, proofJustification: "Remise fictive (test)" },
  });
}

/** Requests, checks, approves and executes a refund; answers with its reference. */
async function refund(team: AdminPrincipal, orderReference: string, amount: string, claimReference?: string) {
  const { reference } = await requestRefund(team, orderReference, { amount, reason: "Remboursement fictif (test)", claimReference });
  await reviewRefund(team, reference);
  await approveRefund(team, reference);
  await executeRefund(team, reference, { executionReference: `REMB-${next()}`, amount, proof: { originalName: "transfert.png", data: PNG } });
  return reference;
}

const vehicleStatus = async (vehicleId: string) => (await db.vehicle.findUniqueOrThrow({ where: { id: vehicleId }, select: { commercialStatus: true } })).commercialStatus;
const refundLines = (orderId: string) => db.sellerLedgerEntry.findMany({ where: { orderId, entryType: "REFUND" }, select: { amountMinor: true } });
const fields = async (promise: Promise<unknown>) => Object.keys(((await promise.catch((e: unknown) => e)) as ValidationError).fieldErrors);

/** Delivers every queued event; answers with the e-mails sent. */
async function deliverEvents() {
  const mail = recordingMail();
  const options = { mail, baseUrl: "http://localhost:3000" };
  await processOutboxBatch(
    { ...customerEventHandlers(options), ...salesEventHandlers(options), ...paymentEventHandlers(options), ...payoutEventHandlers(options), ...afterSalesEventHandlers(options) },
    { retry: { baseSeconds: 0, maxSeconds: 0 } },
  );
  return mail.sent;
}

describe("cancellation", () => {
  it("frees the vehicle of an order cancelled before its payment, with nothing to refund", async () => {
    const team = await admin();
    const sale = await quoted({ quote: EXAMPLE });
    const { orderReference } = await acceptQuote(sale.customer, { requestReference: sale.reference, versionId: sale.versionId });

    await cancelOrder(team, orderReference, { reason: "Client injoignable (fictif)" });

    expect(await vehicleStatus(sale.vehicle.id)).toBe("AVAILABLE");
    await expect(requestRefund(team, orderReference, { amount: "1000", reason: "Test" })).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it("ends a paid order before the hand-over, keeps its vehicle sold until checked, and refunds it in full", async () => {
    const team = await admin();
    const sale = await paidSale(team);

    await cancelOrder(team, sale.orderReference, { reason: "Véhicule indisponible (fictif)" });
    expect(await vehicleStatus(sale.order.vehicleId)).toBe("SOLD");
    expect((await getSellerPayouts(sale.seller)).openLines.map((line) => line.state)).toEqual(["cancelled", "cancelled"]);
    await expect(cancelOrder(team, sale.orderReference, { reason: "Encore" })).rejects.toBeInstanceOf(BusinessRuleError);

    expect(await fields(releaseVehicleAfterCheck(team, sale.orderReference, { note: " " }))).toEqual(["note"]);
    await releaseVehicleAfterCheck(team, sale.orderReference, { note: "Véhicule contrôlé et rendu au vendeur (fictif)" });
    expect(await vehicleStatus(sale.order.vehicleId)).toBe("AVAILABLE");

    await refund(team, sale.orderReference, "980000");
    expect(await refundLines(sale.order.id)).toEqual([{ amountMinor: -902_500n }]);
    const lines = await db.sellerLedgerEntry.aggregate({ where: { orderId: sale.order.id }, _sum: { amountMinor: true } });
    expect(lines._sum.amountMinor).toBe(0n);
    expect((await getSellerPayouts(sale.seller)).openLines.map((line) => line.state)).toEqual(["eligible", "eligible", "eligible"]);
    expect(await getOwnOrder(sale.customer, sale.orderReference)).toMatchObject({ receivedMinor: 980_000n, refundedMinor: 980_000n });
  });

  it("refuses to cancel a delivered order: a problem after the hand-over is a claim", async () => {
    const team = await admin();
    const sale = await paidSale(team);
    for (const status of ["PREPARING", "IN_DELIVERY", "DELIVERED"] as const) await db.order.update({ where: { id: sale.order.id }, data: { status } });

    await expect(cancelOrder(team, sale.orderReference, { reason: "Trop tard" })).rejects.toBeInstanceOf(BusinessRuleError);
  });
});

describe("refunds", () => {
  it("take a pro rata share of the sale and of the commission, and never more than what remains", async () => {
    const team = await admin();
    const sale = await paidSale(team);

    await refund(team, sale.orderReference, "98000");

    // 10 % of 950 000 sold, less 10 % of 47 500 withheld.
    expect(await refundLines(sale.order.id)).toEqual([{ amountMinor: -90_250n }]);
    expect(await fields(requestRefund(team, sale.orderReference, { amount: "882001", reason: "Test" }))).toEqual(["amount"]);
    expect(await fields(requestRefund(team, sale.orderReference, { amount: "0", reason: "Test" }))).toEqual(["amount"]);

    await refund(team, sale.orderReference, "882000");
    const total = await db.sellerLedgerEntry.aggregate({ where: { orderId: sale.order.id, entryType: "REFUND" }, _sum: { amountMinor: true } });
    expect(total._sum.amountMinor).toBe(-902_500n);
    expect(await fields(requestRefund(team, sale.orderReference, { amount: "1", reason: "Test" }))).toEqual(["amount"]);
  });

  it("give back the first request when the same form is sent twice", async () => {
    const team = await admin();
    const sale = await paidSale(team);
    const input = { amount: "50000", reason: "Geste commercial (fictif)", idempotencyKey: `cle-${next()}` };

    const [first, second] = await Promise.all([requestRefund(team, sale.orderReference, input), requestRefund(team, sale.orderReference, input)]);

    expect(second.reference).toBe(first.reference);
    expect(await db.refund.count({ where: { orderId: sale.order.id } })).toBe(1);
  });

  it("are executed for the approved amount and with a proof; a failure leaves them approved; a resent execution changes nothing", async () => {
    const team = await admin();
    const sale = await paidSale(team);
    const { reference } = await requestRefund(team, sale.orderReference, { amount: "100000", reason: "Test" });
    await expect(executeRefund(team, reference, { executionReference: "REMB-0001", amount: "100000", proof: { originalName: "p.png", data: PNG } })).rejects.toBeInstanceOf(
      ConflictError,
    );
    await reviewRefund(team, reference);
    await approveRefund(team, reference);

    await recordRefundFailure(team, reference, { reason: "Numéro du client refusé par l’opérateur (fictif)" });
    expect(await fields(executeRefund(team, reference, { executionReference: "REMB-0001", amount: "90000", proof: { originalName: "p.png", data: PNG } }))).toEqual(["amount"]);
    expect(await fields(executeRefund(team, reference, { executionReference: "REMB-0001", amount: "100000", proof: null }))).toEqual(["proof"]);
    const execution = { executionReference: `REMB-${next()}`, amount: "100000", proof: { originalName: "p.png", data: PNG } };
    await executeRefund(team, reference, execution);
    await executeRefund(team, reference, execution);

    const detail = await getRefund(team, reference);
    expect(detail).toMatchObject({ status: "EXECUTED", executionReference: execution.executionReference, sellerPaidOut: false });
    expect(detail.failures).toHaveLength(1);
    expect(detail.history.map((step) => step.toStatus)).toEqual(["REQUESTED", "IN_REVIEW", "APPROVED", "EXECUTED"]);
    expect(await refundLines(sale.order.id)).toHaveLength(1);
    await expect(rejectRefund(team, reference, { reason: "Trop tard" })).rejects.toBeInstanceOf(ConflictError);
    // The proof is the customer's to read, not another customer's.
    const proofId = detail.proofFileId ?? "";
    await expect(authorizeFileRead(sale.customer, proofId)).resolves.toMatchObject({ id: proofId });
    await expect(authorizeFileRead(await verifiedCustomer(), proofId)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("free their amount once withdrawn", async () => {
    const team = await admin();
    const sale = await paidSale(team);
    const { reference } = await requestRefund(team, sale.orderReference, { amount: "980000", reason: "Test" });

    await rejectRefund(team, reference, { reason: "Demande en double (fictif)" });
    const again = await requestRefund(team, sale.orderReference, { amount: "980000", reason: "Test" });

    expect(again.reference).not.toBe(reference);
  });

  it("keep the sums of a sale out of any payout while in progress", async () => {
    const team = await admin();
    const sale = await paidSale(team);
    await delivered(team, sale.order.id);
    await createValidatedPayoutDetails(sale.company);

    await requestRefund(team, sale.orderReference, { amount: "98000", reason: "Test" });

    expect((await getSellerPayouts(sale.seller)).openLines.map((line) => line.state)).toEqual(["refund_in_progress", "refund_in_progress"]);
    await expect(preparePayout(team, sale.company.id, "DJF")).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it("are deducted from the next payouts when the sale was already paid out, and the team is told", async () => {
    const team = await admin();
    const sale = await paidSale(team);
    await delivered(team, sale.order.id);
    await createValidatedPayoutDetails(sale.company);
    const payout = await preparePayout(team, sale.company.id, "DJF");
    await approvePayout(team, payout.reference);
    await recordPayoutExecution(team, payout.reference, { executionReference: `VIR-${next()}`, amount: "902500", proof: { originalName: "virement.png", data: PNG } });

    const reference = await refund(team, sale.orderReference, "98000");

    expect(await refundLines(sale.order.id)).toEqual([{ amountMinor: -90_250n }]);
    expect((await getRefund(team, reference)).sellerPaidOut).toBe(true);
    // Due at once and kept on the account: never taken from the seller automatically.
    expect((await getSellerPayouts(sale.seller)).openLines).toEqual([expect.objectContaining({ entryType: "REFUND", amountMinor: -90_250n, state: "eligible" })]);
    expect(await db.payout.count({ where: { sellerCompanyId: sale.company.id } })).toBe(1);
    const sent = await deliverEvents();
    expect(sent.map((message) => message.subject)).toContain(`Commande ${sale.orderReference} : remboursement envoyé`);
    expect(await db.notification.count({ where: { type: NOTIFICATION_REFUND_AFTER_PAYOUT, recipientId: team.userId } })).toBe(1);
  });
});

describe("claims", () => {
  it("are opened by the customer on a paid order, one at a time", async () => {
    const team = await admin();
    const waiting = await quoted({ quote: EXAMPLE });
    const { orderReference } = await acceptQuote(waiting.customer, { requestReference: waiting.reference, versionId: waiting.versionId });
    await expect(openClaim(waiting.customer, orderReference, { reason: "DELAY", description: "Test", attachment: null })).rejects.toBeInstanceOf(BusinessRuleError);

    const sale = await paidSale(team);
    expect(await fields(openClaim(sale.customer, sale.orderReference, { reason: "UNKNOWN", description: " ", attachment: null }))).toEqual(["reason", "description"]);
    await openClaim(sale.customer, sale.orderReference, { reason: "DELAY", description: "La livraison est en retard (fictif).", attachment: null });
    await expect(openClaim(sale.customer, sale.orderReference, { reason: "DAMAGE", description: "Autre problème", attachment: null })).rejects.toBeInstanceOf(ConflictError);
    await expect(openClaim(await verifiedCustomer(), sale.orderReference, { reason: "DELAY", description: "Test", attachment: null })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("keep each party on its own channel, and internal notes for the team", async () => {
    const team = await admin();
    const sale = await paidSale(team);
    const { reference } = await openClaim(sale.customer, sale.orderReference, {
      reason: "NON_CONFORMING",
      description: "Couleur différente de l’annonce (fictif).",
      attachment: { originalName: "photo.png", data: PNG },
    });

    await addClaimMessage(sale.customer, reference, { channel: "INTERNAL", body: "Le client ne choisit pas son canal" });
    await addClaimMessage(sale.seller, reference, { body: "Le véhicule a été livré conforme (fictif).", attachment: { originalName: "etat.png", data: PNG } });
    await addClaimMessage(team, reference, { channel: "INTERNAL", body: "Note interne (fictif)" });
    await addClaimMessage(team, reference, { channel: "SELLER", body: "Merci, nous vérifions." });
    expect(await fields(addClaimMessage(team, reference, { channel: "OTHER" as never, body: "Canal inconnu" }))).toEqual(["channel"]);
    expect(await fields(addClaimMessage(sale.customer, reference, { body: " " }))).toEqual(["body"]);

    const own = await getOwnClaim(sale.customer, reference);
    expect(own.messages.map((message) => message.body)).toEqual([null, "Le client ne choisit pas son canal"]);
    const seller = await getSellerClaim(sale.seller, reference);
    expect(seller.messages.map((message) => [message.body, message.fromTeam])).toEqual([
      ["Le véhicule a été livré conforme (fictif).", false],
      ["Merci, nous vérifions.", true],
    ]);
    expect(seller).not.toHaveProperty("refunds");
    const full = await getClaimForAdmin(team, reference);
    expect(full.messages.map((message) => message.channel)).toEqual(["CUSTOMER", "CUSTOMER", "SELLER", "INTERNAL", "SELLER"]);

    const otherSeller = await createSeller();
    const stranger: Principal = { kind: "seller", userId: otherSeller.user.id, sessionId: "00000000-0000-7000-8000-000000000061", sellerCompanyId: otherSeller.id, companyStatus: "ACTIVE" };
    await expect(getSellerClaim(stranger, reference)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getOwnClaim(await verifiedCustomer(), reference)).rejects.toBeInstanceOf(NotFoundError);

    // A file is read by the party of its channel only.
    const customerFile = full.messages[0]?.attachmentFileId ?? "";
    const sellerFile = full.messages[2]?.attachmentFileId ?? "";
    await expect(authorizeFileRead(sale.customer, customerFile)).resolves.toMatchObject({ id: customerFile });
    await expect(authorizeFileRead(sale.seller, customerFile)).rejects.toBeInstanceOf(NotFoundError);
    await expect(authorizeFileRead(sale.seller, sellerFile)).resolves.toMatchObject({ id: sellerFile });
    await expect(authorizeFileRead(sale.customer, sellerFile)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("go through a question, an answer, a resolution and a closure, with their e-mails", async () => {
    const team = await admin();
    const sale = await paidSale(team);
    const { reference } = await openClaim(sale.customer, sale.orderReference, { reason: "DAMAGE", description: "Rayure sur la portière (fictif).", attachment: null });

    await askClaimReply(team, reference, { party: "CUSTOMER", body: "Pouvez-vous envoyer une photo ?" });
    expect(await getOwnClaim(sale.customer, reference)).toMatchObject({ status: "AWAITING_REPLY", awaitingYou: true });
    await addClaimMessage(sale.customer, reference, { body: "Voici la photo.", attachment: { originalName: "rayure.png", data: PNG } });
    expect((await getOwnClaim(sale.customer, reference)).status).toBe("IN_REVIEW");
    await refund(team, sale.orderReference, "49000", reference);
    await resolveClaim(team, reference, { resolution: "Remboursement partiel de la réparation (fictif)." });
    await closeClaim(team, reference, { reason: "Résolution acceptée (fictif)." });
    await expect(addClaimMessage(sale.customer, reference, { body: "Encore une chose" })).rejects.toBeInstanceOf(BusinessRuleError);

    const claim = await getClaimForAdmin(team, reference);
    expect(claim.history.map((step) => step.toStatus)).toEqual(["OPEN", "AWAITING_REPLY", "IN_REVIEW", "RESOLVED", "CLOSED"]);
    expect(claim.refunds).toEqual([expect.objectContaining({ status: "EXECUTED", amountMinor: 49_000n })]);
    const subjects = (await deliverEvents()).map((message) => message.subject);
    expect(subjects).toEqual(
      expect.arrayContaining([
        `Réclamation ${reference} reçue`,
        `Réclamation ${reference} : un message de notre équipe`,
        `Réclamation ${reference} : résolution proposée`,
        `Réclamation ${reference} sur la vente ${sale.orderReference} : résolution`,
        `Réclamation ${reference} close`,
        `Commande ${sale.orderReference} : remboursement envoyé`,
      ]),
    );
    expect(await db.notification.count({ where: { recipientId: team.userId, type: NOTIFICATION_CLAIM_OPENED } })).toBe(1);
    expect(await db.notification.count({ where: { recipientId: team.userId, type: NOTIFICATION_CLAIM_ANSWERED } })).toBe(1);
  });
});
