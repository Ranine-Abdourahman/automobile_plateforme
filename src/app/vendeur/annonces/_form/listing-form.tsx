"use client";

import { startTransition, useActionState, useState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { Icon } from "@/app/_ui/icons";

export type FormCategory = {
  id: string;
  label: string;
  identifierType: "VIN" | "SERIAL_NUMBER";
  fields: { code: string; label: string; dataType: string; unit: string | null; required: boolean; options: { code: string; label: string }[] }[];
};

export type ListingWords = {
  category: string;
  categoryLocked: string;
  identityTitle: string;
  brand: string;
  modelName: string;
  modelYear: string;
  condition: string;
  conditions: { NEW: string; USED: string };
  vin: string;
  vinHint: string;
  serial: string;
  serialHint: string;
  sellerReference: string;
  priceTitle: string;
  price: string;
  currency: string;
  noCurrency: string;
  locationCity: string;
  locationCountry: string;
  detailsTitle: string;
  description: string;
  knownDefects: string;
  knownDefectsHint: string;
  fieldsTitle: string;
  noFields: string;
  yes: string;
  no: string;
  droppedNotice: string;
  save: string;
  optional: string;
  choose: string;
  errorPrefix: string;
  pending: string;
};

type Props = {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  categories: FormCategory[];
  currencies: string[];
  countries: { value: string; label: string }[];
  values: Record<string, string>;
  attributes: Record<string, string>;
  categoryLocked: boolean;
  words: ListingWords;
};

function FieldError({ id, errors, prefix }: { id: string; errors?: string[]; prefix: string }) {
  if (!errors?.length) return null;
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm font-semibold">
      <Icon name="alert" className="mt-0.5 size-4" />
      <span>
        {prefix} {errors.join(" ")}
      </span>
    </p>
  );
}

/**
 * The vehicle form (lot 10). The fields shown follow the category. When the
 * category changes, the fields typed for the previous one that do not exist
 * in the new one are named before saving: they will not be kept.
 */
