import { getDb } from "@/core/db/client";
import { NotFoundError } from "@/core/errors/app-error";
import { type CurrencyDefinition, formatMoney, money } from "@/core/money/money";
import { formatDateTime } from "@/core/time/display-time";
import { type DocumentBlock, type DocumentContent, NBSP } from "./pdf";
import { type DocumentLocale, documentLocale, wordsFor } from "./words";

/**
 * What each document is made of (lot 20). A builder reads the operation once,
 * at the time of the event, and words it in the language of the recipient;
 * the result is stored with the document and is all a reprint ever uses.
 * Orders are read from their snapshots, never from today's catalogue or profile.
 */

export type DocumentKind = "QUOTE" | "ORDER_CONFIRMATION" | "PAYMENT_RECEIPT" | "REFUND_RECEIPT" | "DELIVERY_NOTE" | "SELLER_STATEMENT";

export type DocumentRecipient = { customerId: string; sellerCompanyId?: undefined } | { sellerCompanyId: string; customerId?: undefined };

export type DocumentLinks = { orderId?: string; quoteVersionId?: string; paymentId?: string; refundId?: string; payoutId?: string };

/** A document ready to be issued: who gets it, what it is about, and its text once its reference and date are known. */
export type DocumentDraft = {
  type: DocumentKind;
  recipient: DocumentRecipient;
  links: DocumentLinks;
  locale: DocumentLocale;
  build: (issuedAt: Date, brand: string) => DocumentContent;
};

type Snapshot = Record<string, unknown>;

