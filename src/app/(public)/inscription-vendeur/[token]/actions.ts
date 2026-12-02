"use server";

import { redirect } from "next/navigation";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { clientIp, setOnboardingCookie } from "@/app/_auth/session";
import { fill, getI18n } from "@/app/_i18n/locale";
import { requestInvitationCode, verifyInvitationCode } from "@/modules/admissions";

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

const DOSSIER_PATH = "/inscription-vendeur/dossier";

/** Step 1: the address of the application, then a code sent to it. Bound to the token of the link. */
export async function requestCodeAction(token: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    const { codeMinutes } = await requestInvitationCode({ token, email: text(formData, "email"), ip: await clientIp() });
    return { status: "done", message: fill(t.onboarding.codeSent, { minutes: codeMinutes }) };
  } catch (error) {
    return toFormError(error, locale);
  }
}

/** Step 2: the code. A right code opens the restricted session and leads to the registration form. */
export async function verifyCodeAction(token: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale } = await getI18n();
  try {
    const session = await verifyInvitationCode({ token, code: text(formData, "code"), ip: await clientIp() });
    await setOnboardingCookie(session);
  } catch (error) {
    return toFormError(error, locale);
  }
  redirect(DOSSIER_PATH);
}
