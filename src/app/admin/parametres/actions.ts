"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { updateOnboardingSettings } from "@/modules/admissions";
import { setPlatformIdentity } from "@/modules/operations";
import { savePaymentMethod, updateOrderHoldHours } from "@/modules/sales";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};
/** A whole number as typed; anything else becomes NaN and is refused by the module with its bounds. */
const whole = (formData: FormData, name: string) => (/^\s*\d+\s*$/.test(text(formData, name)) ? Number(text(formData, name)) : Number.NaN);

/** Every action here is checked again by its module: an administrator, valid values and a reason. */
export async function identityAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await setPlatformIdentity(
      await getPrincipal(),
      {
        brandName: text(formData, "brandName"),
        contactEmail: text(formData, "contactEmail"),
        contactPhone: text(formData, "contactPhone"),
        contactAddress: text(formData, "contactAddress"),
      },
      text(formData, "reason"),
    );
  } catch (error) {
    return toFormError(error, locale);
  }
  // The name and the contact details appear on every page.
  revalidatePath("/", "layout");
  return { status: "done", message: t.operations.settings.identitySaved };
}

export async function onboardingAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await updateOnboardingSettings(
      await getPrincipal(),
      {
        invitationHours: whole(formData, "invitationHours"),
        codeMinutes: whole(formData, "codeMinutes"),
        codeMaxAttempts: whole(formData, "codeMaxAttempts"),
        codeResendSeconds: whole(formData, "codeResendSeconds"),
      },
      text(formData, "reason"),
    );
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/admin/parametres");
  return { status: "done", message: t.operations.settings.onboardingSaved };
}

export async function orderHoldAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await updateOrderHoldHours(await getPrincipal(), whole(formData, "hours"), text(formData, "reason"));
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/admin/parametres");
  return { status: "done", message: t.operations.settings.holdSaved };
}

/** Adds a method (code typed) or changes one (code bound to the form, never taken from it). */
export async function paymentMethodAction(code: string | null, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await savePaymentMethod(
      await getPrincipal(),
      {
        code: code ?? text(formData, "code"),
        labels: { fr: text(formData, "labelFr"), en: text(formData, "labelEn"), zh: text(formData, "labelZh") },
        instructions: { fr: text(formData, "instructionsFr"), en: text(formData, "instructionsEn"), zh: text(formData, "instructionsZh") },
        isActive: text(formData, "isActive") !== "no",
      },
      text(formData, "reason"),
    );
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/admin/parametres");
  return { status: "done", message: t.operations.settings.paymentSaved };
}