export function ListingForm({ action, categories, currencies, countries, values, attributes, categoryLocked, words }: Props) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [categoryId, setCategoryId] = useState(values.categoryId ?? "");
  const [typed, setTyped] = useState<Record<string, string>>(attributes);
  const category = categories.find((candidate) => candidate.id === categoryId);
  const errors = state.status === "error" ? state.fieldErrors : {};

  const known = new Set(category?.fields.map((field) => field.code) ?? []);

  // Once saved, the values of fields that do not belong to the category are gone on the server: forget them here too.
  const [answered, setAnswered] = useState(state);
  if (state !== answered) {
    setAnswered(state);
    if (state.status === "done") setTyped((previous) => Object.fromEntries(Object.entries(previous).filter(([code]) => known.has(code))));
  }

  const allFields = new Map(categories.flatMap((c) => c.fields.map((f) => [f.code, f.label] as const)));
  const dropped = Object.entries(typed)
    .filter(([code, value]) => value.trim() !== "" && !known.has(code))
    .map(([code]) => allFields.get(code) ?? code);

  const describedBy = (name: string, hint?: boolean) =>
    [hint ? `listing-${name}-hint` : "", errors[name]?.length ? `listing-${name}-error` : ""].filter(Boolean).join(" ") || undefined;
  const input = (name: string, extra: Record<string, unknown> = {}) => ({
    id: `listing-${name}`,
    name,
    defaultValue: values[name] ?? "",
    "aria-invalid": Boolean(errors[name]?.length),
    "aria-describedby": describedBy(name, Boolean(extra.hint)),
    className: "field-input",
  });
  const label = (name: string, text: string, optional = false) => (
    <label htmlFor={`listing-${name}`} className="field-label">
      {text}
      {optional && <span className="font-normal text-ink-soft"> ({words.optional})</span>}
    </label>
  );

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="flex flex-col gap-8"
    >
      {state.status === "error" && (
        <p role="alert" className="flex items-start gap-2.5 rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
          <Icon name="alert" className="mt-0.5 size-4" />
          <span>
            {words.errorPrefix} {state.message}
          </span>
        </p>
      )}
      {state.status === "done" && (
        <p role="status" className="flex items-start gap-2.5 rounded-xl border border-brand-blue bg-brand-blue-tint p-3 text-sm font-semibold">
          <Icon name="check" className="mt-0.5 size-4" />
          <span>{state.message}</span>
        </p>
      )}

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.identityTitle}</legend>
        <div className="flex flex-col gap-1.5">
          {label("categoryId", words.category)}
          <select
            id="listing-categoryId"
            name="categoryId"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            disabled={categoryLocked}
            aria-invalid={Boolean(errors.categoryId?.length)}
            aria-describedby={describedBy("categoryId")}
            className="field-input"
          >
            <option value="">{words.choose}</option>
            {categories.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          {categoryLocked && <input type="hidden" name="categoryId" value={categoryId} />}
          {categoryLocked && <p className="text-sm text-ink-soft">{words.categoryLocked}</p>}
          <FieldError id="listing-categoryId-error" errors={errors.categoryId} prefix={words.errorPrefix} />
          {dropped.length > 0 && (
            <p role="status" className="flex items-start gap-2 rounded-xl border border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
              <Icon name="alert" className="mt-0.5 size-4" />
              {words.droppedNotice.replace("{fields}", dropped.join(", "))}
            </p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            {label("brand", words.brand)}
            <input {...input("brand")} />
            <FieldError id="listing-brand-error" errors={errors.brand} prefix={words.errorPrefix} />
          </div>
          <div className="flex flex-col gap-1.5">
            {label("modelName", words.modelName)}
            <input {...input("modelName")} />
            <FieldError id="listing-modelName-error" errors={errors.modelName} prefix={words.errorPrefix} />
          </div>
          <div className="flex flex-col gap-1.5">
            {label("modelYear", words.modelYear)}
            <input {...input("modelYear")} inputMode="numeric" maxLength={4} />
            <FieldError id="listing-modelYear-error" errors={errors.modelYear} prefix={words.errorPrefix} />
          </div>
          <div className="flex flex-col gap-1.5">
            {label("condition", words.condition)}
            <select {...input("condition")}>
              <option value="">{words.choose}</option>
              <option value="USED">{words.conditions.USED}</option>
              <option value="NEW">{words.conditions.NEW}</option>
            </select>
            <FieldError id="listing-condition-error" errors={errors.condition} prefix={words.errorPrefix} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          {label("identifier", category?.identifierType === "SERIAL_NUMBER" ? words.serial : words.vin)}
          <input {...input("identifier", { hint: true })} autoComplete="off" className="field-input font-mono uppercase" />
          <p id="listing-identifier-hint" className="text-sm text-ink-soft">
            {category?.identifierType === "SERIAL_NUMBER" ? words.serialHint : words.vinHint}
          </p>
          <FieldError id="listing-identifier-error" errors={errors.identifier} prefix={words.errorPrefix} />
        </div>
        <div className="flex flex-col gap-1.5 sm:max-w-sm">
          {label("sellerReference", words.sellerReference, true)}
          <input {...input("sellerReference")} />
          <FieldError id="listing-sellerReference-error" errors={errors.sellerReference} prefix={words.errorPrefix} />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.priceTitle}</legend>
        {currencies.length === 0 ? (
          <p className="text-sm font-semibold">{words.noCurrency}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <div className="flex flex-col gap-1.5">
              {label("price", words.price)}
              <input {...input("price")} inputMode="decimal" />
              <FieldError id="listing-price-error" errors={errors.price} prefix={words.errorPrefix} />
            </div>
            <div className="flex flex-col gap-1.5">
              {label("currencyCode", words.currency)}
              <select {...input("currencyCode")}>
                <option value="">{words.choose}</option>
                {currencies.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
              <FieldError id="listing-currencyCode-error" errors={errors.currencyCode} prefix={words.errorPrefix} />
            </div>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            {label("locationCity", words.locationCity)}
            <input {...input("locationCity")} />
            <FieldError id="listing-locationCity-error" errors={errors.locationCity} prefix={words.errorPrefix} />
          </div>
          <div className="flex flex-col gap-1.5">
            {label("locationCountryCode", words.locationCountry)}
            <select {...input("locationCountryCode")}>
              <option value="">{words.choose}</option>
              {countries.map((country) => (
                <option key={country.value} value={country.value}>
                  {country.label}
                </option>
              ))}
            </select>
            <FieldError id="listing-locationCountryCode-error" errors={errors.locationCountryCode} prefix={words.errorPrefix} />
          </div>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.fieldsTitle}</legend>
        {!category || category.fields.length === 0 ? (
          <p className="text-sm text-ink-soft">{words.noFields}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {category.fields.map((field) => {
              const name = `attr:${field.code}`;
              const id = `listing-attr-${field.code}`;
              const common = {
                id,
                name,
                value: typed[field.code] ?? "",
                onChange: (event: { target: { value: string } }) => {
                  const value = event.target.value;
                  setTyped((previous) => ({ ...previous, [field.code]: value }));
                },
                "aria-invalid": Boolean(errors[name]?.length),
                "aria-describedby": errors[name]?.length ? `${id}-error` : undefined,
                className: "field-input",
              };
              return (
                <div key={field.code} className="flex flex-col gap-1.5">
                  <label htmlFor={id} className="field-label">
                    {field.label}
                    {field.unit && ` (${field.unit})`}
                    {!field.required && <span className="font-normal text-ink-soft"> ({words.optional})</span>}
                  </label>
                  {field.dataType === "OPTION" ? (
                    <select {...common}>
                      <option value="">{words.choose}</option>
                      {field.options.map((option) => (
                        <option key={option.code} value={option.code}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : field.dataType === "BOOLEAN" ? (
                    <select {...common}>
                      <option value="">{words.choose}</option>
                      <option value="true">{words.yes}</option>
                      <option value="false">{words.no}</option>
                    </select>
                  ) : (
                    <input {...common} inputMode={field.dataType === "INTEGER" || field.dataType === "DECIMAL" ? "decimal" : undefined} />
                  )}
                  <FieldError id={`${id}-error`} errors={errors[name]} prefix={words.errorPrefix} />
                </div>
              );
            })}
          </div>
        )}
        {/* Values typed for another category are sent too: the server names what it does not keep. */}
        {Object.entries(typed)
          .filter(([code]) => !known.has(code))
          .map(([code, value]) => (
            <input key={code} type="hidden" name={`attr:${code}`} value={value} />
          ))}
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.detailsTitle}</legend>
        <div className="flex flex-col gap-1.5">
          {label("description", words.description)}
          <textarea {...input("description")} rows={5} />
          <FieldError id="listing-description-error" errors={errors.description} prefix={words.errorPrefix} />
        </div>
        <div className="flex flex-col gap-1.5">
          {label("knownDefects", words.knownDefects, true)}
          <textarea {...input("knownDefects", { hint: true })} rows={3} />
          <p id="listing-knownDefects-hint" className="text-sm text-ink-soft">
            {words.knownDefectsHint}
          </p>
          <FieldError id="listing-knownDefects-error" errors={errors.knownDefects} prefix={words.errorPrefix} />
        </div>
      </fieldset>

      <button type="submit" disabled={pending} className="btn btn-primary self-start">
        {pending ? words.pending : words.save}
      </button>
    </form>
  );
}
