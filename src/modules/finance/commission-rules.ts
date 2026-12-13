import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { ValidationError } from "@/core/errors/app-error";
import type { CommissionRounding } from "@/generated/prisma/client";
import { type Principal, assertAdministrator } from "@/modules/identity";
import { parseRatePercent, rateFromDecimal, rateToDecimalText } from "./commission-math";
import { REASON_MAX_LENGTH } from "@/core/validation/reason";

/**
 * The commission rules (lot 16, decision BD-01 of 3 December 2026): the base
 * is the vehicle price after the discount, without the fees of the quote, and
 * the commission is rounded to the nearest minor unit, half up. These terms
 * are the decision and live here only; the rate is not a decision of the
 * code: the team records it, and none is delivered.
 *
 * A rule is never changed. A new rate is a new rule with its start date; the
 * rule in force when a payment is confirmed is copied into that sale, so a
 * later rate never touches an earlier sale.
 */
export const COMMISSION_POLICY: { appliesAfterDiscount: boolean; includesFees: boolean; roundingMode: CommissionRounding } = {
  appliesAfterDiscount: true,
  includesFees: false,
  roundingMode: "HALF_UP",
};

export const COMMISSION_RATE_MISSING_MESSAGE =
  "Aucun taux de commission n’est en vigueur : enregistrez-le dans « Commissions » avant de confirmer un paiement.";

const RULE_SELECT = {
  id: true,
  sellerCompanyId: true,
  ratePercent: true,
  appliesAfterDiscount: true,
  includesFees: true,
  roundingMode: true,
  effectiveFrom: true,
  createdAt: true,
  createdBy: { select: { fullName: true } },
} as const;

/**
 * The rule in force for a seller at a moment: the latest exception of that
 * seller already started, otherwise the latest platform rule already started.
 */
export async function findRuleInForce(tx: DbTransaction, sellerCompanyId: string, at: Date) {
  const exception = await tx.commissionRule.findFirst({
    where: { sellerCompanyId, effectiveFrom: { lte: at } },
    orderBy: { effectiveFrom: "desc" },
    select: RULE_SELECT,
  });
  if (exception) return exception;
  return tx.commissionRule.findFirst({ where: { sellerCompanyId: null, effectiveFrom: { lte: at } }, orderBy: { effectiveFrom: "desc" }, select: RULE_SELECT });
}

/** The platform rules for the team: the one in force, those to come, and the past ones. */
export async function getCommissionRules(principal: Principal, now: Date = new Date()) {
  assertAdministrator(principal);
  const rows = await getDb().commissionRule.findMany({ where: { sellerCompanyId: null }, orderBy: { effectiveFrom: "desc" }, select: RULE_SELECT });
  const rules = rows.map((row) => ({ ...row, rate: rateFromDecimal(row.ratePercent) }));
  const current = rules.find((rule) => rule.effectiveFrom <= now) ?? null;
  return {
    current,
    upcoming: rules.filter((rule) => rule.effectiveFrom > now).reverse(),
    past: rules.filter((rule) => rule.effectiveFrom <= now && rule !== current),
  };
}

/**
 * The team records the platform rate, from now or from a later date. The
 * terms of decision BD-01 come with it. A past date is refused: a rate never
 * reaches back to sales already made.
 */
export async function recordCommissionRate(
  principal: Principal,
  input: { ratePercent: string; effectiveFrom: Date | null; reason: string },
  now: Date = new Date(),
): Promise<void> {
  assertAdministrator(principal);
  const admin = principal;
  const rate = parseRatePercent(input.ratePercent);
  const fieldErrors: Record<string, string[]> = {};
  if (rate === null) fieldErrors.ratePercent = ["Indiquez un taux entre 0 et 100, avec quatre décimales au plus."];
  if (input.effectiveFrom && Number.isNaN(input.effectiveFrom.getTime())) fieldErrors.effectiveFrom = ["Date invalide."];
  else if (input.effectiveFrom && input.effectiveFrom < now) fieldErrors.effectiveFrom = ["Choisissez une date à venir, ou laissez vide pour appliquer le taux dès maintenant."];
  // A sensitive change keeps its reason (lot 23).
  const reason = input.reason.trim();
  if (!reason) fieldErrors.reason = ["Indiquez le motif."];
  else if (reason.length > REASON_MAX_LENGTH) fieldErrors.reason = [`Le texte ne peut pas dépasser ${REASON_MAX_LENGTH} caractères.`];
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  const effectiveFrom = input.effectiveFrom ?? now;
  try {
    await withTransaction(async (tx) => {
      const rule = await tx.commissionRule.create({
        data: { ratePercent: rateToDecimalText(rate!), ...COMMISSION_POLICY, effectiveFrom, createdById: admin.userId },
        select: { id: true },
      });
      await recordAudit(tx, {
        actorId: admin.userId,
        action: "finance.commission_rule.recorded",
        entityType: "commission_rule",
        entityId: rule.id,
        reason,
        metadata: { ratePercent: rateToDecimalText(rate!), effectiveFrom: effectiveFrom.toISOString(), ...COMMISSION_POLICY },
      });
    });
  } catch (error) {
    if (readConstraintViolation(error)?.constraint === "commission_rules_default_effective_key") {
      throw new ValidationError(undefined, { effectiveFrom: ["Un taux commence déjà à cette date. Choisissez une autre date."] });
    }
    throw error;
  }
}
