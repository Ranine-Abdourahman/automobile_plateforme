/**
 * Documents and downloads (lot 20, decisions of 7 December 2026): a quote,
 * an order confirmation, receipts, a delivery note and a payout statement,
 * issued once at the event, in the language of their recipient, kept in
 * private storage and reprinted word for word. No invoice yet (BD-10).
 * Names, amounts and rates are explicitly fictitious test values.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { NotFoundError } from "@/core/errors/app-error";
import { processOutboxBatch } from "@/core/events/outbox";
import { createObjectStorage } from "@/core/storage";
import { afterSalesEventHandlers } from "@/modules/aftersales";
import { customerEventHandlers } from "@/modules/customers";
import {
  type DocumentContent,
  deliveryNoteDocument,
  documentEventHandlers,
  issueDocument,
  listCustomerDocuments,
  listOrderDocuments,
  listPayoutDocuments,
  listSellerDocuments,
  refundReceiptDocument,
  reissueDocument,
  renderDocument,
  withDocuments,
} from "@/modules/documents";
import { approvePayout, payoutEventHandlers, preparePayout, recordPayoutExecution, startPayout } from "@/modules/finance";
import { type Principal, authorizeFileRead } from "@/modules/identity";
import { acceptQuote, confirmPayment, declarePayment, deliveryEventHandlers, paymentEventHandlers, salesEventHandlers, setPaymentMethod } from "@/modules/sales";
import { createConfirmedPayment, createCustomer, createSale, createValidatedPayoutDetails, executedRefundData } from "../fixtures";
import { type CustomerPrincipal, admin, quoted, recordTestRate, recordingMail, setUpSettings, verifiedCustomer } from "./helpers";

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

/** Delivers every queued event the way the worker does: the document first, then the e-mail. */
async function deliverEvents() {
  const mail = recordingMail();
  const options = { mail, baseUrl: "http://localhost:3000" };
  await processOutboxBatch(
    withDocuments({
      ...customerEventHandlers(options),
      ...salesEventHandlers(options),
      ...paymentEventHandlers(options),
      ...payoutEventHandlers(options),
      ...deliveryEventHandlers(options),
      ...afterSalesEventHandlers(options),
    }),
    { batchSize: 100, retry: { baseSeconds: 0, maxSeconds: 0 } },
  );
  return mail.sent;
}

/** The file of a document as its reader downloads it, through the same check as `/api/files/[id]`. */
async function download(principal: Principal, fileId: string): Promise<Buffer> {
  const file = await authorizeFileRead(principal, fileId);
  const data = await createObjectStorage(getEnv()).get(file.storageKey);
  if (!data) throw new Error("The stored file is missing.");
  return data;
}

const pages = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
const contentOf = async (reference: string) => (await db.document.findUniqueOrThrow({ where: { reference }, select: { content: true } })).content as unknown as DocumentContent;
const flatText = (content: DocumentContent) => JSON.stringify(content);

async function paidOrder(customer?: CustomerPrincipal) {
  const team = await admin();
  const sale = await quoted({ customer, quote: EXAMPLE });
  const { orderReference } = await acceptQuote(sale.customer, { requestReference: sale.reference, versionId: sale.versionId });
  const { paymentReference } = await declarePayment(sale.customer, orderReference, { methodCode: "mobile_money", externalReference: `MM-D-${next()}`, proof: null });
  await confirmPayment(team, paymentReference);
  const order = await db.order.findUniqueOrThrow({ where: { reference: orderReference }, select: { id: true, customerId: true } });
  const seller: Principal = { kind: "seller", userId: sale.vehicle.seller.user.id, sessionId: "00000000-0000-7000-8000-000000000060", sellerCompanyId: sale.vehicle.seller.id, companyStatus: "ACTIVE" };
  return { ...sale, team, orderReference, paymentReference, order, seller, company: sale.vehicle.seller };
}

