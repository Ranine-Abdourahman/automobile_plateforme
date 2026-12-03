import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { parseDecimalAmount } from "@/core/money/money";
import { PUBLIC_REFERENCE_PATTERN, generatePublicReference } from "@/core/references/public-reference";
import { type RateLimitRule, takeAttempt } from "@/core/security/rate-limit";
import type { CustomerRequestKind, CustomerRequestStatus, Prisma } from "@/generated/prisma/client";
import { findPublicVehicle } from "@/modules/catalog";
import { type Principal, assertAdministrator } from "@/modules/identity";
import { assertCustomer, assertVerifiedCustomer } from "./accounts";
import { CUSTOMER_EVENTS } from "./events";
import { isQuoteExpired, quoteTotals } from "./quote-totals";

/**
 * Requests of a customer about one vehicle (lot 13, CLI-06): a question, a
 * quote, or a visit or test drive (decision of 2 December 2026: on request,
 * arranged by the team). A request never holds the vehicle (COM-03).
 *
 * The team answers in the thread and prepares quotes (COM-01): each sending
 * is a new version; the previous one is withdrawn. The customer accepts a
 * version (lot 14, sales module) or asks for a change. Every version and
 * every message is kept.
 */

const KINDS: CustomerRequestKind[] = ["INFORMATION", "QUOTE", "VISIT"];
const MAX_MESSAGE = 4000;
const MAX_FEES = 10;
/** Djibouti has no daylight saving time: a validity date ends at 23:59:59 there. */
const END_OF_DAY_DJIBOUTI = "T23:59:59.999+03:00";

/** Technical limit against flooding; not a business rule. */
const REQUESTS_PER_CUSTOMER: RateLimitRule = { limit: 20, windowSeconds: 60 * 60 };

function messageText(raw: string, field = "message"): string {
  const body = raw.trim();
  if (!body) throw new ValidationError(undefined, { [field]: ["Écrivez votre message."] });
  if (body.length > MAX_MESSAGE) throw new ValidationError(undefined, { [field]: [`Le texte ne peut pas dépasser ${MAX_MESSAGE} caractères.`] });
  return body;
}

function validReference(reference: string): void {
  if (!PUBLIC_REFERENCE_PATTERN.test(reference)) throw new NotFoundError();
}

// ───────────────────────────── Customer

/** Records a request about a public vehicle and its first message. */
export async function createCustomerRequest(
  principal: Principal,
  input: { vehicleReference: string; kind: string; message: string; preferredSlots?: string },
  now: Date = new Date(),
): Promise<{ reference: string }> {
  const customer = await assertVerifiedCustomer(principal);
  const kind = KINDS.find((candidate) => candidate === input.kind);
  if (!kind) throw new ValidationError(undefined, { kind: ["Choisissez le type de demande."] });
  const body = messageText(input.message);
  let preferredSlots: string | null = null;
  if (kind === "VISIT") {
    preferredSlots = (input.preferredSlots ?? "").trim();
    if (!preferredSlots) throw new ValidationError(undefined, { preferredSlots: ["Indiquez vos disponibilités pour la visite."] });
    if (preferredSlots.length > 1000) throw new ValidationError(undefined, { preferredSlots: ["1000 caractères au plus."] });
  }
  validReference(input.vehicleReference);
  const vehicle = await findPublicVehicle(input.vehicleReference);
  if (!vehicle) throw new NotFoundError();
  await takeAttempt(`customer-request:${customer.userId}`, REQUESTS_PER_CUSTOMER, now);

  return withTransaction(async (tx) => {
    const request = await tx.customerRequest.create({
      data: {
        reference: generatePublicReference("request"),
        customerId: customer.userId,
        vehicleId: vehicle.id,
        sellerCompanyId: vehicle.sellerCompanyId,
        kind,
        preferredSlots,
        createdAt: now,
      },
      select: { id: true, reference: true },
    });
    await tx.requestMessage.create({ data: { requestId: request.id, authorId: customer.userId, fromCustomer: true, body, createdAt: now } });
    await recordAudit(tx, {
      actorId: customer.userId,
      action: "customers.request.created",
      entityType: "customer_request",
      entityId: request.id,
      metadata: { kind, vehicleId: vehicle.id },
    });
    await enqueueEvent(tx, {
      type: CUSTOMER_EVENTS.requestReceived,
      aggregateType: "customer_request",
      aggregateId: request.id,
      payload: { requestId: request.id },
      dedupeKey: `${CUSTOMER_EVENTS.requestReceived}:${request.id}`,
    });
    return { reference: request.reference };
  });
}

