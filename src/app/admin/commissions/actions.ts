"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { recordCommissionRate, recordLedgerAdjustment } from "@/modules/finance";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/** A typed day starts at midnight in Djibouti (UTC+3, no daylight saving time). */
function startOfDay(day: string): Date | null {
  if (!day.trim()) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00+03:00`) : new Date(Number.NaN);
}

/** Records the platform commission rate (lot 16); the module checks the administrator again. */
export async function recordRateAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await recordCommissionRate(await getPrincipal(), {
      ratePercent: text(formData, "ratePercent"), effectiveFrom: startOfDay(text(formData, "effectiveFrom")),
      reason: text(formData, "reason"),
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/admin/commissions");
  return { status: "done", message: t.admin.commissionsAdmin.saved };
}

/** Adds a correction line to a seller's account, bound to the seller. */
export async function adjustAccountAction(sellerCompanyId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await recordLedgerAdjustment(await getPrincipal(), sellerCompanyId, {
      currencyCode: text(formData, "currencyCode"),
      amount: text(formData, "amount"),
      direction: text(formData, "direction") === "debit" ? "debit" : "credit",
      reason: text(formData, "reason"),
      orderReference: text(formData, "orderReference"),
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/admin/commissions");
  revalidatePath(`/admin/commissions/${sellerCompanyId}`);
  revalidatePath("/vendeur/ventes", "layout");
  return { status: "done", message: t.admin.commissionsAdmin.adjusted };
}
