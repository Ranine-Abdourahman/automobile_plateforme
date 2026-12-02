import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { type Page, type Pagination, buildPage, toSkipTake } from "@/core/pagination/pagination";
import type { SellerCompanyStatus } from "@/generated/prisma/client";
import { type Principal, assertAdministrator } from "@/modules/identity";
import { DOSSIER_EVENTS } from "./events";

/**
 * Lot 09, second validation: an administrator examines a submitted file and
 * asks for corrections, rejects it, or activates the seller. Activation is
 * possible once, from a file waiting for validation; it also validates the
 * payout details the seller gave. Only then may the seller publish and sell.
 */

const REASON_MAX_LENGTH = 2000;

export type SellerFileListItem = {
  id: string;
  legalName: string;
  contactEmail: string;
  status: SellerCompanyStatus;
  submittedAt: Date | null;
  createdAt: Date;
};

export async function listSellerFiles(
  principal: Principal,
  filters: { status?: SellerCompanyStatus; search?: string },
  pagination: Pagination,
): Promise<Page<SellerFileListItem>> {
  assertAdministrator(principal);
  const search = filters.search?.trim().slice(0, 100);
  const where = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(search
      ? { OR: [{ legalName: { contains: search, mode: "insensitive" as const } }, { contactEmail: { contains: search.toLowerCase() } }] }
      : {}),
  };
  const db = getDb();
  const [items, total] = await Promise.all([
    db.sellerCompany.findMany({
      where,
      orderBy: [{ submittedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      ...toSkipTake(pagination),
      select: { id: true, legalName: true, contactEmail: true, status: true, submittedAt: true, createdAt: true },
    }),
    db.sellerCompany.count({ where }),
  ]);
  return buildPage(items, total, pagination);
}

export async function countSellerFilesByStatus(principal: Principal): Promise<Record<SellerCompanyStatus, number>> {
  assertAdministrator(principal);
  const groups = await getDb().sellerCompany.groupBy({ by: ["status"], _count: { _all: true } });
  const counts: Record<SellerCompanyStatus, number> = {
    REGISTRATION_IN_PROGRESS: 0,
    PENDING_VALIDATION: 0,
    CHANGES_REQUESTED: 0,
    ACTIVE: 0,
    SUSPENDED: 0,
    REJECTED: 0,
  };
  for (const group of groups) counts[group.status] = group._count._all;
  return counts;
}

/** The whole file, for the administrator: fields, categories, payout details, documents, history, e-mails. */
export async function getSellerFileReview(principal: Principal, companyId: string) {
  assertAdministrator(principal);
  if (!/^[0-9a-f-]{36}$/i.test(companyId)) throw new NotFoundError();
  const db = getDb();
  const company = await db.sellerCompany.findUnique({
    where: { id: companyId },
    select: {
      id: true,
      applicationId: true,
      status: true,
      legalName: true,
      tradeName: true,
      countryCode: true,
      city: true,
      address: true,
      representativeName: true,
      representativeTitle: true,
      phone: true,
      contactEmail: true,
      activityDescription: true,
      submittedAt: true,
      activatedAt: true,
      createdAt: true,
      activatedBy: { select: { fullName: true } },
      members: { select: { id: true, fullName: true, email: true, status: true } },
      declaredCategories: { select: { category: { select: { code: true, labels: true } } } },
      payoutDetails: {
        where: { status: { in: ["PENDING_VALIDATION", "VALIDATED"] } },
        orderBy: { createdAt: "desc" },
        select: { id: true, status: true, accountHolderName: true, institutionName: true, accountIdentifier: true, additionalDetails: true, createdAt: true },
      },
      dossierDocuments: {
        orderBy: { createdAt: "asc" },
        select: { id: true, kind: true, removedAt: true, createdAt: true, storedFile: { select: { id: true, originalName: true, contentType: true, byteSize: true } } },
      },
    },
  });
  if (!company) throw new NotFoundError();
  const [history, emails] = await Promise.all([
    db.statusTransition.findMany({
      where: { entityType: "SELLER_COMPANY", entityId: companyId },
      orderBy: { createdAt: "desc" },
      select: { id: true, fromStatus: true, toStatus: true, reason: true, createdAt: true, actor: { select: { fullName: true } } },
    }),
    db.outboxEvent.findMany({
      where: { aggregateType: "seller_company", aggregateId: companyId },
      orderBy: { createdAt: "desc" },
      select: { type: true, status: true, attempts: true, lastError: true, createdAt: true, processedAt: true },
    }),
  ]);
  return { company, history, emails };
}

type Decision = "activate" | "request_changes" | "reject";
const TO: Record<Decision, SellerCompanyStatus> = { activate: "ACTIVE", request_changes: "CHANGES_REQUESTED", reject: "REJECTED" };

/** What an administrator may decide on a file in this state. */
export function sellerFileDecisions(status: SellerCompanyStatus): Decision[] {
  return status === "PENDING_VALIDATION" ? ["activate", "request_changes", "reject"] : [];
}

export async function decideSellerFile(
  principal: Principal,
  companyId: string,
  input: { decision: string; text?: string },
  now: Date = new Date(),
): Promise<void> {
  assertAdministrator(principal);
  const decision = input.decision as Decision;
  if (!(decision in TO)) throw new ValidationError("Action inconnue.");
  const text = (input.text ?? "").trim();
  if (decision !== "activate" && !text) {
    throw new ValidationError(undefined, {
      text: [decision === "reject" ? "Indiquez le motif du refus." : "Indiquez les corrections attendues."],
    });
  }
  if (text.length > REASON_MAX_LENGTH) throw new ValidationError(undefined, { text: [`Le texte ne peut pas dépasser ${REASON_MAX_LENGTH} caractères.`] });

  await withTransaction(async (tx) => {
    const changed = await tx.sellerCompany.updateMany({
      where: { id: companyId, status: "PENDING_VALIDATION" },
      data: {
        status: TO[decision],
        ...(decision === "activate" ? { activatedAt: now, activatedById: principal.userId } : {}),
      },
    });
    if (changed.count !== 1) {
      const exists = await tx.sellerCompany.findUnique({ where: { id: companyId }, select: { id: true } });
      if (!exists) throw new NotFoundError();
      throw new ConflictError("Ce dossier n’attend plus de validation. Rechargez la page.");
    }

    if (decision === "activate") {
      // The payout details the seller gave become the ones payouts will use.
      const pending = await tx.sellerPayoutDetails.findFirst({
        where: { sellerCompanyId: companyId, status: "PENDING_VALIDATION" },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      if (pending) {
        await tx.sellerPayoutDetails.updateMany({ where: { sellerCompanyId: companyId, status: "VALIDATED" }, data: { status: "REPLACED" } });
        await tx.sellerPayoutDetails.update({
          where: { id: pending.id },
          data: { status: "VALIDATED", validatedAt: now, validatedById: principal.userId },
        });
      }
    }

    const transition = await tx.statusTransition.create({
      data: {
        entityType: "SELLER_COMPANY",
        entityId: companyId,
        fromStatus: "PENDING_VALIDATION",
        toStatus: TO[decision],
        actorId: principal.userId,
        reason: text || null,
      },
      select: { id: true },
    });
    await recordAudit(tx, {
      actorId: principal.userId,
      action: `admissions.dossier.${decision}`,
      entityType: "seller_company",
      entityId: companyId,
      reason: text || undefined,
    });
    const type = { activate: DOSSIER_EVENTS.activated, request_changes: DOSSIER_EVENTS.changesRequested, reject: DOSSIER_EVENTS.rejected }[decision];
    await enqueueEvent(tx, {
      type,
      aggregateType: "seller_company",
      aggregateId: companyId,
      payload: { sellerCompanyId: companyId, transitionId: transition.id },
      dedupeKey: `${type}:${transition.id}`,
    });
  });
}
