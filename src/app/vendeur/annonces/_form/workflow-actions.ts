"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { addListingMedia, makeCoverPhoto, openListingChange, removeListingMedia, setListingHidden, submitListing } from "@/modules/catalog";

/** Each action is bound to the reference of the listing; the module checks that the seller owns it. */
function refresh(reference: string) {
  revalidatePath("/vendeur/annonces");
  revalidatePath(`/vendeur/annonces/${reference}`);
}

export async function addMediaAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    const file = formData.get("file");
    const kind = formData.get("kind");
    await addListingMedia(await getPrincipal(), reference, {
      kind: typeof kind === "string" ? kind : "",
      originalName: file instanceof File ? file.name : "",
      data: file instanceof File ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0),
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(reference);
  return { status: "done", message: t.listing.mediaAdded };
}

export async function removeMediaAction(reference: string, mediaId: string): Promise<void> {
  await removeListingMedia(await getPrincipal(), reference, mediaId);
  refresh(reference);
}

export async function makeCoverAction(reference: string, mediaId: string): Promise<void> {
  await makeCoverPhoto(await getPrincipal(), reference, mediaId);
  refresh(reference);
}

/** Called by `useActionState`, whose previous state is not needed here. */
export async function submitListingAction(reference: string): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await submitListing(await getPrincipal(), reference);
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(reference);
  return { status: "done", message: t.listing.submitted };
}

export async function openChangeAction(reference: string): Promise<FormState> {
  const { locale } = await getI18n();
  try {
    await openListingChange(await getPrincipal(), reference);
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(reference);
  redirect(`/vendeur/annonces/${reference}`);
}

export async function setHiddenAction(reference: string, hidden: boolean): Promise<FormState> {
  const { locale } = await getI18n();
  try {
    await setListingHidden(await getPrincipal(), reference, hidden);
  } catch (error) {
    return toFormError(error, locale);
  }
  refresh(reference);
  revalidatePath("/vehicules");
  return { status: "idle" };
}
