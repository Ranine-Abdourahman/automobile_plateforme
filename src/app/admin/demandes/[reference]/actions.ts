"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { closeRequest, replyToRequest, sendQuoteVersion } from "@/modules/customers";

/**
 * Actions of the request page of the administration (lot 13). The module
 * checks the administrator and the second factor again. Bound to the request.
 */
const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

function refresh(reference: string) {
  revalidatePath("/admin/demandes");
  revalidatePath(`/admin/demandes/${reference}`);
}

export async function replyAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await replyToRequest(await getPrincipal(), reference, { message: text(formData, "message") });
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(reference);
  return { status: "done", message: t.admin.review.done };
}

export async function closeAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await closeRequest(await getPrincipal(), reference, { message: text(formData, "message") });
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(reference);
  return { status: "done", message: t.admin.review.done };
}

export async function sendQuoteAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await sendQuoteVersion(await getPrincipal(), reference, {
      price: text(formData, "price"),
      currencyCode: text(formData, "currencyCode"),
      discount: text(formData, "discount"),
      fees: [0, 1, 2, 3].map((index) => ({ label: text(formData, `feeLabel${index}`), amount: text(formData, `feeAmount${index}`) })),
      validUntil: text(formData, "validUntil"),
      paymentTerms: text(formData, "paymentTerms"),
      deliveryTerms: text(formData, "deliveryTerms"),
      message: text(formData, "message"),
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(reference);
  return { status: "done", message: t.admin.review.done };
}
