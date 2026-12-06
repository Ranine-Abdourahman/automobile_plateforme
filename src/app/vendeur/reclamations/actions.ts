"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { textOf, uploadOf } from "@/app/_commerce/form-data";
import { getI18n } from "@/app/_i18n/locale";
import { addClaimMessage } from "@/modules/aftersales";

/** A message of the seller to the team on a claim about one of their sales (lot 19); the module checks the seller again. */
export async function sellerClaimMessageAction(claimReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await addClaimMessage(await getPrincipal(), claimReference, { body: textOf(formData, "body"), attachment: await uploadOf(formData, "attachment") });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/vendeur/reclamations");
  revalidatePath(`/vendeur/reclamations/${claimReference}`);
  revalidatePath("/admin/reclamations", "layout");
  return { status: "done", message: t.claims.sent };
}
