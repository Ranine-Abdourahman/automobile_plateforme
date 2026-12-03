"use client";

import { startTransition, useActionState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { Outcome } from "@/app/_ui/action-button";
import { Icon } from "@/app/_ui/icons";

export type RequestWords = {
  kind: string;
  kinds: Record<"INFORMATION" | "QUOTE" | "VISIT", string>;
  message: string;
  slots: string;
  slotsHint: string;
  submit: string;
  pending: string;
  errorPrefix: string;
};

/**
 * A question, a quote request or a visit request about this vehicle (CLI-06).
 * A plain form: what is typed stays when the server refuses it. The
 * availability field is only read for a visit.
 */
export function RequestForm({ action, words }: { action: (state: FormState, formData: FormData) => Promise<FormState>; words: RequestWords }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const errors = state.status === "error" ? state.fieldErrors : {};
  const fieldError = (name: string) =>
    errors[name]?.length ? (
      <p id={`demande-${name}-error`} className="flex items-start gap-1.5 text-sm font-semibold">
        <Icon name="alert" className="mt-0.5 size-4" />
        <span>
          {words.errorPrefix} {errors[name]!.join(" ")}
        </span>
      </p>
    ) : null;

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      <fieldset className="flex flex-col gap-2">
        <legend className="field-label mb-1">{words.kind}</legend>
        {(Object.keys(words.kinds) as (keyof RequestWords["kinds"])[]).map((kind, index) => (
          <label key={kind} className="flex min-h-11 items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm">
            <input type="radio" name="kind" value={kind} defaultChecked={index === 0} className="size-4" />
            {words.kinds[kind]}
          </label>
        ))}
        {fieldError("kind")}
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="demande-message" className="field-label">
          {words.message}
        </label>
        <textarea
          id="demande-message"
          name="message"
          rows={4}
          maxLength={4000}
          aria-invalid={Boolean(errors.message?.length)}
          aria-describedby={errors.message?.length ? "demande-message-error" : undefined}
          className="field-input"
        />
        {fieldError("message")}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="demande-preferredSlots" className="field-label">
          {words.slots}
        </label>
        <textarea
          id="demande-preferredSlots"
          name="preferredSlots"
          rows={2}
          maxLength={1000}
          aria-invalid={Boolean(errors.preferredSlots?.length)}
          aria-describedby={["demande-slots-hint", errors.preferredSlots?.length ? "demande-preferredSlots-error" : ""].filter(Boolean).join(" ")}
          className="field-input"
        />
        <p id="demande-slots-hint" className="text-sm text-ink-soft">
          {words.slotsHint}
        </p>
        {fieldError("preferredSlots")}
      </div>
      <button type="submit" disabled={pending} className="btn btn-accent self-start">
        {pending ? words.pending : words.submit}
      </button>
    </form>
  );
}
