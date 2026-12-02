"use client";

import { startTransition, useActionState, useState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { ConfirmDialog } from "@/app/_ui/confirm-dialog";
import { Icon } from "@/app/_ui/icons";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

/**
 * Sends the form without React's reset of the fields: when the server refuses
 * a value, everything typed stays in place next to its error.
 */
function keepFields(formAction: (formData: FormData) => void) {
  return (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };
}

type Common ={ errorPrefix: string; pending: string; cancel: string; optional: string; choose: string };

function Outcome({ state, errorPrefix }: { state: FormState; errorPrefix: string }) {
  if (state.status === "error") {
    return (
      <p role="alert" className="flex items-start gap-2.5 rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
        <Icon name="alert" className="mt-0.5 size-4" />
        <span>
          {errorPrefix} {state.message}
        </span>
      </p>
    );
  }
  if (state.status === "done") {
    return (
      <p role="status" className="flex items-start gap-2.5 rounded-xl border border-brand-blue bg-brand-blue-tint p-3 text-sm font-semibold">
        <Icon name="check" className="mt-0.5 size-4" />
        <span>{state.message}</span>
      </p>
    );
  }
  return null;
}

type FieldProps = {
  name: string;
  label: string;
  value?: string;
  errors?: string[];
  hint?: string;
  optional?: boolean;
  optionalLabel: string;
  errorPrefix: string;
  type?: "text" | "tel" | "password" | "textarea" | "select";
  options?: { value: string; label: string }[];
  chooseLabel?: string;
  autoComplete?: string;
  readOnly?: boolean;
};

/** One field with its label, hint and error, written next to it (UI-06). */
function Field({ name, label, value, errors, hint, optional, optionalLabel, errorPrefix, type = "text", options, chooseLabel, autoComplete, readOnly }: FieldProps) {
  const id = `dossier-${name}`;
  const describedBy = [hint ? `${id}-hint` : "", errors?.length ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
  const common = {
    id,
    name,
    defaultValue: value ?? "",
    "aria-invalid": Boolean(errors?.length),
    "aria-describedby": describedBy,
    className: "field-input",
    readOnly,
    autoComplete,
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="field-label">
        {label}
        {optional && <span className="font-normal text-ink-soft"> ({optionalLabel})</span>}
      </label>
      {type === "textarea" ? (
        <textarea {...common} rows={4} />
      ) : type === "select" ? (
        <select {...common}>
          <option value="">{chooseLabel}</option>
          {options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input {...common} type={type} />
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-ink-soft">
          {hint}
        </p>
      )}
      {errors?.length ? (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm font-semibold">
          <Icon name="alert" className="mt-0.5 size-4" />
          <span>
            {errorPrefix} {errors.join(" ")}
          </span>
        </p>
      ) : null}
    </div>
  );
}

export type AccessWords = Common & { title: string; intro: string; fullName: string; password: string; passwordHint: string; confirmation: string; submit: string };

/** Step 1: the seller account, to sign in and resume the file later. */
export function AccessForm({ action, words }: { action: Action; words: AccessWords }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const errors = state.status === "error" ? state.fieldErrors : {};
  const field = { optionalLabel: words.optional, errorPrefix: words.errorPrefix };
  return (
    <form onSubmit={keepFields(formAction)} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-ink-soft">{words.intro}</p>
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      <Field name="fullName" label={words.fullName} errors={errors.fullName} autoComplete="name" {...field} />
      <Field name="password" label={words.password} type="password" hint={words.passwordHint} errors={errors.password} autoComplete="new-password" {...field} />
      <Field name="confirmation" label={words.confirmation} type="password" errors={errors.confirmation} autoComplete="new-password" {...field} />
      <button type="submit" disabled={pending} className="btn btn-primary self-start">
        {pending ? words.pending : words.submit}
      </button>
    </form>
  );
}

export type DossierValues = Record<string, string> & { categoryIds?: never };
export type DossierWords = Common & {
  sections: { company: string; contact: string; activity: string; payout: string };
  payoutIntro: string;
  payoutValidated?: string;
  labels: Record<string, string>;
  phoneHint: string;
  categories: string;
  save: string;
};

/**
 * The file itself, saved as a draft on the server: what is typed stays, and
 * the person can come back on any device. Completeness is checked at submission.
 */
export function DossierForm({
  action,
  values,
  categoryIds,
  categories,
  countries,
  verifiedEmail,
  readOnly,
  words,
}: {
  action: Action;
  values: Record<string, string>;
  categoryIds: string[];
  categories: { id: string; label: string }[];
  countries: { value: string; label: string }[];
  verifiedEmail: string;
  readOnly: boolean;
  words: DossierWords;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const errors = state.status === "error" ? state.fieldErrors : {};
  const l = words.labels;
  const field = { optionalLabel: words.optional, errorPrefix: words.errorPrefix, readOnly };

  return (
    <form onSubmit={keepFields(formAction)} noValidate className="flex flex-col gap-8">
      {/* Once the file is submitted, the message of the last draft save no longer applies. */}
      {!readOnly && <Outcome state={state} errorPrefix={words.errorPrefix} />}
      <fieldset disabled={readOnly} className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.sections.company}</legend>
        <Field name="legalName" label={l.legalName!} value={values.legalName} errors={errors.legalName} autoComplete="organization" {...field} />
        <Field name="tradeName" label={l.tradeName!} value={values.tradeName} errors={errors.tradeName} optional {...field} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="countryCode" label={l.country!} type="select" options={countries} chooseLabel={words.choose} value={values.countryCode} errors={errors.countryCode} {...field} />
          <Field name="city" label={l.city!} value={values.city} errors={errors.city} autoComplete="address-level2" {...field} />
        </div>
        <Field name="address" label={l.address!} value={values.address} errors={errors.address} autoComplete="street-address" {...field} />
      </fieldset>

      <fieldset disabled={readOnly} className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.sections.contact}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="representativeName" label={l.representativeName!} value={values.representativeName} errors={errors.representativeName} autoComplete="name" {...field} />
          <Field name="representativeTitle" label={l.representativeTitle!} value={values.representativeTitle} errors={errors.representativeTitle} autoComplete="organization-title" {...field} />
        </div>
        <Field name="phone" label={l.phone!} type="tel" hint={words.phoneHint} value={values.phone} errors={errors.phone} autoComplete="tel" {...field} />
        <div className="flex flex-col gap-1.5">
          <span className="field-label">{l.verifiedEmail}</span>
          <span className="flex items-center gap-2 text-sm">
            <Icon name="check" className="size-4" />
            {verifiedEmail}
          </span>
        </div>
      </fieldset>

      <fieldset disabled={readOnly} className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.sections.activity}</legend>
        <Field name="activityDescription" label={l.activityDescription!} type="textarea" value={values.activityDescription} errors={errors.activityDescription} {...field} />
        <div className="flex flex-col gap-2" role="group" aria-labelledby="dossier-categories-label" aria-describedby={errors.categoryIds?.length ? "dossier-categories-error" : undefined}>
          <span id="dossier-categories-label" className="field-label">
            {words.categories}
          </span>
          <div className="grid gap-2 sm:grid-cols-2">
            {categories.map((category) => (
              <label key={category.id} className="flex min-h-11 items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm">
                <input type="checkbox" name="categoryIds" value={category.id} defaultChecked={categoryIds.includes(category.id)} className="size-4" />
                {category.label}
              </label>
            ))}
          </div>
          {errors.categoryIds?.length ? (
            <p id="dossier-categories-error" className="flex items-start gap-1.5 text-sm font-semibold">
              <Icon name="alert" className="mt-0.5 size-4" />
              {words.errorPrefix} {errors.categoryIds.join(" ")}
            </p>
          ) : null}
        </div>
      </fieldset>

      <fieldset disabled={readOnly} className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">{words.sections.payout}</legend>
        <p className="text-sm text-ink-soft">{words.payoutIntro}</p>
        {words.payoutValidated && (
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Icon name="shield" className="size-4" />
            {words.payoutValidated}
          </p>
        )}
        <Field name="accountHolderName" label={l.accountHolderName!} value={values.accountHolderName} errors={errors.accountHolderName} {...field} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="institutionName" label={l.institutionName!} value={values.institutionName} errors={errors.institutionName} {...field} />
          <Field name="accountIdentifier" label={l.accountIdentifier!} value={values.accountIdentifier} errors={errors.accountIdentifier} autoComplete="off" {...field} />
        </div>
        <Field name="additionalDetails" label={l.additionalDetails!} value={values.additionalDetails} errors={errors.additionalDetails} optional {...field} />
      </fieldset>

      {!readOnly && (
        <button type="submit" disabled={pending} className="btn btn-primary self-start">
          {pending ? words.pending : words.save}
        </button>
      )}
    </form>
  );
}

export type DocumentWords = Common & { kind: string; file: string; upload: string; kinds: Record<string, string> };

/** Adds a supporting document. The server checks its real type and its size again. */
export function DocumentUploadForm({ action, words }: { action: Action; words: DocumentWords }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const errors = state.status === "error" ? state.fieldErrors : {};
  const field = { optionalLabel: words.optional, errorPrefix: words.errorPrefix };
  return (
    <form onSubmit={keepFields(formAction)} noValidate className="flex flex-col gap-4 rounded-xl border border-line p-4">
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      <Field
        name="kind"
        label={words.kind}
        type="select"
        chooseLabel={words.choose}
        options={Object.entries(words.kinds).map(([value, label]) => ({ value, label }))}
        errors={errors.kind}
        {...field}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="dossier-file" className="field-label">
          {words.file}
        </label>
        <input
          id="dossier-file"
          name="file"
          type="file"
          accept="application/pdf,image/jpeg,image/png"
          aria-invalid={Boolean(errors.file?.length)}
          aria-describedby={errors.file?.length ? "dossier-file-error" : undefined}
          className="text-sm file:mr-3 file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:py-2 file:font-semibold"
        />
        {errors.file?.length ? (
          <p id="dossier-file-error" className="flex items-start gap-1.5 text-sm font-semibold">
            <Icon name="alert" className="mt-0.5 size-4" />
            {words.errorPrefix} {errors.file.join(" ")}
          </p>
        ) : null}
      </div>
      <button type="submit" disabled={pending} className="btn btn-secondary self-start">
        {pending ? words.pending : words.upload}
      </button>
    </form>
  );
}

/** Removes a document, after a confirmation. */
export function RemoveDocumentButton({
  action,
  words,
}: {
  action: () => Promise<void>;
  words: { remove: string; title: string; body: string; cancel: string };
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <>
      <button type="button" className="text-link text-sm" disabled={pending} onClick={() => setOpen(true)}>
        {words.remove}
      </button>
      <ConfirmDialog
        open={open}
        title={words.title}
        body={words.body}
        confirmLabel={words.remove}
        cancelLabel={words.cancel}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          setPending(true);
          startTransition(async () => {
            await action();
            setPending(false);
          });
        }}
      />
    </>
  );
}

/** Submits the complete file, after a confirmation (UI-06). */
export function SubmitDossierForm({
  action,
  disabled,
  words,
}: {
  action: (state: FormState) => Promise<FormState>;
  disabled: boolean;
  words: { submit: string; title: string; body: string; confirm: string; cancel: string; pending: string; errorPrefix: string };
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      {state.status !== "done" && (
        <button type="button" disabled={disabled || pending} className="btn btn-accent self-start" onClick={() => setOpen(true)}>
          {pending ? words.pending : words.submit}
        </button>
      )}
      <ConfirmDialog
        open={open}
        title={words.title}
        body={words.body}
        confirmLabel={words.confirm}
        cancelLabel={words.cancel}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          startTransition(() => formAction());
        }}
      />
    </div>
  );
}
