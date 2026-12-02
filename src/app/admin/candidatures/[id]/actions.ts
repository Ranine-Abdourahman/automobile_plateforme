"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { ValidationError } from "@/core/errors/app-error";
import { acceptApplication, addApplicationNote, resendInvitation, reviewApplication, revokeInvitation } from "@/modules/admissions";

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/**
 * Actions of the application page. The module checks the administrator and
 * the second factor again: an action is a public entry point of its own.
 * Bound to the application: `addNoteAction.bind(null, id)`.
 */
export async function addNoteAction(applicationId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await addApplicationNote(await getPrincipal(), applicationId, { channel: text(formData, "channel"), body: text(formData, "body") });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/admin/candidatures/${applicationId}`);
  return { status: "done", message: t.admin.review.done };
}

/** Lot 07: first acceptance, new link, revocation. Each confirmed on the page first. */
export async function invitationAction(applicationId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    const principal = await getPrincipal();
    const action = text(formData, "action");
    if (action === "accept") await acceptApplication(principal, applicationId, { expected: text(formData, "expected") });
    else if (action === "resend") await resendInvitation(principal, applicationId);
    else if (action === "revoke") await revokeInvitation(principal, applicationId);
    else throw new ValidationError("Action inconnue.");
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/admin/candidatures/${applicationId}`);
  revalidatePath("/admin/candidatures");
  return { status: "done", message: t.admin.review.done };
}

export async function reviewAction(applicationId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await reviewApplication(await getPrincipal(), applicationId, {
      action: text(formData, "action"),
      expected: text(formData, "expected"),
      text: text(formData, "text"),
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/admin/candidatures/${applicationId}`);
  revalidatePath("/admin/candidatures");
  return { status: "done", message: t.admin.review.done };
}
