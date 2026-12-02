import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { withTransaction } from "@/core/db/transaction";
import { ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { type RateLimitRule, takeAttempt } from "@/core/security/rate-limit";
import type { SellerApplicationStatus } from "@/generated/prisma/client";
import { APPLICATION_EVENTS, type ApplicantLocale, DEFAULT_APPLICANT_LOCALE } from "./events";

/** The database rule that allows one live application per address. */
const ACTIVE_EMAIL_RULE = "seller_applications_active_email_key";

/** Technical limits against repeated submissions; not business rules. */
const PER_EMAIL: RateLimitRule = { limit: 5, windowSeconds: 60 * 60 };
const PER_IP: RateLimitRule = { limit: 20, windowSeconds: 60 * 60 };

/** An application in one of these states is still alive: the same address does not open a second one. */
const ACTIVE_STATUSES: SellerApplicationStatus[] = ["RECEIVED", "IN_REVIEW", "INFO_REQUESTED", "ACCEPTED"];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_PATTERN = /^\+[1-9]\d{6,14}$/;

export type SellerApplicationInput = {
  companyName: string;
  email: string;
  phone: string;
  ip: string | null;
  /** Language of the page the request came from: the e-mails to the applicant use it. */
  locale?: ApplicantLocale;
};

/** `+253 77 00 00 00` becomes `+25377000000`; `null` when it is not a number with its country code. */
export function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s().-]/g, "");
  return E164_PATTERN.test(compact) ? compact : null;
}

/**
 * Records the request of a company that wants to sell (VEN-01 to VEN-03).
 *
 * The answer is the same whether the address already has a live application
 * or not: the form never reveals that a company applied. No address is refused
 * on its domain alone.
 *
 * The application, its first state in the history and the event that sends
 * the acknowledgement and notifies the administrators are written in one
 * transaction (VEN-04): the e-mail leaves after commit, and a failed e-mail
 * never loses the application.
 */
export async function submitSellerApplication(input: SellerApplicationInput): Promise<void> {
  const companyName = input.companyName.trim().replace(/\s+/g, " ");
  const email = input.email.trim().toLowerCase();
  const phone = normalizePhone(input.phone);

  const fieldErrors: Record<string, string[]> = {};
  if (companyName.length === 0 || companyName.length > 200) fieldErrors.companyName = ["Le nom de la société est obligatoire."];
  if (email.length > 320 || !EMAIL_PATTERN.test(email)) fieldErrors.email = ["Cette adresse e-mail n’est pas valide."];
  if (!phone) fieldErrors.phone = ["Indiquez le numéro avec son indicatif, par exemple +25377000000."];
  if (!phone || Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  if (input.ip) await takeAttempt(`seller-application:ip:${input.ip}`, PER_IP);
  await takeAttempt(`seller-application:email:${email}`, PER_EMAIL);

  const alive = await getDb().sellerApplication.findFirst({ where: { email, status: { in: ACTIVE_STATUSES } }, select: { id: true } });
  if (alive) return;

  try {
    await withTransaction(async (tx) => {
      const application = await tx.sellerApplication.create({
        data: { companyName, email, phone, locale: input.locale ?? DEFAULT_APPLICANT_LOCALE },
        select: { id: true },
      });
      await tx.statusTransition.create({
        data: { entityType: "SELLER_APPLICATION", entityId: application.id, toStatus: "RECEIVED" },
      });
      await enqueueEvent(tx, {
        type: APPLICATION_EVENTS.received,
        aggregateType: "seller_application",
        aggregateId: application.id,
        payload: { applicationId: application.id },
        dedupeKey: `${APPLICATION_EVENTS.received}:${application.id}`,
      });
    });
  } catch (error) {
    // The same address sent twice at the same moment: the other request created the application.
    if (readConstraintViolation(error)?.constraint === ACTIVE_EMAIL_RULE) return;
    throw error;
  }
}

export type ApplicationSummary = { id: string; companyName: string; status: SellerApplicationStatus; createdAt: Date };

/** The latest applications, for the administration overview. The caller is an administrator. */
export async function listRecentApplications(limit = 5): Promise<ApplicationSummary[]> {
  return getDb().sellerApplication.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
    select: { id: true, companyName: true, status: true, createdAt: true },
  });
}

/** Counters of the admission queues, for the administration overview. */
export async function getAdmissionCounts(): Promise<{ applicationsToReview: number; sellersPending: number; sellersActive: number }> {
  const db = getDb();
  const [applicationsToReview, sellersPending, sellersActive] = await Promise.all([
    db.sellerApplication.count({ where: { status: { in: ["RECEIVED", "IN_REVIEW", "INFO_REQUESTED"] } } }),
    db.sellerCompany.count({ where: { status: "PENDING_VALIDATION" } }),
    db.sellerCompany.count({ where: { status: "ACTIVE" } }),
  ]);
  return { applicationsToReview, sellersPending, sellersActive };
}
