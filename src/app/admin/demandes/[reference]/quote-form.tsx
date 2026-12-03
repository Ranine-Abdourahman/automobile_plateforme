"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { Outcome } from "@/app/_ui/action-button";
import { ConfirmDialog } from "@/app/_ui/confirm-dialog";
import { Icon } from "@/app/_ui/icons";

export type QuoteFormWords = {
  lead: string;
  price: string;
  currency: string;
  discount: string;
  feeLabel: string;
  feeAmount: string;
  validUntil: string;
  paymentTerms: string;
  deliveryTerms: string;
  message: string;
  send: string;
  confirmTitle: string;
  confirmBody: string;
  confirm: string;
  choose: string;
  cancel: string;
  pending: string;
  errorPrefix: string;
};

const FEE_ROWS = [0, 1, 2, 3];

/**
 * A new version of the quote, prepared by the team (COM-01). Sent after a
 * confirmation; what is typed stays in place, so a next version starts from it.
 */
export function QuoteForm({
  action,
  currencies,
  defaults,
  words,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  currencies: string[];
  defaults: { price: string; currencyCode: string };
  words: QuoteFormWords;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [confirming, setConfirming] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const errors = state.status === "error" ? state.fieldErrors : {};
  const fill = (template: string, n: number) => template.replace("{n}", String(n));

  const error = (name: string) =>
    errors[name]?.length ? (
      <p id={`devis-${name}-error`} className="flex items-start gap-1.5 text-sm font-semibold">
        <Icon name="alert" className="mt-0.5 size-4" />
        <span>
          {words.errorPrefix} {errors[name]!.join(" ")}
        </span>
      </p>
    ) : null;
  const a11y = (name: string) => ({ "aria-invalid": Boolean(errors[name]?.length), "aria-describedby": errors[name]?.length ? `devis-${name}-error` : undefined });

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
        setConfirming(true);
      }}
    >
      <p className="text-sm text-ink-soft">{words.lead}</p>
      <Outcome state={state} errorPrefix={words.errorPrefix} />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="devis-price" className="field-label">
            {words.price}
          </label>
          <input id="devis-price" name="price" inputMode="decimal" defaultValue={defaults.price} className="field-input" {...a11y("price")} />
          {error("price")}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="devis-currencyCode" className="field-label">
            {words.currency}
          </label>
          <select id="devis-currencyCode" name="currencyCode" defaultValue={defaults.currencyCode} className="field-input" {...a11y("currencyCode")}>
            <option value="">{words.choose}</option>
            {currencies.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          {error("currencyCode")}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="devis-discount" className="field-label">
            {words.discount}
          </label>
          <input id="devis-discount" name="discount" inputMode="decimal" className="field-input" {...a11y("discount")} />
          {error("discount")}
        </div>
      </div>

      {FEE_ROWS.map((index) => (
        <div key={index} className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`devis-feeLabel${index}`} className="field-label">
              {fill(words.feeLabel, index + 1)}
            </label>
            <input id={`devis-feeLabel${index}`} name={`feeLabel${index}`} maxLength={120} className="field-input" {...a11y(`fee${index}`)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`devis-feeAmount${index}`} className="field-label">
              {fill(words.feeAmount, index + 1)}
            </label>
            <input id={`devis-feeAmount${index}`} name={`feeAmount${index}`} inputMode="decimal" className="field-input" {...a11y(`fee${index}`)} />
          </div>
          <div className="sm:col-span-2">{error(`fee${index}`)}</div>
        </div>
      ))}
      {error("fees")}

      <div className="flex flex-col gap-1.5 sm:max-w-xs">
        <label htmlFor="devis-validUntil" className="field-label">
          {words.validUntil}
        </label>
        <input id="devis-validUntil" name="validUntil" type="date" className="field-input" {...a11y("validUntil")} />
        {error("validUntil")}
      </div>
      {(["paymentTerms", "deliveryTerms", "message"] as const).map((name) => (
        <div key={name} className="flex flex-col gap-1.5">
          <label htmlFor={`devis-${name}`} className="field-label">
            {words[name]}
          </label>
          <textarea id={`devis-${name}`} name={name} rows={3} maxLength={name === "message" ? 4000 : 2000} className="field-input" {...a11y(name)} />
          {error(name)}
        </div>
      ))}

      <button type="submit" disabled={pending} className="btn btn-primary self-start">
        {pending ? words.pending : words.send}
      </button>
      <ConfirmDialog open={confirming} title={words.confirmTitle} body={words.confirmBody} confirmLabel={words.confirm} cancelLabel={words.cancel} onConfirm={send} onCancel={() => setConfirming(false)} />
    </form>
  );
}