const versionSelect = {
  id: true,
  versionNumber: true,
  status: true,
  currencyCode: true,
  vehiclePriceAmountMinor: true,
  discountAmountMinor: true,
  validUntil: true,
  paymentTerms: true,
  deliveryTerms: true,
  sentAt: true,
  acceptedAt: true,
  currency: { select: { minorUnitDigits: true } },
  fees: { orderBy: { position: "asc" }, select: { label: true, amountMinor: true } },
  orders: { select: { reference: true } },
} satisfies Prisma.QuoteVersionSelect;

type VersionRow = Prisma.QuoteVersionGetPayload<{ select: typeof versionSelect }>;

function presentVersion(version: VersionRow, now: Date) {
  const { orders, ...rest } = version;
  return { ...rest, expired: isQuoteExpired(version, now), totals: quoteTotals(version), orderReference: orders[0]?.reference ?? null };
}

const requestSelect = {
    id: true,
    reference: true,
    kind: true,
    status: true,
    preferredSlots: true,
    createdAt: true,
    updatedAt: true,
    customerId: true,
    vehicle: {
      select: {
        reference: true,
        commercialStatus: true,
        publicationStatus: true,
        currentRevision: { select: { brand: true, modelName: true, modelYear: true } },
        category: { select: { labels: true } },
      },
    },
    messages: {
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, fromCustomer: true, body: true, createdAt: true, quoteVersionId: true, author: { select: { fullName: true } } },
    },
    quotes: {
      select: {
        reference: true,
        versions: { where: { status: { not: "DRAFT" } }, orderBy: { versionNumber: "desc" }, select: versionSelect },
      },
    },
} satisfies Prisma.CustomerRequestSelect;

async function loadRequest(where: Prisma.CustomerRequestWhereInput, now: Date) {
  const request = await getDb().customerRequest.findFirst({ where, select: requestSelect });
  if (!request) throw new NotFoundError();
  const quote = request.quotes[0] ?? null;
  return {
    ...request,
    quote: quote ? { reference: quote.reference, versions: quote.versions.map((version) => presentVersion(version, now)) } : null,
  };
}

export type RequestDetail = Awaited<ReturnType<typeof loadRequest>>;

