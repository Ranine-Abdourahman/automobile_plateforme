"use client";

import { useSyncExternalStore } from "react";
import { BOUNDARY_WORDS } from "@/app/_i18n/dictionaries/boundary-words";
import { languageOf } from "@/core/i18n/language";

const subscribe = () => () => {};

/** Shown while a page is being prepared: the wait is said, not only animated (UI-10). */
export default function Loading() {
  // The language is the one the server wrote on <html>.
  const lang = useSyncExternalStore(
    subscribe,
    () => document.documentElement.lang,
    () => "fr",
  );

  return (
    <div role="status" className="flex min-h-[50dvh] flex-col items-center justify-center gap-4 p-8">
      <span aria-hidden="true" className="size-10 animate-spin rounded-full border-4 border-line border-t-brand-blue" />
      <p className="font-semibold">{BOUNDARY_WORDS[languageOf(lang)].loading}</p>
    </div>
  );
}
