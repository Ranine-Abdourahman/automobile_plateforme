"use client";

import { useSyncExternalStore } from "react";
import { en } from "@/app/_i18n/dictionaries/en";
import { fr } from "@/app/_i18n/dictionaries/fr";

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
      <p className="font-semibold">{(lang === "en" ? en : fr).common.loading}</p>
    </div>
  );
}
