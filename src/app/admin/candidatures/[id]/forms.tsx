"use client";

import { startTransition, useActionState, useId, useState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { ConfirmDialog } from "@/app/_ui/confirm-dialog";
import { Icon } from "@/app/_ui/icons";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;
type Common = { errorPrefix: string; pending: string; cancel: string };

/** The outcome of the last submission, written out (never carried by colour alone). */
function Outcome({ state, errorPrefix }: { state: FormState; errorPrefix: string }) {
  if (state.status === "error") {
    return (
      <p role="alert" className="flex items-start gap-2 rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
        <Icon name="alert" className="mt-0.5 size-4" />
        <span>
          {errorPrefix} {state.message}
        </span>
      </p>
    );
  }
  if (state.status === "done") {
    return (
      <p role="status" className="flex items-start gap-2 text-sm font-semibold">
        <Icon name="check" className="mt-0.5 size-4" />
        {state.message}
      </p>
    );
  }
  return null;
}

function FieldError({ id, errors, errorPrefix }: { id: string; errors: string[] | undefined; errorPrefix: string }) {
  if (!errors?.length) return null;
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm font-semibold">
      <Icon name="alert" className="mt-0.5 size-4" />
      <span>
        {errorPrefix} {errors.join(" ")}
      </span>
    </p>
  );
}

/** Adds an internal note. What is typed stays in place when the server refuses it. */
export function NoteForm({
  action,
  channels,
  words,
}: {
  action: Action;
  channels: { value: string; label: string }[];
  words: Common & { channel: string; body: string; submit: string; choose: string };
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [channel, setChannel] = useState("");
  const [body, setBody] = useState("");
  const [answered, setAnswered] = useState(state);
  const id = useId();
  // A note that was saved leaves an empty form for the next one.
  if (state !== answered) {
    setAnswered(state);
    if (state.status === "done") {
      setBody("");
      setChannel("");
    }
  }
  const errors = state.status === "error" ? state.fieldErrors : {};

  return (
    <form action={formAction} className="flex flex-col gap-3" noValidate>
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-channel`} className="field-label">
          {words.channel}
        </label>
        <select
          id={`${id}-channel`}
          name="channel"
          value={channel}
          onChange={(event) => setChannel(event.target.value)}
          required
          aria-invalid={Boolean(errors.channel?.length)}
          aria-describedby={errors.channel?.length ? `${id}-channel-error` : undefined}
          className="field-input sm:max-w-xs"
        >
          <option value="">{words.choose}</option>
          {channels.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <FieldError id={`${id}-channel-error`} errors={errors.channel} errorPrefix={words.errorPrefix} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-body`} className="field-label">
          {words.body}
        </label>
        <textarea
          id={`${id}-body`}
          name="body"
          rows={3}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          required
          maxLength={4000}
          aria-invalid={Boolean(errors.body?.length)}
          aria-describedby={errors.body?.length ? `${id}-body-error` : undefined}
          className="field-input"
        />
        <FieldError id={`${id}-body-error`} errors={errors.body} errorPrefix={words.errorPrefix} />
      </div>
      <button type="submit" disabled={pending} className="btn btn-primary self-start">
        {pending ? words.pending : words.submit}
      </button>
    </form>
  );
}

/**
 * One review action. A text, when asked, is sent to the applicant. A sensitive
 * action asks for a confirmation first.
 */
export function ReviewActionForm({
  action,
  reviewAction,
  expected,
  title,
  note,
  textLabel,
  submitLabel,
  tone = "primary",
  confirm,
  words,
}: {
  action: Action;
  reviewAction: string;
  expected: string;
  title: string;
  note?: string;
  textLabel?: string;
  submitLabel: string;
  tone?: "primary" | "secondary";
  confirm?: { title: string; body: string; confirmLabel: string };
  words: Common;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [text, setText] = useState("");
  const [confirming, setConfirming] = useState(false);
  const id = useId();
  const errors = state.status === "error" ? state.fieldErrors.text : undefined;

  const send = () => {
    setConfirming(false);
    const data = new FormData();
    data.set("action", reviewAction);
    data.set("expected", expected);
    data.set("text", text);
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
      className="flex flex-col gap-3 rounded-xl border border-line p-4"
    >
      <h3 className="font-bold">{title}</h3>
      {note && <p className="text-sm text-ink-soft">{note}</p>}
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      {textLabel && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-text`} className="field-label">
            {textLabel}
          </label>
          <textarea
            id={`${id}-text`}
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
            required
            maxLength={2000}
            aria-invalid={Boolean(errors?.length)}
            aria-describedby={errors?.length ? `${id}-text-error` : undefined}
            className="field-input"
          />
          <FieldError id={`${id}-text-error`} errors={errors} errorPrefix={words.errorPrefix} />
        </div>
      )}
      <button type="submit" disabled={pending} className={`btn ${tone === "primary" ? "btn-primary" : "btn-secondary"} self-start`}>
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