describe("documents issued at each event", () => {
  it("give the customer the quote, the order confirmation and the payment receipt, once each, in private storage", async () => {
    const sale = await paidOrder();

    const mails = await deliverEvents();
    const documents = await listCustomerDocuments(sale.customer);

    expect(documents.map((document) => document.type).sort()).toEqual(["ORDER_CONFIRMATION", "PAYMENT_RECEIPT", "QUOTE"]);
    expect(documents.every((document) => document.version === 1 && document.locale === "fr")).toBe(true);
    expect(mails.length).toBeGreaterThan(0);
    for (const document of documents) {
      const pdf = await download(sale.customer, document.fileId);
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    }
    const file = await db.storedFile.findUniqueOrThrow({ where: { id: documents[0]!.fileId } });
    expect(file).toMatchObject({ contentType: "application/pdf", uploadedById: null });
    expect(file.storageKey).toMatch(/^documents\/[0-9a-f-]+\/doc-[0-9a-z]{8}\.pdf$/);

    // A second delivery of the same events issues nothing new.
    const handlers = documentEventHandlers();
    for (const event of await db.outboxEvent.findMany()) await handlers[event.type]?.({ ...event, attempts: 2 });
    expect(await db.document.count()).toBe(3);
  });

  it("write the amounts and terms of the order as frozen, with the notice that no document is an invoice", async () => {
    const sale = await paidOrder();
    await deliverEvents();

    const [confirmation] = (await listOrderDocuments(sale.customer, sale.orderReference)).filter((document) => document.type === "ORDER_CONFIRMATION");
    const content = await contentOf(confirmation!.reference);
    const amounts = content.blocks.find((block) => block.kind === "table");

    expect(content.title).toBe("Confirmation de commande");
    expect(content.meta).toContainEqual(["Commande", sale.orderReference]);
    expect(amounts).toMatchObject({ rows: [["Prix du véhicule", expect.stringContaining("1")], ["Remise", expect.stringMatching(/^− /)], ["Livraison", expect.any(String)]] });
    expect(flatText(content)).toContain("Virement à la plateforme, en une fois.");
    expect(content.notice).toBe("Ce document n’est pas une facture. Il récapitule une opération enregistrée sur la plateforme, telle qu’elle était à sa date d’émission.");

    // The order changes no document: a later correction of a profile does not reach it.
    await db.user.update({ where: { id: sale.order.customerId }, data: { fullName: "Nom changé après coup" } });
    expect(flatText(await contentOf(confirmation!.reference))).not.toContain("Nom changé après coup");
  });

  it("are written in the language of the recipient, English included", async () => {
    const customer = await verifiedCustomer();
    await db.user.update({ where: { id: customer.userId }, data: { locale: "en" } });
    const sale = await paidOrder(customer);
    await deliverEvents();

    const documents = await listCustomerDocuments(sale.customer);
    const receipt = documents.find((document) => document.type === "PAYMENT_RECEIPT")!;
    const content = await contentOf(receipt.reference);

    expect(documents.every((document) => document.locale === "en")).toBe(true);
    expect(content.title).toBe("Payment receipt");
    expect(content.meta).toContainEqual(["Payment", sale.paymentReference]);
    expect(content.notice).toBe("This document is not an invoice. It records an operation of the platform as it stood on its date of issue.");
  });

  it("lay long names, long terms and many fees over several pages, and reprint them byte for byte", async () => {
    // The longest a quote accepts: 10 fees named in 120 characters, terms of 2000 characters.
    const long = "Frais de transport, de dédouanement et d’immatriculation « Œuvre & Fils » — désignation très longue";
    const terms = "Paiement en une fois à la plateforme, par mobile money ou virement ; aucun acompte n’est versé au vendeur. ".repeat(18);
    const sale = await quoted({ quote: { fees: Array.from({ length: 10 }, (_, index) => ({ label: `${long} n° ${index + 1}`, amount: String(10_000 + index) })), paymentTerms: terms, deliveryTerms: terms } });
    await db.user.update({ where: { id: sale.customer.userId }, data: { fullName: "Zoë Ðéjà-vu Ñúñez-Œstergaard d’Ambroise de la Grande-Île du Héron" } });
    await deliverEvents();

    const [quote] = await listCustomerDocuments(sale.customer);
    const pdf = await download(sale.customer, quote!.fileId);
    const stored = await db.document.findUniqueOrThrow({ where: { reference: quote!.reference }, select: { content: true, version: true } });
    const reprint = await renderDocument(stored.content as unknown as DocumentContent, { reference: quote!.reference, version: stored.version });

    expect(quote!.type).toBe("QUOTE");
    expect(pages(pdf)).toBeGreaterThan(1);
    expect(reprint.equals(pdf)).toBe(true);
    expect(flatText(stored.content as unknown as DocumentContent)).toContain("Zoë Ðéjà-vu Ñúñez-Œstergaard");
  });

  it("show a quote whose fee is still unknown with a total to be confirmed", async () => {
    const sale = await quoted({ quote: { fees: [{ label: "Frais de transport", amount: "" }] } });
    await deliverEvents();

    const [quote] = await listCustomerDocuments(sale.customer);
    const table = (await contentOf(quote!.reference)).blocks.find((block) => block.kind === "table");

    expect(table).toMatchObject({ rows: expect.arrayContaining([["Frais de transport", "À confirmer"]]), totals: [["Total à confirmer", expect.any(String)]] });
  });
});

