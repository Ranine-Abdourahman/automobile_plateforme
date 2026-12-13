import { recordAudit } from "@/core/audit/audit-log";
import { getEnv } from "@/core/config/env";
import { currentBrandName } from "@/core/settings/platform-identity";
import { type Prisma, getDb } from "@/core/db/client";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { NotFoundError } from "@/core/errors/app-error";
import { PUBLIC_REFERENCE_PATTERN, generatePublicReference } from "@/core/references/public-reference";
import { createObjectStorage } from "@/core/storage";
import { type Principal, assertAdministrator } from "@/modules/identity";
import type { DocumentDraft, DocumentKind, DocumentLinks, DocumentRecipient } from "./content";
import { type DocumentContent, renderDocument } from "./pdf";

/**
 * Issuing a document (lot 20). A document is issued once per operation and
 * recipient: issuing it again returns the one that exists (the event that
 * asks for it may be delivered twice). Its file is kept in private storage
 * and read through `/api/files/[id]`, which checks the reader every time.
 */

export type IssuedDocument = { id: string; reference: string; fileId: string; version: number };

const ISSUED_SELECT = { id: true, reference: true, fileId: true, version: true } as const;

/** The operation a document is about, as `documents_one_per_source` reads it. */
function sourceWhere(type: DocumentKind, recipient: DocumentRecipient, links: DocumentLinks): Prisma.DocumentWhereInput {
  const recipientWhere = recipient.customerId ? { customerId: recipient.customerId } : { sellerCompanyId: recipient.sellerCompanyId };
  const source = links.quoteVersionId
    ? { quoteVersionId: links.quoteVersionId }
    : links.paymentId
      ? { paymentId: links.paymentId }
      : links.refundId
        ? { refundId: links.refundId }
        : links.payoutId
          ? { payoutId: links.payoutId }
          : { orderId: links.orderId };
  return { type, ...recipientWhere, ...source };
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}

/** Writes the file, then the stored file and the document in one transaction; the file is removed if the rows are not written. */
async function store(
  input: { type: DocumentKind; recipient: DocumentRecipient; links: DocumentLinks; locale: string; version: number; content: DocumentContent; issuedAt: Date },
  after?: (tx: DbTransaction, issued: IssuedDocument) => Promise<void>,
) {
  const reference = generatePublicReference("document");
  const data = await renderDocument(input.content, { reference, version: input.version });
  const owner = (input.recipient.customerId ?? input.recipient.sellerCompanyId ?? "").toLowerCase();
  const storageKey = `documents/${owner}/${reference.toLowerCase()}.pdf`;
  const storage = createObjectStorage(getEnv());
  await storage.put(storageKey, data);
  try {
    return await withTransaction(async (tx) => {
      const file = await tx.storedFile.create({
        data: { storageKey, contentType: "application/pdf", byteSize: BigInt(data.length), originalName: `${reference}.pdf`, uploadedById: null, createdAt: input.issuedAt },
        select: { id: true },
      });
      const issued = await tx.document.create({
        data: {
          reference,
          type: input.type,
          fileId: file.id,
          customerId: input.recipient.customerId ?? null,
          sellerCompanyId: input.recipient.sellerCompanyId ?? null,
          orderId: input.links.orderId ?? null,
          quoteVersionId: input.links.quoteVersionId ?? null,
          paymentId: input.links.paymentId ?? null,
          refundId: input.links.refundId ?? null,
          payoutId: input.links.payoutId ?? null,
          issuedAt: input.issuedAt,
          locale: input.locale,
          version: input.version,
          content: input.content as unknown as Prisma.InputJsonObject,
        },
        select: ISSUED_SELECT,
      });
      if (after) await after(tx, issued);
      return issued;
    });
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }
}

/**
 * Issues the document of a draft, or returns the one already issued for the
 * same operation and recipient. Two workers racing on the same event end with
 * one document: the loser's file is removed and the winner's returned.
 */
export async function issueDocument(load: () => Promise<DocumentDraft>, now: Date = new Date()): Promise<IssuedDocument> {
  const draft = await load();
  const where = { ...sourceWhere(draft.type, draft.recipient, draft.links), version: 1 };
  const existing = await getDb().document.findFirst({ where, select: ISSUED_SELECT });
  if (existing) return existing;
  try {
    return await store({ ...draft, version: 1, content: draft.build(now, await currentBrandName()), issuedAt: now });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const winner = await getDb().document.findFirst({ where, select: ISSUED_SELECT });
    if (!winner) throw error;
    return winner;
  }
}

/**
 * A new version of a document, for an administrator (a lost file, a reprint
 * asked for). It renders the content stored with the latest version, word for
 * word: the amounts, terms and parties of the time are never re-read. The
 * earlier versions stay.
 */
export async function reissueDocument(principal: Principal, reference: string, now: Date = new Date()): Promise<IssuedDocument> {
  assertAdministrator(principal);
  if (!PUBLIC_REFERENCE_PATTERN.test(reference)) throw new NotFoundError();
  const found = await getDb().document.findUnique({ where: { reference }, select: { type: true, customerId: true, sellerCompanyId: true, orderId: true, quoteVersionId: true, paymentId: true, refundId: true, payoutId: true } });
  if (!found || found.type === "INVOICE" || found.type === "CREDIT_NOTE") throw new NotFoundError();
  const type = found.type;
  const recipient: DocumentRecipient = found.customerId ? { customerId: found.customerId } : { sellerCompanyId: found.sellerCompanyId! };
  const links: DocumentLinks = {
    orderId: found.orderId ?? undefined,
    quoteVersionId: found.quoteVersionId ?? undefined,
    paymentId: found.paymentId ?? undefined,
    refundId: found.refundId ?? undefined,
    payoutId: found.payoutId ?? undefined,
  };
  const latest = await getDb().document.findFirstOrThrow({
    where: sourceWhere(type, recipient, links),
    orderBy: { version: "desc" },
    select: { version: true, locale: true, content: true },
  });
  return store({ type, recipient, links, locale: latest.locale, version: latest.version + 1, content: latest.content as unknown as DocumentContent, issuedAt: now }, (tx, issued) =>
    recordAudit(tx, { actorId: principal.userId, action: "documents.document.reissued", entityType: "document", entityId: issued.id, metadata: { from: reference, version: issued.version } }),
  );
}
