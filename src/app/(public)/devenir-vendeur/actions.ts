"use server";

import { type FormState, toFormError } from "@/app/_auth/form-state";
import { clientIp } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { normalizePhone, submitSellerApplication } from "@/modules/admissions";

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
};

/**
 * "Devenir vendeur": three required fields (VEN-01). The fields are checked
 * here so that each message is in the language of the page; the module checks
 * them again before it writes anything.
 */
export async function submitSellerApplicationAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  const words = t.becomeSeller;
  const input = { companyName: text(formData, "companyName"), email: text(formData, "email"), phone: text(formData, "phone") };

  const fieldErrors: Record<string, string[]> = {};
  if (!input.companyName) fieldErrors.companyName = [words.errors.companyNameRequired];
  else if (input.companyName.length > 200) fieldErrors.companyName = [words.errors.companyNameTooLong];
  if (!input.email) fieldErrors.email = [words.errors.emailRequired];
  else if (input.email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) fieldErrors.email = [words.errors.emailInvalid];
  if (!input.phone) fieldErrors.phone = [words.errors.phoneRequired];
  else if (!normalizePhone(input.phone)) fieldErrors.phone = [words.errors.phoneInvalid];

  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", message: Object.values(fieldErrors)[0]?.[0] ?? "", fieldErrors };
  }

  try {
    await submitSellerApplication({ ...input, ip: await clientIp(), locale });
  } catch (error) {
    return toFormError(error, locale);
  }
  // The exact sentence of the specification (VEN-04), in French; its translation in English.
  return { status: "done", message: words.doneBody };
}
