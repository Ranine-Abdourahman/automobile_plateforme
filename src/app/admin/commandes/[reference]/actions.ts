"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { reissueDocument } from "@/modules/documents";
import { cancelOrder, confirmPayment, rejectPayment, releaseVehicleAfterCheck } from "@/modules/sales";

/**
 * Cancellation of an order by the team, bound to the order; the module checks
 * the administrator again. A waiting order frees its vehicle (lot 14); a paid
 * order, up to the hand-over, keeps it sold until it is checked (lot 19).
 */
export async function cancelOrderAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  const reason = formData.get("message");
  try {
    await cancelOrder(await getPrincipal(), reference, { reason: typeof reason === "string" ? reason : "" });
  } catch (error) {
    const failure = toFormError(error, locale);
    // The form names its text `message`; the module names it `reason`.
    if (failure.status === "error" && failure.fieldErrors.reason) failure.fieldErrors.message = failure.fieldErrors.reason;
    return failure;
  }
  revalidatePath("/admin/commandes");
  revalidatePath(`/admin/commandes/${reference}`);
  revalidatePath("/admin/livraisons", "layout");
  revalidatePath("/admin/reversements", "layout");
  revalidatePath("/vehicules", "layout");
  revalidatePath("/compte", "layout");
  revalidatePath("/vendeur", "layout");
  return { status: "done", message: t.admin.review.done };
}

/** Puts the vehicle of a cancelled paid order back on sale, once checked (lot 19). */
export async function releaseVehicleAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  const note = formData.get("message");
  try {
    await releaseVehicleAfterCheck(await getPrincipal(), reference, { note: typeof note === "string" ? note : "" });
  } catch (error) {
    const failure = toFormError(error, locale);
    if (failure.status === "error" && failure.fieldErrors.note) failure.fieldErrors.message = failure.fieldErrors.note;
    return failure;
  }
  revalidatePath(`/admin/commandes/${reference}`);
  revalidatePath("/vehicules", "layout");
  revalidatePath("/vendeur/annonces", "layout");
  return { status: "done", message: t.admin.review.done };
}

function refreshPayment(orderReference: string) {
  revalidatePath("/admin/paiements");
  revalidatePath("/admin/commandes");
  revalidatePath(`/admin/commandes/${orderReference}`);
  revalidatePath("/vehicules", "layout");
}

/** Confirms a payment found on the operator's statement (lot 15); bound to the payment and its order. */
export async function confirmPaymentAction(paymentReference: string, orderReference: string): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await confirmPayment(await getPrincipal(), paymentReference);
  } catch (error) {
    return toFormError(error, locale);
  }
  refreshPayment(orderReference);
  return { status: "done", message: t.admin.review.done };
}

/** Rejects a payment that cannot be found, with the reason told to the customer. */
export async function rejectPaymentAction(paymentReference: string, orderReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  const reason = formData.get("message");
  try {
    await rejectPayment(await getPrincipal(), paymentReference, { reason: typeof reason === "string" ? reason : "" });
  } catch (error) {
    const failure = toFormError(error, locale);
    if (failure.status === "error" && failure.fieldErrors.reason) failure.fieldErrors.message = failure.fieldErrors.reason;
    return failure;
  }
  refreshPayment(orderReference);
  return { status: "done", message: t.admin.review.done };
}

/** A new version of a document of the order, from its stored content alone (lot 20). */
export async function reissueDocumentAction(orderReference: string, documentReference: string): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await reissueDocument(await getPrincipal(), documentReference);
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/admin/commandes/${orderReference}`);
  revalidatePath("/compte", "layout");
  revalidatePath("/vendeur", "layout");
  return { status: "done", message: t.documents.reissued };
}
