"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { decideSellerFile } from "@/modules/admissions";

/** Final validation of a seller file. The module checks the administrator and the state again. */
export async function decideAction(companyId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  try {
    await decideSellerFile(await getPrincipal(), companyId, { decision: text("action"), text: text("text") });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/admin/vendeurs/${companyId}`);
  revalidatePath("/admin/vendeurs");
  return { status: "done", message: t.admin.review.done };
}
