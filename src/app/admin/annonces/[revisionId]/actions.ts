"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { decideListingRevision } from "@/modules/catalog";

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/**
 * A moderation decision, from the shared review form (fields `action` and
 * `text`). The module checks the administrator and the second factor again.
 */
export async function decideAction(revisionId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await decideListingRevision(await getPrincipal(), revisionId, { decision: text(formData, "action"), reason: text(formData, "text") });
  } catch (error) {
    const failure = toFormError(error, locale);
    // The review form names its text field `text`; the module names it `reason`.
    if (failure.status === "error" && failure.fieldErrors.reason) failure.fieldErrors.text = failure.fieldErrors.reason;
    return failure;
  }
  revalidatePath("/admin/annonces");
  revalidatePath(`/admin/annonces/${revisionId}`);
  // The catalogue and every vehicle page: an approval changes what the public sees.
  revalidatePath("/vehicules", "layout");
  return { status: "done", message: t.admin.review.done };
}
