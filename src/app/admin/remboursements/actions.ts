"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { textOf, uploadOf } from "@/app/_commerce/form-data";
import { getI18n } from "@/app/_i18n/locale";
import { approveRefund, executeRefund, recordRefundFailure, rejectRefund, reviewRefund } from "@/modules/aftersales";

/** Runs a refund action bound to its refund (lot 19); the module checks the administrator again. */
async function run(reference: string, action: () => Promise<unknown>): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await action();
  } catch (error) {
    const failure = toFormError(error, locale);
    // The text forms name their field `message`; the module names it `reason`.
    if (failure.status === "error" && failure.fieldErrors.reason) failure.fieldErrors.message = failure.fieldErrors.reason;
    return failure;
  }
  revalidatePath("/admin/remboursements");
  revalidatePath(`/admin/remboursements/${reference}`);
  revalidatePath("/admin/reclamations", "layout");
  revalidatePath("/admin/commandes", "layout");
  revalidatePath("/admin/reversements", "layout");
  revalidatePath("/admin/commissions", "layout");
  revalidatePath("/vendeur", "layout");
  revalidatePath("/compte", "layout");
  return { status: "done", message: t.admin.refundsAdmin.done };
}

export async function reviewRefundAction(reference: string): Promise<FormState> {
  return run(reference, async () => reviewRefund(await getPrincipal(), reference));
}

export async function approveRefundAction(reference: string): Promise<FormState> {
  return run(reference, async () => approveRefund(await getPrincipal(), reference));
}

export async function rejectRefundAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(reference, async () => rejectRefund(await getPrincipal(), reference, { reason: textOf(formData, "message") }));
}

export async function recordRefundFailureAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(reference, async () => recordRefundFailure(await getPrincipal(), reference, { reason: textOf(formData, "message") }));
}

export async function executeRefundAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(reference, async () =>
    executeRefund(await getPrincipal(), reference, {
      executionReference: textOf(formData, "executionReference"),
      amount: textOf(formData, "amount"),
      proof: await uploadOf(formData, "proof"),
    }),
  );
}
