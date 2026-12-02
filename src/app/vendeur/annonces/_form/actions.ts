"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { getPrincipal } from "@/app/_auth/session";
import { fill, getI18n, pickLabel } from "@/app/_i18n/locale";
import { type ListingInput, type SavedListing, createListingDraft, getListingFormReferential, updateListingDraft } from "@/modules/catalog";

/** Reads the form: the common base, and the fields of the category named `attr:<code>`. */
function readListing(formData: FormData): ListingInput {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const attributes: Record<string, string> = {};
  for (const [name, value] of formData.entries()) {
    if (name.startsWith("attr:") && typeof value === "string") attributes[name.slice(5)] = value;
  }
  return {
    categoryId: text("categoryId"),
    sellerReference: text("sellerReference"),
    brand: text("brand"),
    modelName: text("modelName"),
    modelYear: text("modelYear"),
    condition: text("condition"),
    price: text("price"),
    currencyCode: text("currencyCode"),
    locationCity: text("locationCity"),
    locationCountryCode: text("locationCountryCode"),
    description: text("description"),
    knownDefects: text("knownDefects"),
    identifier: text("identifier"),
    attributes,
  };
}

async function savedMessage(saved: SavedListing): Promise<string> {
  const { locale, t } = await getI18n();
  const parts = [t.listing.saved];
  if (saved.dropped.length) {
    // The fields are named as the seller saw them, not by their internal code.
    const { categories } = await getListingFormReferential();
    const labels = new Map(categories.flatMap((category) => category.fields.map((field) => [field.code, pickLabel(field.labels, locale, field.code)] as const)));
    parts.push(fill(t.listing.droppedDone, { fields: saved.dropped.map((code) => labels.get(code) ?? code).join(", ") }));
  }
  if (saved.duplicateElsewhere) parts.push(t.listing.duplicate);
  return parts.join(" ");
}

/** A new draft; the seller is then taken to its page. The seller comes from the session only. */
export async function createListingAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale } = await getI18n();
  let saved: SavedListing;
  try {
    saved = await createListingDraft(await getPrincipal(), readListing(formData));
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/vendeur/annonces");
  redirect(`/vendeur/annonces/${saved.reference}?enregistre=1${saved.duplicateElsewhere ? "&doublon=1" : ""}`);
}

/** Saves the draft of one of the seller's vehicles. Bound to its reference; the module checks the owner. */
export async function updateListingAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale } = await getI18n();
  try {
    const saved = await updateListingDraft(await getPrincipal(), reference, readListing(formData));
    revalidatePath("/vendeur/annonces");
    revalidatePath(`/vendeur/annonces/${reference}`);
    return { status: "done", message: await savedMessage(saved) };
  } catch (error) {
    return toFormError(error, locale);
  }
}
