"use client";

import { startTransition, useActionState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { Outcome } from "@/app/_ui/action-button";
import { Icon } from "@/app/_ui/icons";

export type ProfileWords = {
  identityTitle: string;
  billingTitle: string;
  deliveryTitle: string;
  fullName: string;
  email: string;
  emailNote: string;
  phone: string;
  phoneHint: string;
  billingName: string;
  address: string;
  city: string;
  country: string;
  choose: string;
  optional: string;
  save: string;
  pending: string;
  errorPrefix: string;
};

/** The profile of the customer. What is typed stays in place when the server refuses a value. */
export function ProfileForm({
  action,
  values,
  email,
  countries,
  words,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  values: Record<string, string>;
  email: string;
  countries: { value: string; label: string }[];
  words: ProfileWords;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const errors = state.status === "error" ? state.fieldErrors : {};

  const field = (name: string, label: string, options: { type?: "text" | "tel"; autoComplete?: string; hint?: string; select?: boolean; optional?: boolean } = {}) => {
    const id = `profil-${name}`;
    const fieldErrors = errors[name];
    const describedBy = [options.hint ? `${id}-hint` : "", fieldErrors?.length ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
    const common = { id, name, defaultValue: values[name] ?? "", "aria-invalid": Boolean(fieldErrors?.length), "aria-describedby": describedBy, className: "field-input" };
    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="field-label">
          {label}
          {options.optional && <span className="font-normal text-ink-soft"> ({words.optional})</span>}
        </label>
        {options.select ? (
          <select {...common}>
            <option value="">{words.choose}</option>
            {countries.map((country) => (
              <option key={country.value} value={country.value}>
                {country.label}
              </option>
            ))}
          </select>
        ) : (
          <input {...common} type={options.type ?? "text"} autoComplete={options.autoComplete} />
        )}
        {options.hint && (
          <p id={`${id}-hint`} className="text-sm text-ink-soft">
            {options.hint}
          </p>
        )}
        {fieldErrors?.length ? (
          <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm font-semibold">
            <Icon name="alert" className="mt-0.5 size-4" />
            <span>
              {words.errorPrefix} {fieldErrors.join(" ")}
            </span>
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-8"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.identityTitle}</legend>
        {field("fullName", words.fullName, { autoComplete: "name" })}
        <div className="flex flex-col gap-1.5">
          <span className="field-label">{words.email}</span>
          <span className="text-sm">{email}</span>
          <span className="text-sm text-ink-soft">{words.emailNote}</span>
        </div>
        {field("phone", words.phone, { type: "tel", autoComplete: "tel", hint: words.phoneHint, optional: true })}
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.billingTitle}</legend>
        {field("billingName", words.billingName, { autoComplete: "organization", optional: true })}
        {field("billingAddress", words.address, { autoComplete: "billing street-address", optional: true })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("billingCity", words.city, { autoComplete: "billing address-level2", optional: true })}
          {field("billingCountryCode", words.country, { select: true, optional: true })}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.deliveryTitle}</legend>
        {field("deliveryAddress", words.address, { autoComplete: "shipping street-address", optional: true })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("deliveryCity", words.city, { autoComplete: "shipping address-level2", optional: true })}
          {field("deliveryCountryCode", words.country, { select: true, optional: true })}
        </div>
      </fieldset>
      <button type="submit" disabled={pending} className="btn btn-primary self-start">
        {pending ? words.pending : words.save}
      </button>
    </form>
  );
}
