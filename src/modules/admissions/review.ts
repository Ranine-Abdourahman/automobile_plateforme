import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { type Page, type Pagination, buildPage, toSkipTake } from "@/core/pagination/pagination";
import type { ApplicationNoteChannel, Prisma, SellerApplicationStatus } from "@/generated/prisma/client";
import { type Principal, assertAdministrator } from "@/modules/identity";
import { APPLICATION_EVENTS } from "./events";

/**
 * Review of the seller applications by the administrators (VEN-05).
 *
 * Every function starts by checking that the caller is an administrator who
 * passed the second factor. A change of state is conditional on the state the
 * administrator saw, is recorded in the history with its author and reason,
 * leaves an audit trace and, when the applicant must hear of it, an event that
 * sends the e-mail after commit. Acceptance and the invitation are lot 07.
 */

export const NOTE_CHANNELS: ApplicationNoteChannel[] = ["PHONE", "EMAIL", "MEETING", "OTHER"];
const NOTE_MAX_LENGTH = 4000;
const REASON_MAX_LENGTH = 2000;
const SEARCH_MAX_LENGTH = 100;

export type ApplicationFilters = { search?: string; status?: SellerApplicationStatus };

export type ApplicationListItem = {
  id: string;
  companyName: string;
  email: string;
  phone: string;
  status: SellerApplicationStatus;
  createdAt: Date;
  noteCount: number;
};

/** Applications, newest first, found by company, e-mail or phone and filtered by state. */
export async function listApplications(
  principal: Principal,
  filters: ApplicationFilters,
  pagination: Pagination,
): Promise<Page<ApplicationListItem>> {
  assertAdministrator(principal);
  const search = filters.search?.trim().slice(0, SEARCH_MAX_LENGTH);
  const digits = search?.replace(/[\s().-]/g, "");
  const where: Prisma.SellerApplicationWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(search
      ? {
          OR: [
            { companyName: { contains: search, mode: "insensitive" } },
            { email: { contains: search.toLowerCase() } },
            ...(digits && /^\+?\d{3,}$/.test(digits) ? [{ phone: { contains: digits } }] : []),
          ],
        }
      : {}),
  };

  const db = getDb();
  const [rows, total] = await Promise.all([
    db.sellerApplication.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...toSkipTake(pagination),
      select: { id: true, companyName: true, email: true, phone: true, status: true, createdAt: true, _count: { select: { notes: true } } },
    }),
    db.sellerApplication.count({ where }),
  ]);
  return buildPage(
    rows.map(({ _count, ...row }) => ({ ...row, noteCount: _count.notes })),
    total,
    pagination,
  );
}

/** Number of applications in each state, for the filter of the list. */
export async function countApplicationsByStatus(principal: Principal): Promise<Record<SellerApplicationStatus, number>> {
  assertAdministrator(principal);
  const groups = await getDb().sellerApplication.groupBy({ by: ["status"], _count: { _all: true } });
  const counts: Record<SellerApplicationStatus, number> = { RECEIVED: 0, IN_REVIEW: 0, INFO_REQUESTED: 0, ACCEPTED: 0, REJECTED: 0 };
  for (const group of groups) counts[group.status] = group._count._all;
  return counts;
}

export type EmailState = { type: string; status: "PENDING" | "PROCESSING" | "DONE" | "FAILED"; attempts: number; lastError: string | null; createdAt: Date; processedAt: Date | null };

/** Everything an administrator needs on one page: the request, the notes, the history and the e-mails. */
export async function getApplicationReview(principal: Principal, applicationId: string) {
  assertAdministrator(principal);
  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) throw new NotFoundError();
  const db = getDb();
  const application = await db.sellerApplication.findUnique({
    where: { id: applicationId },
    select: {
      id: true,
      companyName: true,
      email: true,
      phone: true,
      status: true,
      locale: true,
      decisionReason: true,
      decidedAt: true,
      createdAt: true,
      decidedBy: { select: { fullName: true } },
      company: { select: { status: true } },
      invitations: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          expiresAt: true,
          createdAt: true,
          consumedAt: true,
          revokedAt: true,
          createdBy: { select: { fullName: true } },
        },
      },
      notes: {
        orderBy: { createdAt: "desc" },
        select: { id: true, channel: true, body: true, createdAt: true, author: { select: { fullName: true } } },
      },
    },
  });
  if (!application) throw new NotFoundError();

  const [history, emails] = await Promise.all([
    db.statusTransition.findMany({
      where: { entityType: "SELLER_APPLICATION", entityId: applicationId },
      orderBy: { createdAt: "desc" },
      select: { id: true, fromStatus: true, toStatus: true, reason: true, createdAt: true, actor: { select: { fullName: true } } },
    }),
    db.outboxEvent.findMany({
      where: { aggregateType: "seller_application", aggregateId: applicationId },
      orderBy: { createdAt: "desc" },
      select: { type: true, status: true, attempts: true, lastError: true, createdAt: true, processedAt: true },
    }),
  ]);
  return { application, history, emails: emails as EmailState[] };
}