function text(snapshot: unknown, key: string): string | null {
  const value = snapshot && typeof snapshot === "object" ? (snapshot as Snapshot)[key] : null;
  if (typeof value === "number") return String(value);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function pick(labels: unknown, locale: DocumentLocale): string | null {
  if (!labels || typeof labels !== "object") return null;
  const record = labels as Record<string, unknown>;
  const value = record[locale] ?? record.fr;
  return typeof value === "string" && value.trim() ? value : null;
}

const present = <T>(values: (T | null | undefined)[]): T[] => values.filter((value): value is T => value !== null && value !== undefined && value !== "");

function formatters(locale: DocumentLocale, currency: CurrencyDefinition) {
  return {
    amount: (amountMinor: bigint) => formatMoney(money(amountMinor, currency.code), currency, locale),
    date: (instant: Date) => formatDateTime(instant, locale),
  };
}

/** The frame shared by every document: brand, title, reference, date, notice. */
function frame(locale: DocumentLocale, type: DocumentKind, issuedAt: Date, brand: string) {
  const words = wordsFor(locale);
  return {
    brand,
    title: words.titles[type],
    issuedAtIso: issuedAt.toISOString(),
    notice: words.notice,
    labels: { ...words.labels, reference: words.documentReference },
    head: [[words.issuedAt, formatDateTime(issuedAt, locale)]] as [string, string][],
  };
}

function vehicleBlock(locale: DocumentLocale, vehicle: { title: string | null; category: string | null; modelYear: string | null; reference: string | null; location: string | null; identifier?: string | null }): DocumentBlock {
  const words = wordsFor(locale);
  return {
    kind: "rows",
    title: words.vehicle,
    rows: present<[string, string]>([
      [words.vehicleName, vehicle.title ?? "—"],
      vehicle.category ? [words.category, vehicle.category] : null,
      vehicle.modelYear ? [words.modelYear, vehicle.modelYear] : null,
      vehicle.location ? [words.location, vehicle.location] : null,
      vehicle.reference ? [words.vehicleReference, vehicle.reference] : null,
      vehicle.identifier ? [words.identifier, vehicle.identifier] : null,
    ]),
  };
}

function snapshotVehicle(snapshot: unknown, locale: DocumentLocale, withIdentifier = false) {
  const category = snapshot && typeof snapshot === "object" ? (snapshot as Snapshot).category : null;
  return {
    title: present([text(snapshot, "brand"), text(snapshot, "modelName")]).join(" ") || null,
    category: pick(category && typeof category === "object" ? (category as Snapshot).labels : null, locale),
    modelYear: text(snapshot, "modelYear"),
    reference: text(snapshot, "reference"),
    location: text(snapshot, "locationCity"),
    identifier: withIdentifier ? text(snapshot, "identifier") : null,
  };
}

function customerParty(locale: DocumentLocale, snapshot: unknown) {
  return {
    title: wordsFor(locale).customer,
    lines: present([
      text(snapshot, "billingName") ?? text(snapshot, "fullName"),
      text(snapshot, "email"),
      text(snapshot, "phone"),
      text(snapshot, "billingAddress"),
      text(snapshot, "billingCity"),
    ]),
  };
}

function sellerParty(locale: DocumentLocale, snapshot: unknown) {
  const trade = text(snapshot, "tradeName");
  const legal = text(snapshot, "legalName");
  return {
    title: wordsFor(locale).seller,
    lines: present([trade ?? legal, trade && legal && trade !== legal ? legal : null, text(snapshot, "address"), text(snapshot, "city")]),
  };
}

function termsBlocks(locale: DocumentLocale, paymentTerms: string | null, deliveryTerms: string | null): DocumentBlock[] {
  const words = wordsFor(locale);
  return [
    { kind: "text", title: words.paymentTerms, text: paymentTerms ?? words.none },
    { kind: "text", title: words.deliveryTerms, text: deliveryTerms ?? words.none },
  ];
}

function amountColumns(locale: DocumentLocale) {
  const words = wordsFor(locale);
  return [
    { label: words.item, width: 3 },
    { label: words.amount, width: 1.4, align: "right" as const },
  ];
}

async function customerLocale(customerId: string): Promise<DocumentLocale> {
  const user = await getDb().user.findUnique({ where: { id: customerId }, select: { locale: true } });
  return documentLocale(user?.locale);
}

/**
 * The language of a seller: that of its oldest active member, who opened the
 * account. A company has no language of its own.
 */
async function sellerLocale(sellerCompanyId: string): Promise<DocumentLocale> {
  const member = await getDb().user.findFirst({
    where: { sellerCompanyId, status: "ACTIVE" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { locale: true },
  });
  return documentLocale(member?.locale);
}

// ── Quote ──

export async function quoteDocument(quoteVersionId: string): Promise<DocumentDraft> {
  const version = await getDb().quoteVersion.findUnique({
    where: { id: quoteVersionId },
    select: {
      id: true,
      versionNumber: true,
      status: true,
      vehiclePriceAmountMinor: true,
      discountAmountMinor: true,
      validUntil: true,
      paymentTerms: true,
      deliveryTerms: true,
      sentAt: true,
      currency: { select: { code: true, minorUnitDigits: true } },
      fees: { orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { label: true, amountMinor: true } },
      quote: {
        select: {
          reference: true,
          customerId: true,
          customer: { select: { billingName: true, billingAddress: true, billingCity: true, user: { select: { fullName: true, email: true, phone: true } } } },
          vehicle: {
            select: {
              reference: true,
              category: { select: { labels: true } },
              currentRevision: { select: { brand: true, modelName: true, modelYear: true, locationCity: true } },
            },
          },
        },
      },
    },
  });
  if (!version || !version.sentAt) throw new NotFoundError();
  const { quote } = version;
  const locale = await customerLocale(quote.customerId);
  const words = wordsFor(locale);
  const format = formatters(locale, version.currency);
  const revision = quote.vehicle.currentRevision;
  const customer = { ...quote.customer.user, billingName: quote.customer.billingName, billingAddress: quote.customer.billingAddress, billingCity: quote.customer.billingCity };
  const knownFees = version.fees.reduce((sum, fee) => sum + (fee.amountMinor ?? 0n), 0n);
  const complete = version.fees.every((fee) => fee.amountMinor !== null);
  const total = version.vehiclePriceAmountMinor - version.discountAmountMinor + knownFees;
  const sentAt = version.sentAt;

  return {
    type: "QUOTE",
    recipient: { customerId: quote.customerId },
    links: { quoteVersionId: version.id },
    locale,
    build: (issuedAt, brand) => {
      const { head, ...base } = frame(locale, "QUOTE", issuedAt, brand);
      return {
        ...base,
        meta: [
          [words.quoteReference, quote.reference],
          [words.quoteVersion, String(version.versionNumber)],
          [words.sentAt, format.date(sentAt)],
          [words.validUntil, version.validUntil ? format.date(version.validUntil) : words.noValidity],
          ...head,
        ],
        parties: [customerParty(locale, customer)],
        blocks: [
          vehicleBlock(locale, {
            title: present([revision?.brand, revision?.modelName]).join(" ") || null,
            category: pick(quote.vehicle.category.labels, locale),
            modelYear: revision?.modelYear ? String(revision.modelYear) : null,
            reference: quote.vehicle.reference,
            location: revision?.locationCity ?? null,
          }),
          {
            kind: "table",
            title: words.amounts,
            columns: amountColumns(locale),
            rows: [
              [words.vehiclePrice, format.amount(version.vehiclePriceAmountMinor)],
              ...(version.discountAmountMinor > 0n ? [[words.discount, `− ${format.amount(version.discountAmountMinor)}`]] : []),
              ...version.fees.map((fee) => [fee.label, fee.amountMinor === null ? words.feeToConfirm : format.amount(fee.amountMinor)]),
            ],
            totals: [[complete ? words.total : words.totalToConfirm, format.amount(total)]],
          },
          ...termsBlocks(locale, version.paymentTerms, version.deliveryTerms),
        ],
      };
    },
  };
}

// ── Orders ──

const ORDER_SELECT = {
  id: true,
  reference: true,
  customerId: true,
  sellerCompanyId: true,
  createdAt: true,
  termsAcceptedAt: true,
  vehiclePriceAmountMinor: true,
  discountAmountMinor: true,
  vehicleSnapshot: true,
  sellerSnapshot: true,
  customerSnapshot: true,
  termsSnapshot: true,
  currency: { select: { code: true, minorUnitDigits: true } },
  fees: { orderBy: [{ position: "asc" as const }, { createdAt: "asc" as const }], select: { label: true, amountMinor: true } },
};

async function findOrder(orderId: string) {
  const order = await getDb().order.findUnique({ where: { id: orderId }, select: ORDER_SELECT });
  if (!order) throw new NotFoundError();
  return { ...order, totalMinor: order.vehiclePriceAmountMinor - order.discountAmountMinor + order.fees.reduce((sum, fee) => sum + fee.amountMinor, 0n) };
}

export async function orderConfirmationDocument(orderId: string): Promise<DocumentDraft> {
  const order = await findOrder(orderId);
  const locale = await customerLocale(order.customerId);
  const words = wordsFor(locale);
  const format = formatters(locale, order.currency);
  const terms = order.termsSnapshot;
  const holdUntil = text(terms, "holdUntil");
  const quoteReference = text(terms, "quoteReference");
  const versionNumber = text(terms, "versionNumber");

  return {
    type: "ORDER_CONFIRMATION",
    recipient: { customerId: order.customerId },
    links: { orderId: order.id },
    locale,
    build: (issuedAt, brand) => {
      const { head, ...base } = frame(locale, "ORDER_CONFIRMATION", issuedAt, brand);
      return {
        ...base,
        meta: present<[string, string]>([
          [words.orderReference, order.reference],
          [words.orderedAt, format.date(order.createdAt)],
          [words.termsAcceptedAt, format.date(order.termsAcceptedAt)],
          quoteReference ? [words.quoteReference, versionNumber ? `${quoteReference} · ${words.quoteVersion.toLowerCase()} ${versionNumber}` : quoteReference] : null,
          holdUntil ? [words.heldUntil, format.date(new Date(holdUntil))] : null,
          ...head,
        ]),
        parties: [customerParty(locale, order.customerSnapshot), sellerParty(locale, order.sellerSnapshot)],
        blocks: [
          vehicleBlock(locale, snapshotVehicle(order.vehicleSnapshot, locale)),
          {
            kind: "table",
            title: words.amounts,
            columns: amountColumns(locale),
            rows: [
              [words.vehiclePrice, format.amount(order.vehiclePriceAmountMinor)],
              ...(order.discountAmountMinor > 0n ? [[words.discount, `− ${format.amount(order.discountAmountMinor)}`]] : []),
              ...order.fees.map((fee) => [fee.label, format.amount(fee.amountMinor)]),
            ],
            totals: [[words.total, format.amount(order.totalMinor)]],
          },
          ...termsBlocks(locale, text(terms, "paymentTerms"), text(terms, "deliveryTerms")),
        ],
      };
    },
  };
}

export async function paymentReceiptDocument(paymentId: string): Promise<DocumentDraft> {
  const payment = await getDb().payment.findUnique({
    where: { id: paymentId },
    select: { id: true, reference: true, status: true, amountMinor: true, externalReference: true, confirmedAt: true, orderId: true, paymentMethod: { select: { labels: true, code: true } } },
  });
  if (!payment || payment.status !== "CONFIRMED" || !payment.confirmedAt) throw new NotFoundError();
  const order = await findOrder(payment.orderId);
  const locale = await customerLocale(order.customerId);
  const words = wordsFor(locale);
  const format = formatters(locale, order.currency);
  const confirmedAt = payment.confirmedAt;

  return {
    type: "PAYMENT_RECEIPT",
    recipient: { customerId: order.customerId },
    links: { paymentId: payment.id, orderId: order.id },
    locale,
    build: (issuedAt, brand) => {
      const { head, ...base } = frame(locale, "PAYMENT_RECEIPT", issuedAt, brand);
      return {
        ...base,
        meta: present<[string, string]>([
          [words.paymentReference, payment.reference],
          [words.orderReference, order.reference],
          [words.confirmedAt, format.date(confirmedAt)],
          [words.paymentMethod, pick(payment.paymentMethod.labels, locale) ?? payment.paymentMethod.code],
          payment.externalReference ? [words.externalReference, payment.externalReference] : null,
          ...head,
        ]),
        parties: [customerParty(locale, order.customerSnapshot)],
        blocks: [
          vehicleBlock(locale, snapshotVehicle(order.vehicleSnapshot, locale)),
          {
            kind: "table",
            title: words.amounts,
            columns: amountColumns(locale),
            rows: [[words.orderTotal, format.amount(order.totalMinor)]],
            totals: [[words.received, format.amount(payment.amountMinor)]],
          },
        ],
      };
    },
  };
}

/**
 * The receipt of an executed refund: its amount, the payment it comes from,
 * what was refunded on that payment so far (this refund included) and what
 * remains of it, so a partial refund reads as such.
 */
export async function refundReceiptDocument(refundId: string): Promise<DocumentDraft> {
  const refund = await getDb().refund.findUnique({
    where: { id: refundId },
    select: {
      id: true,
      reference: true,
      status: true,
      amountMinor: true,
      executedAt: true,
      executionReference: true,
      orderId: true,
      payment: { select: { id: true, reference: true, amountMinor: true } },
    },
  });
  if (!refund || refund.status !== "EXECUTED" || !refund.executedAt) throw new NotFoundError();
  const executedAt = refund.executedAt;
  const earlier = await getDb().refund.findMany({
    where: { paymentId: refund.payment.id, status: "EXECUTED", OR: [{ executedAt: { lt: executedAt } }, { executedAt, id: { lte: refund.id } }] },
    select: { amountMinor: true },
  });
  const refundedMinor = earlier.reduce((sum, line) => sum + line.amountMinor, 0n);
  const order = await findOrder(refund.orderId);
  const locale = await customerLocale(order.customerId);
  const words = wordsFor(locale);
  const format = formatters(locale, order.currency);

  return {
    type: "REFUND_RECEIPT",
    recipient: { customerId: order.customerId },
    links: { refundId: refund.id, orderId: order.id },
    locale,
    build: (issuedAt, brand) => {
      const { head, ...base } = frame(locale, "REFUND_RECEIPT", issuedAt, brand);
      return {
        ...base,
        meta: present<[string, string]>([
          [words.refundReference, refund.reference],
          [words.orderReference, order.reference],
          [words.paymentReference, refund.payment.reference],
          [words.executedAt, format.date(executedAt)],
          refund.executionReference ? [words.transferReference, refund.executionReference] : null,
          ...head,
        ]),
        parties: [customerParty(locale, order.customerSnapshot)],
        blocks: [
          vehicleBlock(locale, snapshotVehicle(order.vehicleSnapshot, locale)),
          {
            kind: "table",
            title: words.amounts,
            columns: amountColumns(locale),
            rows: [
              [`${words.originalPayment} ${refund.payment.reference}`, format.amount(refund.payment.amountMinor)],
              [words.refundedSoFar, format.amount(refundedMinor)],
              [words.remaining, format.amount(refund.payment.amountMinor - refundedMinor)],
            ],
            totals: [[words.thisRefund, format.amount(refund.amountMinor)]],
          },
        ],
      };
    },
  };
}

export async function deliveryNoteDocument(deliveryId: string): Promise<DocumentDraft> {
  const delivery = await getDb().delivery.findUnique({
    where: { id: deliveryId },
    select: { status: true, orderId: true, destinationAddress: true, deliveredAt: true, recipientName: true, deliveryReserves: true, proofFileId: true, proofJustification: true },
  });
  if (!delivery || delivery.status !== "DELIVERED" || !delivery.deliveredAt) throw new NotFoundError();
  const order = await findOrder(delivery.orderId);
  const locale = await customerLocale(order.customerId);
  const words = wordsFor(locale);
  const format = formatters(locale, order.currency);
  const deliveredAt = delivery.deliveredAt;

  return {
    type: "DELIVERY_NOTE",
    recipient: { customerId: order.customerId },
    links: { orderId: order.id },
    locale,
    build: (issuedAt, brand) => {
      const { head, ...base } = frame(locale, "DELIVERY_NOTE", issuedAt, brand);
      return {
        ...base,
        meta: present<[string, string]>([
          [words.orderReference, order.reference],
          [words.deliveredAt, format.date(deliveredAt)],
          delivery.recipientName ? [words.recipientName, delivery.recipientName] : null,
          ...head,
        ]),
        parties: [customerParty(locale, order.customerSnapshot), sellerParty(locale, order.sellerSnapshot)],
        blocks: [
          vehicleBlock(locale, snapshotVehicle(order.vehicleSnapshot, locale, true)),
          {
            kind: "rows",
            title: words.delivery,
            rows: present<[string, string]>([
              delivery.destinationAddress ? [words.destination, delivery.destinationAddress] : null,
              [words.proof, delivery.proofFileId ? words.proofFile : (delivery.proofJustification ?? words.noProof)],
            ]),
          },
          { kind: "text", title: words.reserves, text: delivery.deliveryReserves ?? words.noReserves },
        ],
      };
    },
  };
}

// ── Seller statement ──

/** "Label : value" in French (non-breaking space before the colon), "Label: value" in English. */
function labelled(locale: DocumentLocale, label: string, value: string): string {
  return locale === "en" ? `${label}: ${value}` : `${label}${NBSP}: ${value}`;
}

/** Only the last characters of an account are written: the statement may travel, the account number need not. */
function maskAccount(identifier: string): string {
  const compact = identifier.replace(/\s+/g, "");
  return compact.length <= 4 ? "••••" : `•••• ${compact.slice(-4)}`;
}

/**
 * The statement of an executed payout, for its seller alone: every line of
 * the seller's account it covered (sales, commissions, refunds, corrections),
 * their total and the amount actually transferred.
 */
export async function sellerStatementDocument(payoutId: string): Promise<DocumentDraft> {
  const payout = await getDb().payout.findUnique({
    where: { id: payoutId },
    select: {
      id: true,
      reference: true,
      status: true,
      sellerCompanyId: true,
      executedAt: true,
      executionReference: true,
      executedAmountMinor: true,
      currency: { select: { code: true, minorUnitDigits: true } },
      sellerCompany: { select: { legalName: true, tradeName: true, address: true, city: true } },
      payoutDetails: { select: { accountHolderName: true, institutionName: true, accountIdentifier: true } },
      allocations: {
        where: { releasedAt: null },
        orderBy: [{ ledgerEntry: { createdAt: "asc" } }, { ledgerEntryId: "asc" }],
        select: { ledgerEntry: { select: { entryType: true, amountMinor: true, description: true, createdAt: true, order: { select: { reference: true } }, refund: { select: { reference: true } } } } },
      },
    },
  });
  if (!payout || payout.status !== "EXECUTED" || !payout.executedAt) throw new NotFoundError();
  const locale = await sellerLocale(payout.sellerCompanyId);
  const words = wordsFor(locale);
  const format = formatters(locale, payout.currency);
  const lines = payout.allocations.map((allocation) => allocation.ledgerEntry);
  const linesMinor = lines.reduce((sum, line) => sum + line.amountMinor, 0n);
  const executedAt = payout.executedAt;
  const details = payout.payoutDetails;

  return {
    type: "SELLER_STATEMENT",
    recipient: { sellerCompanyId: payout.sellerCompanyId },
    links: { payoutId: payout.id },
    locale,
    build: (issuedAt, brand) => {
      const { head, ...base } = frame(locale, "SELLER_STATEMENT", issuedAt, brand);
      return {
        ...base,
        meta: present<[string, string]>([
          [words.payoutReference, payout.reference],
          [words.executedAt, format.date(executedAt)],
          payout.executionReference ? [words.transferReference, payout.executionReference] : null,
          ...head,
        ]),
        parties: present([
          sellerParty(locale, payout.sellerCompany),
          details
            ? {
                title: words.sellerAccount,
                lines: [
                  labelled(locale, words.accountHolder, details.accountHolderName),
                  labelled(locale, words.institution, details.institutionName),
                  labelled(locale, words.accountIdentifier, maskAccount(details.accountIdentifier)),
                ],
              }
            : null,
        ]),
        blocks: [
          {
            kind: "table",
            title: words.statementLines,
            columns: [
              { label: words.date, width: 1.5 },
              { label: words.operation, width: 3 },
              { label: words.amount, width: 1.5, align: "right" },
            ],
            rows: lines.map((line) => [
              format.date(line.createdAt),
              present([words.entryTypes[line.entryType], line.order?.reference, line.refund?.reference, line.description]).join(" · "),
              format.amount(line.amountMinor),
            ]),
            totals: present<[string, string]>([
              [words.linesTotal, format.amount(linesMinor)],
              payout.executedAmountMinor !== null ? [words.transferred, format.amount(payout.executedAmountMinor)] : null,
            ]),
          },
        ],
      };
    },
  };
}
