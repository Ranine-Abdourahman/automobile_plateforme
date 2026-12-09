"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { retryFailedEvent } from "@/modules/notifications";

/** Starts a failed event again; the module checks the administrator again and audits the decision. */
export async function retryEventAction(eventId: string): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await retryFailedEvent(await getPrincipal(), eventId);
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/admin/envois");
  return { status: "done", message: t.sending.retried };
}
