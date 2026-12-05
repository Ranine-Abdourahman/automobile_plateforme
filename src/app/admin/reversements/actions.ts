"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { approvePayout, failPayout, holdPayout, preparePayout, recordPayoutExecution, resumePayout, startPayout, withdrawPayout } from "@/modules/finance";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

function refresh(reference?: string) {
  revalidatePath("/admin/reversements");
  if (reference) revalidatePath(`/admin/reversements/${reference}`);
  revalidatePath("/vendeur/reversements", "layout");
}

/** Prepares a payout of a seller in one currency (lot 17), then opens it; the module checks the administrator again. */
export async function preparePayoutAction(sellerCompanyId: string, currencyCode: string): Promise<FormState> {
  const { locale } = await getI18n();
  let reference: string;
  try {
    ({ reference } = await preparePayout(await getPrincipal(), sellerCompanyId, currencyCode));
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(reference);
  redirect(`/admin/reversements/${reference}`);
}

/** A step without input, bound to the payout. */
async function step(reference: string, run: () => Promise<void>): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await run();
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(reference);
  return { status: "done", message: t.admin.payoutsAdmin.done };
}

/** A step with a reason, typed in a field named `message` (TextActionForm). */
async function stepWithReason(reference: string, formData: FormData, run: (reason: string) => Promise<void>): Promise<FormState> {
  const failure = await step(reference, () => run(text(formData, "message")));
  // The form names its text `message`; the module names it `reason`.
  if (failure.status === "error" && failure.fieldErrors.reason) failure.fieldErrors.message = failure.fieldErrors.reason;
  return failure;
}

export async function approvePayoutAction(reference: string): Promise<FormState> {
  return step(reference, async () => approvePayout(await getPrincipal(), reference));
}

export async function startPayoutAction(reference: string): Promise<FormState> {
  return step(reference, async () => startPayout(await getPrincipal(), reference));
}

export async function resumePayoutAction(reference: string): Promise<FormState> {
  return step(reference, async () => resumePayout(await getPrincipal(), reference));
}

export async function holdPayoutAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return stepWithReason(reference, formData, async (reason) => holdPayout(await getPrincipal(), reference, { reason }));
}

export async function withdrawPayoutAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return stepWithReason(reference, formData, async (reason) => withdrawPayout(await getPrincipal(), reference, { reason }));
}

export async function failPayoutAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return stepWithReason(reference, formData, async (reason) => failPayout(await getPrincipal(), reference, { reason }));
}

/** Records the transfer with its reference, the amount read on the proof, and the proof. */
export async function recordExecutionAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return step(reference, async () => {
    const file = formData.get("proof");
    const proof = file instanceof File && file.size > 0 ? { originalName: file.name, data: Buffer.from(await file.arrayBuffer()) } : null;
    await recordPayoutExecution(await getPrincipal(), reference, { executionReference: text(formData, "executionReference"), amount: text(formData, "amount"), proof });
  });
}
