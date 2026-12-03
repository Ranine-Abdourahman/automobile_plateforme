"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { cancelOrder, confirmPayment, rejectPayment } from "@/modules/sales";

/** Cancellation of a waiting order by the team (lot 14), bound to the order; the module checks the administrator again. */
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
  revalidatePath("/vehicules", "layout");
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
