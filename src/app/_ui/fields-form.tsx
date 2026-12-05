"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { Outcome } from "./action-button";
import { ConfirmDialog } from "./confirm-dialog";
import { Icon } from "./icons";

export type FormField = {
  name: string;
  label: string;
  hint?: string;
  kind?: "text" | "date" | "datetime" | "textarea" | "select" | "file";
  /** The value shown first, kept when the form is emptied after a success. */
  defaultValue?: string;
  /** For a file: the accepted types, such as "image/jpeg,image/png,application/pdf". */
  accept?: string;
  options?: { value: string; label: string }[];
  inputMode?: "decimal" | "text";
  maxLength?: number;
  width?: "short" | "full";
};

/**
 * A small form of a few fields sent to a bound action, with an optional
 * confirmation before it is sent. What is typed stays when the server refuses
 * a value, and is emptied once it is accepted.
 */
export function FieldsForm({
  action,
  fields,
  submitLabel,
  confirm,
  words,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  fields: FormField[];
  submitLabel: string;
  confirm?: { title: string; body: string; confirmLabel: string };
  words: { pending: string; cancel: string; errorPrefix: string };
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [confirming, setConfirming] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  // An accepted submission leaves empty fields for the next one.
  useEffect(() => {
    if (state.status === "done") form.current?.reset();
  }, [state]);
  const errors = state.status === "error" ? state.fieldErrors : {};
  const send = () => {
    setConfirming(false);
    if (!form.current) return;
    const data = new FormData(form.current);
    startTransition(() => formAction(data));
  };

  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirm) setConfirming(true);
        else send();
      }}
    >
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      {fields.map((field) => {
        const fieldId = `${id}-${field.name}`;
        const fieldErrors = errors[field.name];
        const described = [field.hint ? `${fieldId}-hint` : "", fieldErrors?.length ? `${fieldId}-error` : ""].filter(Boolean).join(" ") || undefined;
        const common = {
          id: fieldId,
          name: field.name,
          "aria-invalid": Boolean(fieldErrors?.length),
          "aria-describedby": described,
          className: `field-input ${field.width === "full" ? "" : "sm:max-w-xs"}`,
        };
        return (
          <div key={field.name} className="flex flex-col gap-1.5">
            <label htmlFor={fieldId} className="field-label">
              {field.label}
            </label>
            {field.kind === "textarea" ? (
              <textarea {...common} rows={3} maxLength={field.maxLength ?? 500} defaultValue={field.defaultValue} />
            ) : field.kind === "select" ? (
              <select {...common} defaultValue={field.defaultValue ?? field.options?.[0]?.value}>
                {field.options?.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : field.kind === "file" ? (
              <input {...common} type="file" accept={field.accept} className="field-input sm:max-w-md" />
            ) : (
              <input
                {...common}
                type={field.kind === "date" ? "date" : field.kind === "datetime" ? "datetime-local" : "text"}
                inputMode={field.inputMode}
                maxLength={field.maxLength ?? 80}
                defaultValue={field.defaultValue}
                autoComplete="off"
              />
            )}
            {field.hint && (
              <p id={`${fieldId}-hint`} className="text-sm text-ink-soft">
                {field.hint}
              </p>
            )}
            {fieldErrors?.length ? (
              <p id={`${fieldId}-error`} className="flex items-start gap-1.5 text-sm font-semibold">
                <Icon name="alert" className="mt-0.5 size-4" />
                <span>
                  {words.errorPrefix} {fieldErrors.join(" ")}
                </span>
              </p>
            ) : null}
          </div>
        );
      })}
      <button type="submit" disabled={pending} className="btn btn-primary self-start">
        {pending ? words.pending : submitLabel}
      </button>
      {confirm && (
        <ConfirmDialog
          open={confirming}
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.confirmLabel}
          cancelLabel={words.cancel}
          onConfirm={send}
          onCancel={() => setConfirming(false)}
        />
      )}
    </form>
  );
}
