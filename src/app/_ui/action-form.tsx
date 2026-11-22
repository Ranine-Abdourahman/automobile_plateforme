"use client";

import { useActionState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";

export type FormField = {
  name: string;
  label: string;
  type: "text" | "email" | "password";
  autoComplete: string;
  hint?: string;
  inputMode?: "numeric";
};

type Props = {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  fields: FormField[];
  submitLabel: string;
};

/**
 * A form bound to a server action. Each error is shown next to its field and
 * announced to assistive technologies; a status is written out, never carried
 * by colour alone.
 */
export function ActionForm({ action, fields, submitLabel }: Props) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : {};

  return (
    <form action={formAction} className="flex w-full flex-col gap-4" noValidate>
      {state.status === "error" && (
        <p role="alert" className="rounded border border-brand-navy bg-surface p-3 text-sm font-medium">
          Erreur : {state.message}
        </p>
      )}
      {state.status === "done" && (
        <p role="status" className="rounded border border-brand-navy bg-surface p-3 text-sm font-medium">
          {state.message}
        </p>
      )}

      {fields.map((field) => {
        const errors = fieldErrors[field.name] ?? [];
        const hintId = `${field.name}-hint`;
        const errorId = `${field.name}-error`;
        const describedBy = [field.hint ? hintId : "", errors.length > 0 ? errorId : ""].filter(Boolean).join(" ");
        return (
          <div key={field.name} className="flex flex-col gap-1">
            <label htmlFor={field.name} className="text-sm font-medium">
              {field.label}
            </label>
            <input
              id={field.name}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              inputMode={field.inputMode}
              required
              aria-invalid={errors.length > 0}
              aria-describedby={describedBy || undefined}
              className="rounded border border-brand-navy bg-surface px-3 py-2 text-base"
            />
            {field.hint && (
              <p id={hintId} className="text-sm">
                {field.hint}
              </p>
            )}
            {errors.length > 0 && (
              <p id={errorId} role="alert" className="text-sm font-medium">
                Erreur : {errors.join(" ")}
              </p>
            )}
          </div>
        );
      })}

      <button
        type="submit"
        disabled={pending}
        className="rounded bg-brand-navy px-4 py-2 text-base font-semibold text-surface disabled:opacity-60"
      >
        {pending ? "Veuillez patienter…" : submitLabel}
      </button>
    </form>
  );
}
