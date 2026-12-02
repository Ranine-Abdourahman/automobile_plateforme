import { type Dictionary, type Locale, pickLabel } from "@/app/_i18n/locale";
import { getListingFormReferential } from "@/modules/catalog";
import type { FormCategory, ListingWords } from "./listing-form";

/** The referential of the form, with every label in the language of the page. */
export async function loadListingForm(locale: Locale, t: Dictionary) {
  const { categories, currencies } = await getListingFormReferential();
  const formCategories: FormCategory[] = categories.map((category) => ({
    id: category.id,
    label: pickLabel(category.labels, locale, category.code),
    identifierType: category.identifierType,
    fields: category.fields.map((field) => ({
      code: field.code,
      label: pickLabel(field.labels, locale, field.code),
      dataType: field.dataType,
      unit: field.unit,
      required: field.required,
      options: field.options.map((option) => ({ code: option.code, label: pickLabel(option.labels, locale, option.code) })),
    })),
  }));
  const words: ListingWords = {
    ...t.listing,
    optional: t.form.optional,
    choose: t.form.choose,
    errorPrefix: t.common.errorPrefix,
    pending: t.common.pending,
  };
  return {
    categories: formCategories,
    currencies: currencies.map((currency) => currency.code),
    countries: Object.entries(t.dossier.countries).map(([value, label]) => ({ value, label })),
    words,
  };
}
