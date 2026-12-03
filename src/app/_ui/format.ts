import { type Locale, pickLabel } from "@/app/_i18n/locale";
import { formatMoney, money } from "@/core/money/money";
import type { ListingAttribute, ListingPrice } from "@/modules/catalog";
import { rateLabel } from "@/modules/finance";

/** "3 200 000 DJF": the amount always travels with its currency code (UI-09). */
export function formatPrice(price: ListingPrice, locale: Locale): string {
  return formatMoney(money(price.amountMinor, price.currencyCode), { code: price.currencyCode, minorUnitDigits: price.minorUnitDigits }, locale);
}

/** "Marque Modèle", or the fallback when the listing has neither. */
export function listingTitle(listing: { brand: string | null; modelName: string | null }, fallback: string): string {
  return [listing.brand, listing.modelName].filter(Boolean).join(" ") || fallback;
}

/** The value of a characteristic, with its unit: "84 500 km", "Diesel", "Oui". */
export function formatAttributeValue(attribute: ListingAttribute, locale: Locale, words: { yes: string; no: string }): string {
  const withUnit = (value: string) => (attribute.unit ? `${value} ${attribute.unit}` : value);

  if (attribute.optionLabels) return pickLabel(attribute.optionLabels, locale);
  if (attribute.integer !== null) return withUnit(new Intl.NumberFormat(locale).format(attribute.integer));
  if (attribute.decimal !== null) return withUnit(new Intl.NumberFormat(locale).format(attribute.decimal as `${number}`));
  if (attribute.boolean !== null) return attribute.boolean ? words.yes : words.no;
  return withUnit(attribute.text ?? "");
}

/** "Djibouti, DJ" → "Djibouti (Djibouti)" is avoided: the city, then the country name when it adds something. */
export function formatLocation(city: string | null, countryCode: string | null, locale: Locale): string {
  let country = "";
  if (countryCode) {
    try {
      country = new Intl.DisplayNames([locale], { type: "region" }).of(countryCode) ?? countryCode;
    } catch {
      country = countryCode;
    }
  }
  if (city && country && city.toLowerCase() !== country.toLowerCase()) return `${city}, ${country}`;
  return city || country;
}

/** A commission rate for people: "5", "2,5" in French, "2.5" in English. */
export function formatRate(rate: bigint, locale: Locale): string {
  const text = rateLabel(rate);
  return locale === "fr" ? text.replace(".", ",") : text;
}

/** A signed amount of a ledger line: "+950 000 DJF", "-47 500 DJF". */
export function formatSignedAmount(amountMinor: bigint, currencyCode: string, minorUnitDigits: number, locale: Locale): string {
  const absolute = formatPrice({ amountMinor: amountMinor < 0n ? -amountMinor : amountMinor, currencyCode, minorUnitDigits }, locale);
  return `${amountMinor < 0n ? "-" : "+"}${absolute}`;
}
