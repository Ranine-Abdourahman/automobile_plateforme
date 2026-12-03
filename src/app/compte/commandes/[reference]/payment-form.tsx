"use client";

import { startTransition, useActionState, useState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { Outcome } from "@/app/_ui/action-button";
import { Icon } from "@/app/_ui/icons";

export type PaymentFormWords = {
  method: string;
  externalReference: string;
  externalReferenceHint: string;
  proof: string;
  proofHint: string;
  noInstructions: string;
  declare: string;
  pending: string;
  errorPrefix: string;
};

/**
 * The declaration of a payment made outside the site (lot 15). The amount is
 * the total of the order and is not typed. What is typed stays when the
 * server refuses a value.
 */
export function PaymentForm({
  action,
  methods,
  words,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  methods: { code: string; label: string; instructions: string | null }[];
  words: PaymentFormWords;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [chosen, setChosen] = useState(methods[0]?.code ?? "");
  const errors = state.status === "error" ? state.fieldErrors : {};
  const instructions = methods.find((method) => method.code === chosen)?.instructions;
  const error = (name: string) =>
    errors[name]?.length ? (
      <p id={`paiement-${name}-error`} className="flex items-start gap-1.5 text-sm font-semibold">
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
      <div className="flex flex-col gap-1.5">
        <label htmlFor="paiement-methodCode" className="field-label">
          {words.method}
        </label>
        <select id="paiement-methodCode" name="methodCode" value={chosen} onChange={(event) => setChosen(event.target.value)} className="field-input sm:max-w-xs">
          {methods.map((method) => (
            <option key={method.code} value={method.code}>
              {method.label}
            </option>
          ))}
        </select>
        <p className="whitespace-pre-line rounded-xl bg-surface-muted p-3 text-sm">{instructions || words.noInstructions}</p>
        {error("methodCode")}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="paiement-externalReference" className="field-label">
          {words.externalReference}
        </label>
        <input
          id="paiement-externalReference"
          name="externalReference"
          maxLength={80}
          autoComplete="off"
          aria-invalid={Boolean(errors.externalReference?.length)}
          aria-describedby={["paiement-reference-hint", errors.externalReference?.length ? "paiement-externalReference-error" : ""].filter(Boolean).join(" ")}
          className="field-input sm:max-w-sm"
        />
        <p id="paiement-reference-hint" className="text-sm text-ink-soft">
          {words.externalReferenceHint}
        </p>
        {error("externalReference")}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="paiement-proof" className="field-label">
          {words.proof}
        </label>
        <input
          id="paiement-proof"
          name="proof"
          type="file"
          accept="application/pdf,image/jpeg,image/png"
          aria-invalid={Boolean(errors.proof?.length)}
          aria-describedby={["paiement-proof-hint", errors.proof?.length ? "paiement-proof-error" : ""].filter(Boolean).join(" ")}
          className="min-h-11 text-sm file:mr-3 file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:py-2 file:font-semibold"
        />
        <p id="paiement-proof-hint" className="text-sm text-ink-soft">
          {words.proofHint}
        </p>
        {error("proof")}
      </div>
      <button type="submit" disabled={pending} className="btn btn-accent self-start">
        {pending ? words.pending : words.declare}
      </button>
    </form>
  );
}
