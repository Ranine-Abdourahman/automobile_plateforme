"use client";

import { startTransition, useActionState, useState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { ConfirmDialog } from "@/app/_ui/confirm-dialog";
import { Icon } from "@/app/_ui/icons";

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

export type MediaWords = { kind: string; kinds: Record<string, string>; file: string; add: string; pending: string; errorPrefix: string };

/** Adds a photo or an inspection report. The server reads the real type of the file and its size again. */
export function MediaUploadForm({ action, words }: { action: (state: FormState, formData: FormData) => Promise<FormState>; words: MediaWords }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const errors = state.status === "error" ? state.fieldErrors : {};
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        startTransition(() => formAction(data));
        // Only the file is cleared: the chosen kind stays for the next one.
        const file = form.elements.namedItem("file");
        if (file instanceof HTMLInputElement) file.value = "";
      }}
      noValidate
      className="flex flex-col gap-4 rounded-xl border border-line p-4"
    >
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_1fr]">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="media-kind" className="field-label">
            {words.kind}
          </label>
          <select
            id="media-kind"
            name="kind"
            defaultValue="PHOTO"
            className="field-input"
            aria-invalid={Boolean(errors.kind?.length)}
            aria-describedby={errors.kind?.length ? "media-kind-error" : undefined}
          >
            {Object.entries(words.kinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {errors.kind?.length ? (
            <p id="media-kind-error" className="text-sm font-semibold">
              {words.errorPrefix} {errors.kind.join(" ")}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="media-file" className="field-label">
            {words.file}
          </label>
          <input
            id="media-file"
            name="file"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            aria-invalid={Boolean(errors.file?.length)}
            aria-describedby={errors.file?.length ? "media-file-error" : undefined}
            className="min-h-11 text-sm file:mr-3 file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:py-2 file:font-semibold"
          />
          {errors.file?.length ? (
            <p id="media-file-error" className="flex items-start gap-1.5 text-sm font-semibold">
              <Icon name="alert" className="mt-0.5 size-4" />
              <span>
                {words.errorPrefix} {errors.file.join(" ")}
              </span>
            </p>
          ) : null}
        </div>
      </div>
      <button type="submit" disabled={pending} className="btn btn-secondary self-start">
        {pending ? words.pending : words.add}
      </button>
    </form>
  );
}

/** A small action on one media: no confirmation for "first", one for "remove". */
export function MediaActions({
  makeCover,
  remove,
  words,
}: {
  makeCover?: () => Promise<void>;
  remove: () => Promise<void>;
  words: { makeCover: string; remove: string; title: string; body: string; cancel: string };
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const run = (action: () => Promise<void>) => {
    setPending(true);
    startTransition(async () => {
      await action();
      setPending(false);
    });
  };
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {makeCover && (
        <button type="button" className="text-link min-h-11 text-sm" disabled={pending} onClick={() => run(makeCover)}>
          {words.makeCover}
        </button>
      )}
      <button type="button" className="text-link min-h-11 text-sm" disabled={pending} onClick={() => setOpen(true)}>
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
          run(remove);
        }}
      />
    </div>
  );
}

/**
 * One button that runs a bound action, after a confirmation when `confirm` is
 * given (UI-06). Its outcome is written above it.
 */
export function WorkflowButton({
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
  words: { pending: string; cancel: string; errorPrefix: string };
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
