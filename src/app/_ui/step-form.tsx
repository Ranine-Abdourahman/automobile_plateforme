"use client";

import { startTransition, useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { ConfirmDialog } from "./confirm-dialog";
import {
  type DraftValues,
  draftKey,
  firstStepWithError,
  missingRequired,
  readDraft,
  safeStorage,
  serializeDraft,
} from "./form-draft";
import { Icon } from "./icons";

export type StepFormField = {
  name: string;
  label: string;
  type: "text" | "email" | "tel" | "textarea" | "select" | "password";
  required?: boolean;
  hint?: string;
  autoComplete?: string;
  options?: { value: string; label: string }[];
  /** Sent with the form, never kept in the draft (passwords, payout details). Passwords always are. */
  sensitive?: boolean;
};

export type StepFormStep = { title: string; fields: StepFormField[] };

/** Texts of the form, in the language of the page (`t.form`, plus two common words). */
export type StepFormWords = {
  stepsLabel: string;
  stepOf: string;
  stepState: { done: string; current: string; upcoming: string };
  next: string;
  previous: string;
  optional: string;
  required: string;
  checkStep: string;
  draftNote: string;
  draftFound: string;
  restoreDraft: string;
  draftRestored: string;
  clearDraft: string;
  draftCleared: string;
  cancel: string;
  choose: string;
  errorPrefix: string;
  pending: string;
};

type Props = {
  /** Names the draft on this device; one per form. */
  formId: string;
  steps: StepFormStep[];
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
  words: StepFormWords;
  locale: string;
  /** When given, sending asks for a confirmation first (sensitive action). */
  confirm?: { title: string; body: string; confirmLabel: string };
  doneTitle: string;
};

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

const withoutField = (errors: Record<string, string[]>, name: string) =>
  Object.fromEntries(Object.entries(errors).filter(([field]) => field !== name));

/** A draft written in another tab shows up here too. */
function subscribeToStorage(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/**
 * A long form cut into steps (UI-06). Each step is checked before the next
 * one opens, and each error is shown next to its field. What is typed is kept
 * as a draft on this device, except sensitive fields, and offered back on the
 * next visit. Sending can ask for a confirmation. The server checks everything
 * again: a refusal brings the person back to the step of the first wrong field.
 */
export function StepForm({ formId, steps, action, submitLabel, words, locale, confirm, doneTitle }: Props) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [values, setValues] = useState<DraftValues>({});
  const [current, setCurrent] = useState(0);
  const [stepErrors, setStepErrors] = useState<Record<string, string[]>>({});
  /** Set once the person typed, took the draft back or cleared it: the offer of the draft then goes away. */
  const [draftDecided, setDraftDecided] = useState<"typed" | "restored" | "cleared" | null>(null);
  const [restoredAt, setRestoredAt] = useState<Date | null>(null);
  const [confirming, setConfirming] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const sensitive = steps.flatMap((step) => step.fields).filter((field) => field.sensitive || field.type === "password").map((field) => field.name);
  const key = draftKey(formId);

  // The stored draft is read from the browser only: the server renders the form without it, so both renders match.
  const storedDraft = useSyncExternalStore(subscribeToStorage, () => safeStorage()?.getItem(key) ?? null, () => null);
  const offeredDraft = draftDecided === null ? readDraft(storedDraft, sensitive, new Date()) : null;

  // Kept as the person types, a moment after the last key; never before they typed or took the draft back.
  useEffect(() => {
    if ((draftDecided !== "typed" && draftDecided !== "restored") || state.status === "done") return;
    const timer = setTimeout(() => {
      try {
        safeStorage()?.setItem(key, serializeDraft(values, sensitive, new Date()));
      } catch {
        // Storage full or refused: the form still works, without a draft.
      }
    }, 400);
    return () => clearTimeout(timer);
    // `sensitive` is derived from `steps`, which do not change while the form is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, draftDecided, state.status, key]);

  // Sent: the draft has done its job.
  useEffect(() => {
    if (state.status === "done") safeStorage()?.removeItem(key);
  }, [state.status, key]);

  // Refused by the server: back to the step of the first field in error. Adjusted while rendering, once per answer.
  const [answered, setAnswered] = useState(state);
  if (state !== answered) {
    setAnswered(state);
    if (state.status === "error") setCurrent(firstStepWithError(steps, state.fieldErrors));
  }

  // A new step is announced and takes the focus, for keyboard and screen reader users.
  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [current]);

  if (state.status === "done") {
    return (
      <div role="status" className="flex flex-col items-start gap-4 py-4">
        <span className="flex size-14 items-center justify-center rounded-full bg-brand-blue-tint">
          <Icon name="check" className="size-7" />
        </span>
        <h3 className="text-2xl font-bold">{doneTitle}</h3>
        <p className="text-base leading-relaxed">{state.message}</p>
      </div>
    );
  }

  const serverErrors = state.status === "error" ? state.fieldErrors : {};
  const errorsOf = (name: string) => stepErrors[name] ?? serverErrors[name] ?? [];
  const step = steps[current]!;
  const isLast = current === steps.length - 1;

  const goTo = (index: number) => {
    moved.current = true;
    setStepErrors({});
    setCurrent(index);
  };

  /** True when the current step can be left; otherwise its errors are shown and the first wrong field takes the focus. */
  const checkStep = (): boolean => {
    const missing = missingRequired(step.fields, values, words.required);
    setStepErrors(missing);
    const first = step.fields.find((field) => missing[field.name]);
    if (first) {
      setTimeout(() => document.getElementById(`${formId}-${first.name}`)?.focus(), 0);
      return false;
    }
    return true;
  };

  const send = () => {
    setConfirming(false);
    const data = new FormData();
    for (const field of steps.flatMap((s) => s.fields)) data.set(field.name, values[field.name] ?? "");
    startTransition(() => formAction(data));
  };

  const restoreDraft = () => {
    if (!offeredDraft) return;
    setValues(offeredDraft.values);
    setRestoredAt(offeredDraft.savedAt);
    setDraftDecided("restored");
  };

  const clearDraft = () => {
    safeStorage()?.removeItem(key);
    setDraftDecided("cleared");
  };

  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Djibouti" });

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label={words.stepsLabel}>
        <ol className="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(0,1fr))]">
          {steps.map((item, index) => {
            const status = index < current ? "done" : index === current ? "current" : "upcoming";
            return (
              <li
                key={item.title}
                aria-current={status === "current" ? "step" : undefined}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${
                  status === "current" ? "border-brand-navy bg-brand-blue-tint" : "border-line bg-surface"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                    status === "upcoming" ? "border border-ink-soft text-ink-soft" : "bg-brand-navy text-surface"
                  }`}
                >
                  {status === "done" ? <Icon name="check" className="size-4" /> : index + 1}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-semibold">{item.title}</span>
                  <span className="text-xs text-ink-soft">{words.stepState[status]}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </nav>

      {offeredDraft && (
        <div role="status" className="flex flex-col gap-3 rounded-xl border border-brand-blue bg-brand-blue-tint p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-start gap-2 font-semibold">
            <Icon name="file" className="mt-0.5 size-4" />
            {fill(words.draftFound, { date: dateFormat.format(offeredDraft.savedAt) })}
          </span>
          <span className="flex flex-wrap gap-2">
            <button type="button" onClick={restoreDraft} className="btn btn-primary">
              {words.restoreDraft}
            </button>
            <button type="button" onClick={clearDraft} className="btn btn-secondary">
              {words.clearDraft}
            </button>
          </span>
        </div>
      )}
      {(draftDecided === "restored" || draftDecided === "cleared") && (
        <p role="status" className="flex items-start gap-2 text-sm font-semibold">
          <Icon name="check" className="mt-0.5 size-4" />
          {draftDecided === "restored" && restoredAt
            ? fill(words.draftRestored, { date: dateFormat.format(restoredAt) })
            : words.draftCleared}
        </p>
      )}

      {state.status === "error" && (
        <p role="alert" className="flex items-start gap-2.5 rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
          <Icon name="alert" className="mt-0.5 size-4" />
          <span>
            {words.errorPrefix} {state.message}
          </span>
        </p>
      )}

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!checkStep()) return;
          if (!isLast) return goTo(current + 1);
          if (confirm) setConfirming(true);
          else send();
        }}
        className="flex flex-col gap-5"
      >
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-ink-soft">{fill(words.stepOf, { current: current + 1, total: steps.length })}</p>
          <h3 ref={heading} tabIndex={-1} className="text-xl font-bold outline-none">
            {step.title}
          </h3>
        </div>

        {Object.keys(stepErrors).length > 0 && (
          <p role="alert" className="flex items-start gap-2 text-sm font-semibold">
            <Icon name="alert" className="mt-0.5 size-4" />
            {words.errorPrefix} {words.checkStep}
          </p>
        )}

        {step.fields.map((field) => {
          const id = `${formId}-${field.name}`;
          const errors = errorsOf(field.name);
          const hintId = `${id}-hint`;
          const errorId = `${id}-error`;
          const describedBy = [field.hint ? hintId : "", errors.length > 0 ? errorId : ""].filter(Boolean).join(" ") || undefined;
          const common = {
            id,
            name: field.name,
            value: values[field.name] ?? "",
            required: field.required,
            "aria-invalid": errors.length > 0,
            "aria-describedby": describedBy,
            autoComplete: field.autoComplete,
            className: "field-input",
            onChange: (event: { target: { value: string } }) => {
              const value = event.target.value;
              setValues((previous) => ({ ...previous, [field.name]: value }));
              if (draftDecided === null) setDraftDecided("typed");
              if (stepErrors[field.name]) setStepErrors((previous) => withoutField(previous, field.name));
            },
          };
          return (
            <div key={field.name} className="flex flex-col gap-1.5">
              <label htmlFor={id} className="field-label">
                {field.label}
                {!field.required && <span className="font-normal text-ink-soft"> ({words.optional})</span>}
              </label>
              {field.type === "textarea" ? (
                <textarea {...common} rows={4} />
              ) : field.type === "select" ? (
                <select {...common}>
                  <option value="">{words.choose}</option>
                  {field.options?.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input {...common} type={field.type} />
              )}
              {field.hint && (
                <p id={hintId} className="text-sm text-ink-soft">
                  {field.hint}
                </p>
              )}
              {errors.length > 0 && (
                <p id={errorId} className="flex items-start gap-1.5 text-sm font-semibold">
                  <Icon name="alert" className="mt-0.5 size-4" />
                  <span>
                    {words.errorPrefix} {errors.join(" ")}
                  </span>
                </p>
              )}
            </div>
          );
        })}

        <div className="flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {current > 0 && (
              <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => goTo(current - 1)}>
                {words.previous}
              </button>
            )}
          </div>
          <button type="submit" disabled={pending} className={`btn ${isLast ? "btn-accent" : "btn-primary"} w-full sm:w-auto`}>
            {pending ? words.pending : isLast ? submitLabel : words.next}
          </button>
        </div>
        <p className="text-xs text-ink-soft">{words.draftNote}</p>
      </form>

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
    </div>
  );
}
