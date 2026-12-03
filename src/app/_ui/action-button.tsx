"use client";

import { startTransition, useActionState, useId, useState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { ConfirmDialog } from "./confirm-dialog";
import { Icon } from "./icons";

/** The outcome of the last submission, written out (never carried by colour alone). */
export function Outcome({ state, errorPrefix }: { state: FormState; errorPrefix: string }) {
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

export type ActionWords = { pending: string; cancel: string; errorPrefix: string };

/**
 * One button that runs a bound action, after a confirmation when `confirm` is
 * given (UI-06). Its outcome is written above it.
 */
export function ActionButton({
  action,
  label,
  tone = "secondary",
  confirm,
  words,
}: {
  action: () => Promise<FormState>;
  label: string;
  tone?: "primary" | "secondary" | "accent";
  confirm?: { title: string; body: string; confirmLabel: string };
  words: ActionWords;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [open, setOpen] = useState(false);
  const run = () => startTransition(() => formAction());
  return (
    <div className="flex flex-col gap-3">
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      {state.status !== "done" && (
        <button type="button" disabled={pending} className={`btn btn-${tone} self-start`} onClick={() => (confirm ? setOpen(true) : run())}>
          {pending ? words.pending : label}
        </button>
      )}
      {confirm && (
        <ConfirmDialog
          open={open}
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.confirmLabel}
          cancelLabel={words.cancel}
          onCancel={() => setOpen(false)}
          onConfirm={() => {
            setOpen(false);
            run();
          }}
        />
      )}
    </div>
  );
}

/**
 * A text sent to a bound action: a message, an answer, a reason. What is typed
 * stays when the server refuses it, and is emptied once it is sent.
 */
export function TextActionForm({
  action,
  name = "message",
  label,
  submitLabel,
  tone = "primary",
  confirm,
  rows = 4,
  words,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  name?: string;
  label: string;
  submitLabel: string;
  tone?: "primary" | "secondary" | "accent";
  confirm?: { title: string; body: string; confirmLabel: string };
  rows?: number;
  words: ActionWords;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [text, setText] = useState("");
  const [answered, setAnswered] = useState(state);
  const [confirming, setConfirming] = useState(false);
  const id = useId();
  // A text that was sent leaves an empty field for the next one.
  if (state !== answered) {
    setAnswered(state);
    if (state.status === "done") setText("");
  }
  const errors = state.status === "error" ? state.fieldErrors[name] : undefined;
  const send = () => {
    setConfirming(false);
    const data = new FormData();
    data.set(name, text);
    startTransition(() => formAction(data));
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (confirm) setConfirming(true);
        else send();
      }}
      className="flex flex-col gap-3"
    >
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-text`} className="field-label">
          {label}
        </label>
        <textarea
          id={`${id}-text`}
          name={name}
          rows={rows}
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={4000}
          aria-invalid={Boolean(errors?.length)}
          aria-describedby={errors?.length ? `${id}-error` : undefined}
          className="field-input"
        />
        {errors?.length ? (
          <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm font-semibold">
            <Icon name="alert" className="mt-0.5 size-4" />
            <span>
              {words.errorPrefix} {errors.join(" ")}
            </span>
          </p>
        ) : null}
      </div>
      <button type="submit" disabled={pending} className={`btn btn-${tone} self-start`}>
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
