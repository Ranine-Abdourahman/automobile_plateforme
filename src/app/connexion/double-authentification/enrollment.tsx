"use client";

import Link from "next/link";
import { useActionState } from "react";
import { type EnrollmentState, beginEnrollmentAction, confirmEnrollmentAction } from "@/app/_auth/actions";

const START: EnrollmentState = { step: "start" };

/** The server decides each step; this component only shows where the set-up stands. */
async function advance(previous: EnrollmentState, formData: FormData): Promise<EnrollmentState> {
  return previous.step === "confirm" ? confirmEnrollmentAction(previous, formData) : beginEnrollmentAction();
}

export function Enrollment() {
  const [state, formAction, pending] = useActionState(advance, START);

  if (state.step === "done") {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-sm font-medium">
          La double authentification est active.
        </p>
        <p className="text-sm">
          Conservez ces codes de secours en lieu sûr. Chacun remplace une fois votre application si vous la perdez. Ils
          ne seront plus jamais affichés.
        </p>
        <ul className="grid grid-cols-1 gap-1 font-mono text-sm">
          {state.recoveryCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <Link href="/admin" className="rounded bg-brand-navy px-4 py-2 text-center text-base font-semibold text-surface">
          J’ai noté mes codes, continuer
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {state.error && (
        <p role="alert" className="rounded border border-brand-navy p-3 text-sm font-medium">
          Erreur : {state.error}
        </p>
      )}

      {state.step === "start" && (
        <p className="text-sm">
          L’administration n’est accessible qu’avec une application d’authentification (Google Authenticator, Authy,
          Microsoft Authenticator…). Installez-en une sur votre téléphone, puis commencez.
        </p>
      )}

      {state.step === "confirm" && (
        <>
          <p className="text-sm">
            Dans votre application, ajoutez un compte par saisie manuelle de cette clé, de type « basé sur l’heure » :
          </p>
          <p className="break-all rounded border border-brand-navy p-3 font-mono text-base" aria-label="Clé de configuration">
            {state.secret}
          </p>
          <p className="text-sm">
            Sur un téléphone, vous pouvez aussi{" "}
            <a href={state.uri} className="underline">
              ouvrir directement l’application
            </a>
            .
          </p>
          <div className="flex flex-col gap-1">
            <label htmlFor="code" className="text-sm font-medium">
              Code affiché par l’application
            </label>
            <input
              id="code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              className="rounded border border-brand-navy bg-surface px-3 py-2 text-base"
            />
          </div>
        </>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded bg-brand-navy px-4 py-2 text-base font-semibold text-surface disabled:opacity-60"
      >
        {pending ? "Veuillez patienter…" : state.step === "start" ? "Commencer la configuration" : "Activer"}
      </button>
    </form>
  );
}
