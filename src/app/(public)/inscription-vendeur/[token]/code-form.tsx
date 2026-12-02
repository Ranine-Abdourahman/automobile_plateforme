"use client";

import { startTransition, useActionState, useState } from "react";
import { type FormState, IDLE } from "@/app/_auth/form-state";
import { Icon } from "@/app/_ui/icons";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

export type CodeFormWords = {
  stepEmail: string;
  stepCode: string;
  emailLabel: string;
  emailHint: string;
  sendCode: string;
  codeLabel: string;
  verify: string;
  resendCode: string;
  changeEmail: string;
  stepsLabel: string;
  errorPrefix: string;
  pending: string;
};

function Message({ state, errorPrefix }: { state: FormState; errorPrefix: string }) {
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

/**
 * The two steps of the link: the address of the application, then the code
 * sent to it. Each error is shown next to its field; the server checks
 * everything again (address, code, attempts, delays).
 */
export function CodeForm({ requestCode, verifyCode, words }: { requestCode: Action; verifyCode: Action; words: CodeFormWords }) {
  const [requested, requestAction, requesting] = useActionState(requestCode, IDLE);
  const [verified, verifyAction, verifying] = useActionState(verifyCode, IDLE);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [editingEmail, setEditingEmail] = useState(false);
  const onCodeStep = requested.status === "done" && !editingEmail;

  const ask = () => {
    const data = new FormData();
    data.set("email", email);
    setEditingEmail(false);
    startTransition(() => requestAction(data));
  };

  const emailErrors = requested.status === "error" ? requested.fieldErrors.email : undefined;
  const codeErrors = verified.status === "error" ? verified.fieldErrors.code : undefined;

  return (
    <div className="flex flex-col gap-5">
      <ol aria-label={words.stepsLabel} className="grid grid-cols-2 gap-2 text-sm">
        {[words.stepEmail, words.stepCode].map((label, index) => {
          const current = (index === 0 && !onCodeStep) || (index === 1 && onCodeStep);
          return (
            <li
              key={label}
              aria-current={current ? "step" : undefined}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-semibold ${current ? "border-brand-navy bg-brand-blue-tint" : "border-line"}`}
            >
              <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-full bg-brand-navy text-xs text-surface">
                {index === 0 && onCodeStep ? <Icon name="check" className="size-3.5" /> : index + 1}
              </span>
              {label}
            </li>
          );
        })}
      </ol>

      {!onCodeStep ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            ask();
          }}
          className="flex flex-col gap-4"
        >
          {requested.status === "error" && !emailErrors && <Message state={requested} errorPrefix={words.errorPrefix} />}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="field-label">
              {words.emailLabel}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(emailErrors?.length)}
              aria-describedby={`email-hint${emailErrors?.length ? " email-error" : ""}`}
              className="field-input"
            />
            <p id="email-hint" className="text-sm text-ink-soft">
              {words.emailHint}
            </p>
            {emailErrors?.length ? (
              <p id="email-error" className="flex items-start gap-1.5 text-sm font-semibold">
                <Icon name="alert" className="mt-0.5 size-4" />
                <span>
                  {words.errorPrefix} {emailErrors.join(" ")}
                </span>
              </p>
            ) : null}
          </div>
          <button type="submit" disabled={requesting} className="btn btn-accent self-start">
            {requesting ? words.pending : words.sendCode}
          </button>
        </form>
      ) : (
        <form action={verifyAction} className="flex flex-col gap-4" noValidate>
          <Message state={requested} errorPrefix={words.errorPrefix} />
          {verified.status === "error" && !codeErrors && <Message state={verified} errorPrefix={words.errorPrefix} />}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="code" className="field-label">
              {words.codeLabel}
            </label>
            <input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              aria-invalid={Boolean(codeErrors?.length)}
              aria-describedby={codeErrors?.length ? "code-error" : undefined}
              className="field-input max-w-48 text-center font-display text-2xl tracking-[0.4em]"
            />
            {codeErrors?.length ? (
              <p id="code-error" className="flex items-start gap-1.5 text-sm font-semibold">
                <Icon name="alert" className="mt-0.5 size-4" />
                <span>
                  {words.errorPrefix} {codeErrors.join(" ")}
                </span>
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={verifying} className="btn btn-accent">
              {verifying ? words.pending : words.verify}
            </button>
            <button type="button" onClick={ask} disabled={requesting} className="btn btn-secondary">
              {words.resendCode}
            </button>
            <button type="button" onClick={() => setEditingEmail(true)} className="btn btn-secondary">
              {words.changeEmail}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
