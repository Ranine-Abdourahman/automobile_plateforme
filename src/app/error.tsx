"use client";

import { useSyncExternalStore } from "react";
import { BOUNDARY_WORDS } from "@/app/_i18n/dictionaries/boundary-words";
import { languageOf } from "@/core/i18n/language";

const subscribe = () => () => {};

/**
 * Shown when a page fails. It runs in the browser, where the cookie of the
 * language is not read: the language is the one the server wrote on <html>.
 */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const lang = useSyncExternalStore(
    subscribe,
    () => document.documentElement.lang,
    () => "fr",
  );
  const words = BOUNDARY_WORDS[languageOf(lang)];

  return (
    <main id="contenu" role="alert" className="page-width flex min-h-[60dvh] flex-col items-start justify-center gap-4 py-16">
      <h1 className="text-3xl font-bold">{words.errorTitle}</h1>
      <p className="max-w-prose text-lg text-ink-soft">{words.errorBody}</p>
      <button type="button" onClick={reset} className="btn btn-primary mt-2">
        {words.retry}
      </button>
    </main>
  );
}
