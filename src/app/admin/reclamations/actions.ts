"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { textOf, uploadOf } from "@/app/_commerce/form-data";
import { getI18n } from "@/app/_i18n/locale";
import type { ClaimChannel } from "@/generated/prisma/client";
import { addClaimMessage, askClaimReply, closeClaim, requestRefund, resolveClaim, startClaimReview } from "@/modules/aftersales";

function refresh(claimReference: string) {
  revalidatePath("/admin/reclamations");
  revalidatePath(`/admin/reclamations/${claimReference}`);
  revalidatePath("/admin/remboursements", "layout");
  revalidatePath("/admin/reversements", "layout");
  revalidatePath("/admin/commandes", "layout");
  revalidatePath("/compte", "layout");
  revalidatePath("/vendeur", "layout");
}

/** Runs a claim action bound to its claim (lot 19); the module checks the administrator again. */
async function run(claimReference: string, action: () => Promise<unknown>): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await action();
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(claimReference);
  return { status: "done", message: t.admin.claimsAdmin.done };
}

export async function teamClaimMessageAction(claimReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(claimReference, async () =>
    addClaimMessage(await getPrincipal(), claimReference, {
      channel: textOf(formData, "channel") as ClaimChannel,
      body: textOf(formData, "body"),
      attachment: await uploadOf(formData, "attachment"),
    }),
  );
}

export async function startClaimReviewAction(claimReference: string): Promise<FormState> {
  return run(claimReference, async () => startClaimReview(await getPrincipal(), claimReference));
}

export async function askClaimReplyAction(claimReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(claimReference, async () => askClaimReply(await getPrincipal(), claimReference, { party: textOf(formData, "party"), body: textOf(formData, "body") }));
}

export async function resolveClaimAction(claimReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(claimReference, async () => resolveClaim(await getPrincipal(), claimReference, { resolution: textOf(formData, "resolution") }));
}

export async function closeClaimAction(claimReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(claimReference, async () => closeClaim(await getPrincipal(), claimReference, { reason: textOf(formData, "reason") }));
}

/**
 * Requests a refund on the order of a claim, or on an order without claim.
 * The key is drawn when the page is shown: the same form sent twice gives back
 * the first request. Then shows the refund.
 */
export async function requestRefundAction(orderReference: string, claimReference: string | null, idempotencyKey: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale } = await getI18n();
  let reference: string;
  try {
    ({ reference } = await requestRefund(await getPrincipal(), orderReference, {
      amount: textOf(formData, "amount"),
      reason: textOf(formData, "reason"),
      claimReference: claimReference ?? undefined,
      idempotencyKey,
    }));
  } catch (error) {
    return toFormError(error, locale);
  }
  if (claimReference) refresh(claimReference);
  revalidatePath("/admin/remboursements");
  revalidatePath(`/admin/commandes/${orderReference}`);
  revalidatePath("/admin/reversements", "layout");
  revalidatePath("/vendeur/reversements", "layout");
  revalidatePath("/compte", "layout");
  redirect(`/admin/remboursements/${reference}`);
}
