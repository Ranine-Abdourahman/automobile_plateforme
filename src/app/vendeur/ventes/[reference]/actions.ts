"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { confirmUnitReady } from "@/modules/sales";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/** The seller confirms the vehicle is available and says where to collect it (lot 18); the module checks the seller again. */
export async function confirmReadyAction(orderReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await confirmUnitReady(await getPrincipal(), orderReference, {
      pickupAddress: text(formData, "pickupAddress"),
      pickupContactName: text(formData, "pickupContactName"),
      pickupContactPhone: text(formData, "pickupContactPhone"),
      pickupConditions: text(formData, "pickupConditions"),
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/vendeur/ventes/${orderReference}`);
  revalidatePath("/vendeur/ventes");
  revalidatePath("/admin/livraisons");
  revalidatePath(`/admin/livraisons/${orderReference}`);
  return { status: "done", message: t.deliveries.readyDoneMessage };
}