describe("refund receipts and delivery notes", () => {
  it("read a partial refund as such: this refund, what was refunded on the payment so far, and what remains", async () => {
    const sale = await createSale({ order: { status: "CONFIRMED" } });
    const payment = await createConfirmedPayment(sale);
    const first = await db.refund.create({ data: executedRefundData(payment, sale.admin.id, { amountMinor: 200_000n, executedAt: new Date("2026-12-01T08:00:00Z") }) });
    const second = await db.refund.create({ data: executedRefundData(payment, sale.admin.id, { amountMinor: 300_000n, executedAt: new Date("2026-12-02T08:00:00Z") }) });

    const one = await issueDocument(() => refundReceiptDocument(first.id));
    const two = await issueDocument(() => refundReceiptDocument(second.id));
    const table = (await contentOf(two.reference)).blocks.find((block) => block.kind === "table");

    expect(one.reference).not.toBe(two.reference);
    expect(table).toMatchObject({
      rows: [
        [`Paiement d’origine ${payment.reference}`, expect.stringMatching(/^1.000.000.DJF$/)],
        ["Total remboursé sur ce paiement", expect.stringContaining("500")],
        ["Reste conservé sur ce paiement", expect.stringContaining("500")],
      ],
      totals: [["Montant de ce remboursement", expect.stringContaining("300")]],
    });
    expect(flatText(await contentOf(one.reference))).toContain("200");
  });

  it("are refused for a refund not executed yet", async () => {
    const sale = await createSale({ order: { status: "CONFIRMED" } });
    const payment = await createConfirmedPayment(sale);
    const pending = await db.refund.create({ data: { ...executedRefundData(payment, sale.admin.id), status: "REQUESTED", approvedById: null, approvedAt: null, executedById: null, executedAt: null, executionReference: null } });

    await expect(issueDocument(() => refundReceiptDocument(pending.id))).rejects.toBeInstanceOf(NotFoundError);
  });

  it("name the unit handed over, its recipient and the reservations", async () => {
    const sale = await createSale({ order: { status: "DELIVERED", vehicleSnapshot: { reference: "VEH-FICTIF01", brand: "Marque Démo", modelName: "Modèle Démo", identifier: "VINFICTIF0000001" } } });
    await createConfirmedPayment(sale);
    const delivery = await db.delivery.create({
      data: { orderId: sale.order.id, status: "DELIVERED", deliveredAt: new Date(), recipientName: "Destinataire fictif", deliveryReserves: "Rayure fictive sur l’aile avant", proofJustification: "Remise fictive (test)", deliveryConfirmedById: sale.admin.id },
    });

    const note = await issueDocument(() => deliveryNoteDocument(delivery.id));
    const text = flatText(await contentOf(note.reference));

    expect(text).toContain("VINFICTIF0000001");
    expect(text).toContain("Destinataire fictif");
    expect(text).toContain("Rayure fictive sur l’aile avant");
  });
});

