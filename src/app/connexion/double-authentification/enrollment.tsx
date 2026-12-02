"use client";

import Link from "next/link";
import { useActionState } from "react";
import { type EnrollmentState, beginEnrollmentAction, confirmEnrollmentAction } from "@/app/_auth/actions";
import type { Dictionary } from "@/app/_i18n/locale";

const START: EnrollmentState = { step: "start" };

type Words = Dictionary["auth"]["enroll"] & { errorPrefix: string; pending: string };

/** The server decides each step; this component only shows where the set-up stands. */
async function advance(previous: EnrollmentState, formData: FormData): Promise<EnrollmentState> {
  return previous.step === "confirm" ? confirmEnrollmentAction(previous, formData) : beginEnrollmentAction();
}

export function Enrollment({ words }: { words: Words }) {
  const [state, formAction, pending] = useActionState(advance, START);

  if (state.step === "done") {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="rounded-xl border border-brand-blue bg-brand-blue-tint p-3 text-sm font-semibold">
          {words.active}
        </p>
        <p className="text-sm leading-relaxed">{words.keepCodes}</p>
        <ul className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-muted p-4 font-mono text-sm">
          {state.recoveryCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <Link href="/admin" className="btn btn-primary">
          {words.continue}
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {state.error && (
        <p role="alert" className="rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
          {words.errorPrefix} {state.error}
        </p>
      )}

      {state.step === "start" && <p className="text-sm leading-relaxed text-ink-soft">{words.intro}</p>}

      {state.step === "confirm" && (
        <>
          <p className="text-sm leading-relaxed">{words.addAccount}</p>
          <p className="break-all rounded-xl border border-line bg-surface-muted p-3 font-mono text-base" aria-label={words.keyLabel}>
            {state.secret}
          </p>
          <p className="text-sm">
            {words.onPhone}{" "}
            <a href={state.uri} className="text-link">
              {words.openApp}
            </a>
            .
          </p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="code" className="field-label">
              {words.appCode}
            </label>
            <input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" required className="field-input" />
          </div>
        </>
      )}

      <button type="submit" disabled={pending} className="btn btn-primary sm:self-start">
        {pending ? words.pending : state.step === "start" ? words.start : words.activate}
      </button>
    </form>
  );
}
