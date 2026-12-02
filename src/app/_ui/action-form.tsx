"use client";

import { useActionState, useState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { Icon } from "./icons";

export type FormField = {
  name: string;
  label: string;
  type: "text" | "email" | "password" | "tel";
  autoComplete: string;
  hint?: string;
  inputMode?: "numeric" | "tel";
};

/** The two texts the form itself shows, in the language of the page. */
export type FormWords = { errorPrefix: string; pending: string };

type Props = {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  fields: FormField[];
  submitLabel: string;
  words: FormWords;
  /** "accent" for the one call to action of a public page. */
  tone?: "primary" | "accent";
  /** When given, a successful submission replaces the form by a confirmation with this title. */
  doneTitle?: string;
};

/**
 * A form bound to a server action. Each error is shown next to its field and
 * announced to assistive technologies; a status is written out, never carried
 * by colour alone.
 */
export function ActionForm({ action, fields, submitLabel, words, tone = "primary", doneTitle }: Props) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : {};
  // React empties a form once its action has run: what was typed is put back, except passwords.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const remember = (form: HTMLFormElement) => {
    const data = new FormData(form);
    setTyped(Object.fromEntries(fields.filter((field) => field.type !== "password").map((field) => [field.name, String(data.get(field.name) ?? "")])));
  };

  if (state.status === "done" && doneTitle) {
    return (
      <div role="status" className="flex flex-col items-start gap-4 py-4">
        <span className="flex size-14 items-center justify-center rounded-full bg-brand-blue-tint">
          <Icon name="check" className="size-7" />
        </span>
        <h2 className="text-2xl font-bold">{doneTitle}</h2>
        <p className="text-base leading-relaxed">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={formAction} onSubmit={(event) => remember(event.currentTarget)} className="flex w-full flex-col gap-4" noValidate>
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

      {fields.map((field) => {
        const errors = fieldErrors[field.name] ?? [];
        const hintId = `${field.name}-hint`;
        const errorId = `${field.name}-error`;
        const describedBy = [field.hint ? hintId : "", errors.length > 0 ? errorId : ""].filter(Boolean).join(" ");
        return (
          <div key={field.name} className="flex flex-col gap-1.5">
            <label htmlFor={field.name} className="field-label">
              {field.label}
            </label>
            <input
              id={field.name}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              inputMode={field.inputMode}
              defaultValue={typed[field.name]}
              required
              aria-invalid={errors.length > 0}
              aria-describedby={describedBy || undefined}
              className="field-input"
            />
            {field.hint && (
              <p id={hintId} className="text-sm text-ink-soft">
                {field.hint}
              </p>
            )}
            {errors.length > 0 && (
              <p id={errorId} role="alert" className="flex items-start gap-1.5 text-sm font-semibold">
                <Icon name="alert" className="mt-0.5 size-4" />
                <span>
                  {words.errorPrefix} {errors.join(" ")}
                </span>
              </p>
            )}
          </div>
        );
      })}

      <button type="submit" disabled={pending} className={`btn ${tone === "accent" ? "btn-accent" : "btn-primary"} w-full sm:w-auto sm:self-start`}>
        {pending ? words.pending : submitLabel}
      </button>
    </form>
  );
}