describe("the payout statement", () => {
  async function executedPayout() {
    const sale = await paidOrder();
    await db.delivery.create({ data: { orderId: sale.order.id, status: "DELIVERED", deliveredAt: new Date(), recipientName: "Destinataire fictif", deliveryConfirmedById: sale.team.userId, proofJustification: "Remise fictive (test)" } });
    const details = await createValidatedPayoutDetails(sale.company);
    const { reference } = await preparePayout(sale.team, sale.company.id, "DJF");
    await approvePayout(sale.team, reference);
    await startPayout(sale.team, reference);
    await recordPayoutExecution(sale.team, reference, { executionReference: `VIR-${next()}`, amount: "902500", proof: { originalName: "virement.png", data: PNG } });
    await deliverEvents();
    return { ...sale, payoutReference: reference, details };
  }

  it("goes to the seller alone, lists the lines it covered and hides the account number", async () => {
    const sale = await executedPayout();

    const [statement] = await listPayoutDocuments(sale.seller, sale.payoutReference);
    const content = await contentOf(statement!.reference);
    const table = content.blocks.find((block) => block.kind === "table");

    expect(statement!.type).toBe("SELLER_STATEMENT");
    expect((await listSellerDocuments(sale.seller)).map((document) => document.type)).toEqual(["SELLER_STATEMENT"]);
    expect(table).toMatchObject({ rows: [[expect.any(String), expect.stringMatching(/^Vente · DJ\d{5}MA/), expect.any(String)], [expect.any(String), expect.stringMatching(/^Commission · DJ\d{5}MA/), expect.any(String)]] });
    expect(flatText(content)).not.toContain(sale.details.accountIdentifier);
    expect(flatText(content)).toContain(sale.details.accountIdentifier.slice(-4));
    expect((await download(sale.seller, statement!.fileId)).subarray(0, 5).toString()).toBe("%PDF-");
    expect((await listCustomerDocuments(sale.customer)).some((document) => document.type === "SELLER_STATEMENT")).toBe(false);
  });

  it("cannot be read by the customer of the sale, another seller or a visitor, even with the file's address", async () => {
    const sale = await executedPayout();
    const [statement] = await listPayoutDocuments(sale.seller, sale.payoutReference);
    const other = await createSale();
    const otherSeller: Principal = { kind: "seller", userId: other.seller.user.id, sessionId: "00000000-0000-7000-8000-000000000061", sellerCompanyId: other.seller.id, companyStatus: "ACTIVE" };

    await expect(download(sale.customer, statement!.fileId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(download(otherSeller, statement!.fileId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(download({ kind: "anonymous" }, statement!.fileId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listPayoutDocuments(otherSeller, sale.payoutReference)).resolves.toEqual([]);
  });
});

describe("access and reissue", () => {
  it("keep a customer's documents from another customer and from the seller of the sale", async () => {
    const sale = await paidOrder();
    await deliverEvents();
    const [receipt] = (await listCustomerDocuments(sale.customer)).filter((document) => document.type === "PAYMENT_RECEIPT");
    const stranger = await createCustomer();
    const strangerPrincipal: Principal = { kind: "customer", userId: stranger.id, sessionId: "00000000-0000-7000-8000-000000000062" };

    await expect(download(strangerPrincipal, receipt!.fileId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(download(sale.seller, receipt!.fileId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listOrderDocuments(strangerPrincipal, sale.orderReference)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listOrderDocuments(sale.seller, sale.orderReference)).rejects.toBeInstanceOf(NotFoundError);
    expect(await listCustomerDocuments(strangerPrincipal)).toEqual([]);
    await expect(download(sale.team, receipt!.fileId)).resolves.toBeInstanceOf(Buffer);
  });

  it("reissue a new version from the stored content alone; the first version stays", async () => {
    const sale = await paidOrder();
    await deliverEvents();
    const [confirmation] = (await listCustomerDocuments(sale.customer)).filter((document) => document.type === "ORDER_CONFIRMATION");
    const before = await contentOf(confirmation!.reference);
    // Today's data change; the reissue must not read them.
    await db.user.update({ where: { id: sale.order.customerId }, data: { locale: "en" } });

    const reissued = await reissueDocument(sale.team, confirmation!.reference);
    const after = await contentOf(reissued.reference);
    const versions = (await listCustomerDocuments(sale.customer)).filter((document) => document.type === "ORDER_CONFIRMATION");

    expect(reissued.version).toBe(2);
    expect(after).toEqual(before);
    expect(versions.map((document) => document.version).sort()).toEqual([1, 2]);
    await expect(reissueDocument(sale.customer, confirmation!.reference)).rejects.toBeInstanceOf(NotFoundError);
    await expect(reissueDocument(sale.team, "DOC-INCONNU0")).rejects.toBeInstanceOf(NotFoundError);
  });
});
