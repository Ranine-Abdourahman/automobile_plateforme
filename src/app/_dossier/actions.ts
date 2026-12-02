"use server";

import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getOnboardingPrincipal, getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import {
  createDossierAccess,
  removeDossierDocument,
  saveDossier,
  submitDossier,
  uploadDossierDocument,
} from "@/modules/admissions";
import type { Principal } from "@/modules/identity";

/**
 * Actions of the seller file (lot 09). The file is never named by the browser:
 * it follows from the restricted registration session, or else from the
 * seller account. The module checks again who may reach and change it.
 */
async function dossierPrincipal(): Promise<Principal> {
  const onboarding = await getOnboardingPrincipal();
  return onboarding.kind === "seller_onboarding" ? onboarding : getPrincipal();
}

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

const refresh = () => {
  revalidatePath("/inscription-vendeur/dossier");
  revalidatePath("/vendeur/dossier");
};

export async function createAccessAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await createDossierAccess(await dossierPrincipal(), {
      fullName: text(formData, "fullName"),
      password: text(formData, "password"),
      confirmation: text(formData, "confirmation"),
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh();
  return { status: "done", message: t.dossier.saved };
}

export async function saveDossierAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await saveDossier(await dossierPrincipal(), {
      legalName: text(formData, "legalName"),
      tradeName: text(formData, "tradeName"),
      countryCode: text(formData, "countryCode"),
      city: text(formData, "city"),
      address: text(formData, "address"),
      representativeName: text(formData, "representativeName"),
      representativeTitle: text(formData, "representativeTitle"),
      phone: text(formData, "phone"),
      activityDescription: text(formData, "activityDescription"),
      categoryIds: formData.getAll("categoryIds").filter((value): value is string => typeof value === "string"),
      accountHolderName: text(formData, "accountHolderName"),
      institutionName: text(formData, "institutionName"),
      accountIdentifier: text(formData, "accountIdentifier"),
      additionalDetails: text(formData, "additionalDetails"),
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh();
  return { status: "done", message: t.dossier.saved };
}

export async function uploadDocumentAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    const file = formData.get("file");
    const data = file instanceof File ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0);
    await uploadDossierDocument(await dossierPrincipal(), {
      kind: text(formData, "kind"),
      originalName: file instanceof File ? file.name : "",
      data,
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh();
  return { status: "done", message: t.dossier.uploaded };
}

export async function removeDocumentAction(documentId: string): Promise<void> {
  await removeDossierDocument(await dossierPrincipal(), documentId);
  refresh();
}

/** Called by `useActionState`, whose previous state is not needed here. */
export async function submitDossierAction(): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await submitDossier(await dossierPrincipal());
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh();
  return { status: "done", message: t.dossier.submitted };
}
