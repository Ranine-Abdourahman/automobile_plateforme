"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { decidePayoutDetailsChange, decideSellerFile, reactivateSeller, suspendSeller } from "@/modules/admissions";

/** Final validation of a seller file. The module checks the administrator and the state again. */
export async function decideAction(companyId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  try {
    await decideSellerFile(await getPrincipal(), companyId, { decision: text("action"), text: text("text") });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/admin/vendeurs/${companyId}`);
  revalidatePath("/admin/vendeurs");
  return { status: "done", message: t.admin.review.done };
}

/** Suspends or reactivates a seller (lot 23), with the reason sent to the seller. */
export async function sellerStatusAction(companyId: string, change: "suspend" | "reactivate", _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  const reason = formData.get("reason");
  try {
    const input = { reason: typeof reason === "string" ? reason : "" };
    if (change === "suspend") await suspendSeller(await getPrincipal(), companyId, input);
    else await reactivateSeller(await getPrincipal(), companyId, input);
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/admin/vendeurs/${companyId}`);
  revalidatePath("/admin/vendeurs");
  return { status: "done", message: change === "suspend" ? t.operations.seller.suspended : t.operations.seller.reactivated };
}

/** The team's check of a change of payout details asked by the seller (lot 23, INS-06). */
export async function payoutDetailsAction(companyId: string, payoutDetailsId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  try {
    await decidePayoutDetailsChange(await getPrincipal(), payoutDetailsId, { decision: text("decision"), reason: text("reason") });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/admin/vendeurs/${companyId}`);
  return { status: "done", message: t.operations.seller.decided };
}
