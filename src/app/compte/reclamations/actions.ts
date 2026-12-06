"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { textOf, uploadOf } from "@/app/_commerce/form-data";
import { getI18n } from "@/app/_i18n/locale";
import { addClaimMessage, openClaim } from "@/modules/aftersales";

function refresh(claimReference: string | null, orderReference: string | null) {
  revalidatePath("/compte/reclamations");
  if (claimReference) revalidatePath(`/compte/reclamations/${claimReference}`);
  if (orderReference) revalidatePath(`/compte/commandes/${orderReference}`);
  revalidatePath("/admin/reclamations", "layout");
  revalidatePath("/admin/reversements", "layout");
  revalidatePath("/vendeur/reclamations", "layout");
  revalidatePath("/vendeur/reversements", "layout");
}

/** The customer opens a claim on a paid order (lot 19), then reads it; the module checks the customer again. */
export async function openClaimAction(orderReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale } = await getI18n();
  let reference: string;
  try {
    ({ reference } = await openClaim(await getPrincipal(), orderReference, {
      reason: textOf(formData, "reason"),
      description: textOf(formData, "description"),
      attachment: await uploadOf(formData, "attachment"),
    }));
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(reference, orderReference);
  redirect(`/compte/reclamations/${reference}`);
}

/** A message of the customer to the team on their claim. */
export async function customerClaimMessageAction(claimReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await addClaimMessage(await getPrincipal(), claimReference, { body: textOf(formData, "body"), attachment: await uploadOf(formData, "attachment") });
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(claimReference, null);
  return { status: "done", message: t.claims.sent };
}
