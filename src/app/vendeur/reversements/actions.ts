"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { requestPayoutDetailsChange } from "@/modules/admissions";

/** An active seller asks to change their payout details (lot 23); the team checks them before any use. */
export async function requestPayoutDetailsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  try {
    await requestPayoutDetailsChange(await getPrincipal(), {
      accountHolderName: text("accountHolderName"),
      institutionName: text("institutionName"),
      accountIdentifier: text("accountIdentifier"),
      additionalDetails: text("additionalDetails"),
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/vendeur/reversements");
  return { status: "done", message: t.operations.payoutDetails.submitted };
}