/** An internal note: a contact made, what was said. Never sent to the applicant. */
export async function addApplicationNote(
  principal: Principal,
  applicationId: string,
  input: { channel: string; body: string },
): Promise<void> {
  assertAdministrator(principal);
  const body = input.body.trim();
  const fieldErrors: Record<string, string[]> = {};
  if (!NOTE_CHANNELS.includes(input.channel as ApplicationNoteChannel)) fieldErrors.channel = ["Choisissez le moyen de contact."];
  if (!body) fieldErrors.body = ["La note est vide."];
  else if (body.length > NOTE_MAX_LENGTH) fieldErrors.body = [`La note ne peut pas dépasser ${NOTE_MAX_LENGTH} caractères.`];
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  await withTransaction(async (tx) => {
    const exists = await tx.sellerApplication.findUnique({ where: { id: applicationId }, select: { id: true } });
    if (!exists) throw new NotFoundError();
    await tx.sellerApplicationNote.create({
      data: { applicationId, authorId: principal.userId, channel: input.channel as ApplicationNoteChannel, body },
    });
  });
}

type ReviewAction = "start_review" | "request_information" | "reject";

const FROM: Record<ReviewAction, SellerApplicationStatus[]> = {
  start_review: ["RECEIVED", "INFO_REQUESTED"],
  request_information: ["RECEIVED", "IN_REVIEW"],
  reject: ["RECEIVED", "IN_REVIEW", "INFO_REQUESTED"],
};
const TO: Record<ReviewAction, SellerApplicationStatus> = {
  start_review: "IN_REVIEW",
  request_information: "INFO_REQUESTED",
  reject: "REJECTED",
};

/** What can be done with the invitation of an application in this state (lot 07). */
export function invitationActions(application: {
  status: SellerApplicationStatus;
  company: { status: string } | null;
  invitations: { status: string }[];
}): { accept: boolean; resend: boolean; revoke: boolean } {
  const registrationOpen = !application.company || application.company.status === "REGISTRATION_IN_PROGRESS";
  return {
    accept: ["RECEIVED", "IN_REVIEW", "INFO_REQUESTED"].includes(application.status),
    resend: application.status === "ACCEPTED" && registrationOpen,
    revoke: application.invitations.some((invitation) => invitation.status === "SENT"),
  };
}

/** The actions an administrator may take on an application in this state. */
export function availableReviewActions(status: SellerApplicationStatus): ReviewAction[] {
  return (Object.keys(FROM) as ReviewAction[]).filter((action) => FROM[action].includes(status));
}

/**
 * Moves an application on. `expected` is the state the administrator saw: if
 * someone else acted meanwhile, nothing changes and the page must be reloaded.
 * A request for information and a rejection need a text, which is sent to the
 * applicant; the reason of a rejection is kept on the application.
 */
export async function reviewApplication(
  principal: Principal,
  applicationId: string,
  input: { action: string; expected: string; text?: string },
  now: Date = new Date(),
): Promise<void> {
  assertAdministrator(principal);
  const action = input.action as ReviewAction;
  if (!(action in FROM)) throw new ValidationError("Action inconnue.");
  const text = (input.text ?? "").trim();
  if (action !== "start_review") {
    if (!text) {
      throw new ValidationError(undefined, {
        text: [action === "reject" ? "Indiquez le motif du refus." : "Indiquez les informations demandées."],
      });
    }
    if (text.length > REASON_MAX_LENGTH) throw new ValidationError(undefined, { text: [`Le texte ne peut pas dépasser ${REASON_MAX_LENGTH} caractères.`] });
  }
  const expected = input.expected as SellerApplicationStatus;
  if (!FROM[action].includes(expected)) throw new ConflictError("Cette action n’est pas possible dans l’état actuel de la candidature.");

  await withTransaction(async (tx) => {
    const changed = await tx.sellerApplication.updateMany({
      where: { id: applicationId, status: expected },
      data: {
        status: TO[action],
        ...(action === "reject" ? { decidedById: principal.userId, decidedAt: now, decisionReason: text } : {}),
      },
    });
    if (changed.count !== 1) {
      const exists = await tx.sellerApplication.findUnique({ where: { id: applicationId }, select: { id: true } });
      if (!exists) throw new NotFoundError();
      throw new ConflictError("Cette candidature a changé entre-temps. Rechargez la page.");
    }

    const transition = await tx.statusTransition.create({
      data: {
        entityType: "SELLER_APPLICATION",
        entityId: applicationId,
        fromStatus: expected,
        toStatus: TO[action],
        actorId: principal.userId,
        reason: text || null,
      },
      select: { id: true },
    });
    await recordAudit(tx, {
      actorId: principal.userId,
      action: `admissions.application.${action}`,
      entityType: "seller_application",
      entityId: applicationId,
      reason: text || undefined,
      metadata: { from: expected, to: TO[action] },
    });
    if (action !== "start_review") {
      const type = action === "reject" ? APPLICATION_EVENTS.rejected : APPLICATION_EVENTS.infoRequested;
      await enqueueEvent(tx, {
        type,
        aggregateType: "seller_application",
        aggregateId: applicationId,
        payload: { applicationId, transitionId: transition.id },
        dedupeKey: `${type}:${transition.id}`,
      });
    }
  });
}