/** The requests of the signed-in customer, most recent first, with what waits for them. */
export async function listOwnRequests(principal: Principal, now: Date = new Date()) {
  assertCustomer(principal);
  const rows = await getDb().customerRequest.findMany({
    where: { customerId: principal.userId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 200,
    select: {
      reference: true,
      kind: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      vehicle: { select: { reference: true, currentRevision: { select: { brand: true, modelName: true, modelYear: true } }, category: { select: { labels: true } } } },
      quotes: { select: { versions: { where: { status: { in: ["SENT", "ACCEPTED"] } }, select: { status: true, validUntil: true } } } },
    },
  });
  return rows.map(({ quotes, ...row }) => {
    const versions = quotes[0]?.versions ?? [];
    return {
      ...row,
      quoteWaiting: versions.some((version) => version.status === "SENT" && !isQuoteExpired(version, now)),
      quoteAccepted: versions.some((version) => version.status === "ACCEPTED"),
    };
  });
}

/** One request of the signed-in customer. Another customer's request does not exist here. */
export async function getOwnRequest(principal: Principal, reference: string, now: Date = new Date()): Promise<RequestDetail> {
  assertCustomer(principal);
  validReference(reference);
  return loadRequest({ reference, customerId: principal.userId }, now);
}

async function ownOpenRequest(tx: DbTransaction, customerId: string, reference: string) {
  validReference(reference);
  const request = await tx.customerRequest.findFirst({ where: { reference, customerId }, select: { id: true, status: true } });
  if (!request) throw new NotFoundError();
  if (request.status === "CLOSED") throw new BusinessRuleError("Cette demande est close. Faites une nouvelle demande depuis la fiche du véhicule.", "REQUEST_CLOSED");
  return request;
}

/** A message of the customer in the thread; the request waits for the team again. */
export async function addCustomerMessage(principal: Principal, reference: string, input: { message: string }, now: Date = new Date()): Promise<void> {
  const customer = await assertVerifiedCustomer(principal);
  const body = messageText(input.message);
  await takeAttempt(`customer-request:${customer.userId}`, REQUESTS_PER_CUSTOMER, now);
  await withTransaction(async (tx) => {
    const request = await ownOpenRequest(tx, customer.userId, reference);
    await tx.requestMessage.create({ data: { requestId: request.id, authorId: customer.userId, fromCustomer: true, body, createdAt: now } });
    await tx.customerRequest.update({ where: { id: request.id }, data: { status: "OPEN", updatedAt: now } });
    await enqueueEvent(tx, {
      type: CUSTOMER_EVENTS.customerMessage,
      aggregateType: "customer_request",
      aggregateId: request.id,
      payload: { requestId: request.id },
    });
  });
}

/**
 * The customer asks for a change of a sent version: the version is declined,
 * with the customer's words kept next to it, and the team prepares another.
 */
export async function requestQuoteChange(
  principal: Principal,
  reference: string,
  input: { versionId: string; message: string },
  now: Date = new Date(),
): Promise<void> {
  const customer = await assertVerifiedCustomer(principal);
  const body = messageText(input.message);
  if (!/^[0-9a-f-]{36}$/i.test(input.versionId)) throw new NotFoundError();
  await withTransaction(async (tx) => {
    const request = await ownOpenRequest(tx, customer.userId, reference);
    const version = await tx.quoteVersion.findFirst({
      where: { id: input.versionId, quote: { requestId: request.id } },
      select: { id: true, status: true, validUntil: true },
    });
    if (!version) throw new NotFoundError();
    if (version.status !== "SENT" || isQuoteExpired(version, now)) {
      throw new ConflictError("Cette version du devis n’attend plus de réponse. Rechargez la page.");
    }
    const declined = await tx.quoteVersion.updateMany({ where: { id: version.id, status: "SENT" }, data: { status: "DECLINED" } });
    if (declined.count !== 1) throw new ConflictError("Cette version du devis n’attend plus de réponse. Rechargez la page.");
    await tx.statusTransition.create({
      data: { entityType: "QUOTE_VERSION", entityId: version.id, fromStatus: "SENT", toStatus: "DECLINED", actorId: customer.userId, reason: body },
    });
    await tx.requestMessage.create({
      data: { requestId: request.id, authorId: customer.userId, fromCustomer: true, body, quoteVersionId: version.id, createdAt: now },
    });
    await tx.customerRequest.update({ where: { id: request.id }, data: { status: "OPEN", updatedAt: now } });
    await recordAudit(tx, { actorId: customer.userId, action: "customers.quote.change_requested", entityType: "quote_version", entityId: version.id });
    await enqueueEvent(tx, {
      type: CUSTOMER_EVENTS.changeRequested,
      aggregateType: "customer_request",
      aggregateId: request.id,
      payload: { requestId: request.id, versionId: version.id },
      dedupeKey: `${CUSTOMER_EVENTS.changeRequested}:${version.id}`,
    });
  });
}

// ───────────────────────────── Administration

export type RequestFilters = { status?: CustomerRequestStatus; kind?: CustomerRequestKind };

/** The requests, those waiting for the team first, then the most recent. */
export async function listRequests(principal: Principal, filters: RequestFilters = {}) {
  assertAdministrator(principal);
  const rows = await getDb().customerRequest.findMany({
    where: { status: filters.status, kind: filters.kind },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 200,
    select: {
      reference: true,
      kind: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      customer: { select: { user: { select: { fullName: true, email: true } } } },
      vehicle: {
        select: {
          reference: true,
          commercialStatus: true,
          currentRevision: { select: { brand: true, modelName: true, modelYear: true } },
          category: { select: { labels: true } },
          sellerCompany: { select: { legalName: true, tradeName: true } },
        },
      },
    },
  });
  // The open ones first: they wait for an answer.
  return rows.sort((left, right) => Number(right.status === "OPEN") - Number(left.status === "OPEN"));
}

export async function countOpenRequests(principal: Principal): Promise<number> {
  assertAdministrator(principal);
  return getDb().customerRequest.count({ where: { status: "OPEN" } });
}

/** One request for the team: the customer, the vehicle, the thread, the quote versions. */
export async function getRequestForAdmin(principal: Principal, reference: string, now: Date = new Date()) {
  assertAdministrator(principal);
  validReference(reference);
  const request = await loadRequest({ reference }, now);
  const extra = await getDb().customerRequest.findUniqueOrThrow({
    where: { reference },
    select: {
      customer: {
        select: {
          billingName: true,
          billingAddress: true,
          billingCity: true,
          billingCountryCode: true,
          deliveryAddress: true,
          deliveryCity: true,
          deliveryCountryCode: true,
          user: { select: { fullName: true, email: true, phone: true, emailVerifiedAt: true } },
        },
      },
      vehicle: {
        select: {
          identifier: true,
          identifierType: true,
          sellerCompany: { select: { legalName: true, tradeName: true, status: true } },
          currentRevision: {
            select: { priceAmountMinor: true, currencyCode: true, locationCity: true, locationCountryCode: true, currency: { select: { minorUnitDigits: true } } },
          },
        },
      },
    },
  });
  return { ...request, customer: extra.customer, vehicleDetails: extra.vehicle };
}

async function requestForTeam(tx: DbTransaction, reference: string) {
  validReference(reference);
  const request = await tx.customerRequest.findUnique({
    where: { reference },
    select: { id: true, status: true, customerId: true, vehicleId: true, sellerCompanyId: true },
  });
  if (!request) throw new NotFoundError();
  if (request.status === "CLOSED") throw new BusinessRuleError("Cette demande est close.", "REQUEST_CLOSED");
  return request;
}

/** An answer of the team in the thread; the customer is told by e-mail. */
export async function replyToRequest(principal: Principal, reference: string, input: { message: string }, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const body = messageText(input.message);
  await withTransaction(async (tx) => {
    const request = await requestForTeam(tx, reference);
    await tx.requestMessage.create({ data: { requestId: request.id, authorId: principal.userId, fromCustomer: false, body, createdAt: now } });
    await tx.customerRequest.update({ where: { id: request.id }, data: { status: "ANSWERED", updatedAt: now } });
    await recordAudit(tx, { actorId: principal.userId, action: "customers.request.answered", entityType: "customer_request", entityId: request.id });
    await enqueueEvent(tx, { type: CUSTOMER_EVENTS.requestAnswered, aggregateType: "customer_request", aggregateId: request.id, payload: { requestId: request.id } });
  });
}

/** Closes a request for good, with the reason written in the thread. */
export async function closeRequest(principal: Principal, reference: string, input: { message: string }, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const body = messageText(input.message);
  await withTransaction(async (tx) => {
    const request = await requestForTeam(tx, reference);
    await tx.requestMessage.create({ data: { requestId: request.id, authorId: principal.userId, fromCustomer: false, body, createdAt: now } });
    const closed = await tx.customerRequest.updateMany({ where: { id: request.id, status: { not: "CLOSED" } }, data: { status: "CLOSED", updatedAt: now } });
    if (closed.count !== 1) throw new ConflictError("Cette demande vient d’être modifiée. Rechargez la page.");
    await recordAudit(tx, { actorId: principal.userId, action: "customers.request.closed", entityType: "customer_request", entityId: request.id, reason: body });
    await enqueueEvent(tx, { type: CUSTOMER_EVENTS.requestAnswered, aggregateType: "customer_request", aggregateId: request.id, payload: { requestId: request.id } });
  });
}

export type QuoteInput = {
  price: string;
  currencyCode: string;
  discount: string;
  /** Up to ten fees; an empty amount is "to be confirmed". */
  fees: { label: string; amount: string }[];
  /** A date, `YYYY-MM-DD`: the version is valid until the end of that day in Djibouti. */
  validUntil: string;
  paymentTerms: string;
  deliveryTerms: string;
  message: string;
};

/**
 * Sends a new version of the quote of a request (COM-01): vehicle, seller and
 * customer come from the request; price, currency, discount, fees, validity,
 * payment and delivery terms from the team. The previous version still
 * waiting for an answer is withdrawn in the same transaction.
 */
export async function sendQuoteVersion(principal: Principal, reference: string, input: QuoteInput, now: Date = new Date()): Promise<{ versionNumber: number }> {
  assertAdministrator(principal);
  const fieldErrors: Record<string, string[]> = {};
  const currency = await getDb().currency.findUnique({ where: { code: input.currencyCode }, select: { code: true, minorUnitDigits: true } });
  if (!currency) fieldErrors.currencyCode = ["Choisissez la devise du prix."];
  const amount = (text: string, field: string, required: boolean): bigint | null => {
    if (!text.trim()) {
      if (required) fieldErrors[field] = ["Indiquez le prix."];
      return null;
    }
    if (!currency) return null;
    try {
      return parseDecimalAmount(text, currency).amountMinor;
    } catch (error) {
      fieldErrors[field] = [error instanceof Error ? error.message : "Montant invalide."];
      return null;
    }
  };
  const price = amount(input.price, "price", true);
  if (price === 0n) fieldErrors.price = ["Le prix doit être supérieur à zéro."];
  const discount = amount(input.discount, "discount", false) ?? 0n;
  if (price !== null && discount >= price) fieldErrors.discount = ["La remise doit rester inférieure au prix."];

  const fees = input.fees
    .map((fee) => ({ label: fee.label.trim().replace(/\s+/g, " "), amount: fee.amount.trim() }))
    .filter((fee) => fee.label || fee.amount);
  if (fees.length > MAX_FEES) fieldErrors.fees = [`${MAX_FEES} frais au plus.`];
  const feeRows = fees.map((fee, index) => {
    if (!fee.label || fee.label.length > 120) fieldErrors[`fee${index}`] = ["Nommez chaque frais (120 caractères au plus)."];
    return { label: fee.label, amountMinor: amount(fee.amount, `fee${index}`, false), position: index };
  });

  let validUntil: Date | null = null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.validUntil)) fieldErrors.validUntil = ["Indiquez la date de fin de validité."];
  else {
    validUntil = new Date(`${input.validUntil}${END_OF_DAY_DJIBOUTI}`);
    if (Number.isNaN(validUntil.getTime()) || validUntil <= now) fieldErrors.validUntil = ["La date de fin de validité doit être à venir."];
  }
  const paymentTerms = input.paymentTerms.trim();
  const deliveryTerms = input.deliveryTerms.trim();
  if (!paymentTerms) fieldErrors.paymentTerms = ["Indiquez les modalités de règlement."];
  if (!deliveryTerms) fieldErrors.deliveryTerms = ["Indiquez les modalités de livraison."];
  if (paymentTerms.length > 2000) fieldErrors.paymentTerms = ["2000 caractères au plus."];
  if (deliveryTerms.length > 2000) fieldErrors.deliveryTerms = ["2000 caractères au plus."];
  const note = input.message.trim();
  if (note.length > MAX_MESSAGE) fieldErrors.message = [`Le texte ne peut pas dépasser ${MAX_MESSAGE} caractères.`];
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  try {
    return await withTransaction(async (tx) => {
      const request = await requestForTeam(tx, reference);
      const quote =
        (await tx.quote.findUnique({ where: { requestId: request.id }, select: { id: true } })) ??
        (await tx.quote.create({
          data: {
            reference: generatePublicReference("quote"),
            customerId: request.customerId,
            vehicleId: request.vehicleId,
            sellerCompanyId: request.sellerCompanyId,
            requestId: request.id,
            createdAt: now,
          },
          select: { id: true },
        }));
      const last = await tx.quoteVersion.findFirst({ where: { quoteId: quote.id }, orderBy: { versionNumber: "desc" }, select: { versionNumber: true } });
      if (await tx.quoteVersion.count({ where: { quoteId: quote.id, status: "ACCEPTED" } })) {
        throw new BusinessRuleError("Ce devis est déjà accepté : il ne reçoit plus de nouvelle version.", "QUOTE_ACCEPTED");
      }

      const previous = await tx.quoteVersion.findMany({ where: { quoteId: quote.id, status: "SENT" }, select: { id: true, validUntil: true } });
      for (const old of previous) {
        const ended = isQuoteExpired({ status: "SENT", validUntil: old.validUntil }, now) ? "EXPIRED" : "WITHDRAWN";
        await tx.quoteVersion.update({ where: { id: old.id }, data: { status: ended } });
        await tx.statusTransition.create({ data: { entityType: "QUOTE_VERSION", entityId: old.id, fromStatus: "SENT", toStatus: ended, actorId: principal.userId } });
      }

      const versionNumber = (last?.versionNumber ?? 0) + 1;
      const version = await tx.quoteVersion.create({
        data: {
          quoteId: quote.id,
          versionNumber,
          status: "SENT",
          currencyCode: currency!.code,
          vehiclePriceAmountMinor: price!,
          discountAmountMinor: discount,
          validUntil,
          paymentTerms,
          deliveryTerms,
          createdById: principal.userId,
          sentAt: now,
          createdAt: now,
          fees: { create: feeRows },
        },
        select: { id: true },
      });
      await tx.statusTransition.create({ data: { entityType: "QUOTE_VERSION", entityId: version.id, toStatus: "SENT", actorId: principal.userId } });
      if (note) {
        await tx.requestMessage.create({ data: { requestId: request.id, authorId: principal.userId, fromCustomer: false, body: note, quoteVersionId: version.id, createdAt: now } });
      }
      await tx.customerRequest.update({ where: { id: request.id }, data: { status: "ANSWERED", updatedAt: now } });
      await recordAudit(tx, {
        actorId: principal.userId,
        action: "customers.quote.sent",
        entityType: "quote_version",
        entityId: version.id,
        metadata: { requestId: request.id, versionNumber, currencyCode: currency!.code, priceMinor: price!.toString() },
      });
      await enqueueEvent(tx, {
        type: CUSTOMER_EVENTS.quoteSent,
        aggregateType: "customer_request",
        aggregateId: request.id,
        payload: { requestId: request.id, versionId: version.id },
        dedupeKey: `${CUSTOMER_EVENTS.quoteSent}:${version.id}`,
      });
      return { versionNumber };
    });
  } catch (error) {
    const rule = readConstraintViolation(error)?.constraint;
    if (rule === "quote_versions_sent_quote_key" || rule === "quote_versions_quote_id_version_number_key") {
      throw new ConflictError("Une version vient d’être envoyée pour cette demande. Rechargez la page.", { cause: error });
    }
    throw error;
  }
}
