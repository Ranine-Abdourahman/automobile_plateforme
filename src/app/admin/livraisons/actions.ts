"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { fromDisplayDateTimeInput } from "@/core/time/display-time";
import type { DeliveryIncidentType } from "@/generated/prisma/client";
import { type DeliveryStep, confirmDelivery, openDelivery, planDelivery, recordDeliveryStep, reportDeliveryIncident } from "@/modules/sales";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

const upload = async (formData: FormData, name: string) => {
  const file = formData.get(name);
  return file instanceof File && file.size > 0 ? { originalName: file.name, data: Buffer.from(await file.arrayBuffer()) } : null;
};

const when = (formData: FormData, name: string) => fromDisplayDateTimeInput(text(formData, name));

function refresh(orderReference: string) {
  revalidatePath("/admin/livraisons");
  revalidatePath(`/admin/livraisons/${orderReference}`);
  revalidatePath(`/admin/commandes/${orderReference}`);
  revalidatePath("/compte", "layout");
  revalidatePath("/vendeur/ventes", "layout");
  revalidatePath("/vendeur/reversements", "layout");
  revalidatePath("/admin/reversements");
}

/** Runs a delivery action bound to its order; the module checks the administrator again. */
async function run(orderReference: string, action: () => Promise<void>): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await action();
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(orderReference);
  return { status: "done", message: t.admin.deliveriesAdmin.done };
}

/** Opens the delivery of a paid order (lot 18), then shows it. */
export async function openDeliveryAction(orderReference: string): Promise<FormState> {
  const failure = await run(orderReference, async () => openDelivery(await getPrincipal(), orderReference));
  if (failure.status === "error") return failure;
  redirect(`/admin/livraisons/${orderReference}`);
}

export async function planDeliveryAction(orderReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(orderReference, async () =>
    planDelivery(await getPrincipal(), orderReference, {
      pickupAddress: text(formData, "pickupAddress"),
      pickupContactName: text(formData, "pickupContactName"),
      pickupContactPhone: text(formData, "pickupContactPhone"),
      pickupScheduledAt: when(formData, "pickupScheduledAt"),
      pickupConditions: text(formData, "pickupConditions"),
      destinationAddress: text(formData, "destinationAddress"),
      estimatedDeliveryAt: when(formData, "estimatedDeliveryAt"),
    }),
  );
}

export async function recordStepAction(orderReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(orderReference, async () =>
    recordDeliveryStep(await getPrincipal(), orderReference, {
      status: text(formData, "status") as DeliveryStep,
      occurredAt: when(formData, "occurredAt"),
      note: text(formData, "note"),
      scheduledDeliveryAt: when(formData, "scheduledDeliveryAt"),
      estimatedDeliveryAt: when(formData, "estimatedDeliveryAt"),
      attachment: await upload(formData, "attachment"),
    }),
  );
}

export async function reportIncidentAction(orderReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(orderReference, async () =>
    reportDeliveryIncident(await getPrincipal(), orderReference, {
      incidentType: text(formData, "incidentType") as DeliveryIncidentType,
      occurredAt: when(formData, "occurredAt"),
      note: text(formData, "note"),
      estimatedDeliveryAt: when(formData, "estimatedDeliveryAt"),
      attachment: await upload(formData, "attachment"),
    }),
  );
}

export async function confirmDeliveryAction(orderReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  return run(orderReference, async () =>
    confirmDelivery(await getPrincipal(), orderReference, {
      deliveredAt: when(formData, "deliveredAt"),
      recipientName: text(formData, "recipientName"),
      reserves: text(formData, "reserves"),
      proof: await upload(formData, "proof"),
      justification: text(formData, "justification"),
    }),
  );
}
