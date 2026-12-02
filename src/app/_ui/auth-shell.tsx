import type { ReactNode } from "react";
import { getI18n } from "@/app/_i18n/locale";
import { Icon } from "./icons";
import { LanguageSwitch } from "./language-switch";
import { BrandLink } from "./site-header";

/** Frame of the sign-in and access-recovery pages: the form, next to a navy panel on wide screens. */
export async function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  const { t } = await getI18n();

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <main id="contenu" className="flex flex-col bg-surface">
        <div className="page-width flex min-h-16 items-center justify-between gap-4">
          <BrandLink />
          <LanguageSwitch />
        </div>
        <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
          <div className="flex w-full max-w-md flex-col gap-6">
            <h1 className="text-3xl font-bold">{title}</h1>
            {children}
          </div>
        </div>
      </main>
      <aside
        className="hidden flex-col justify-end gap-6 bg-brand-navy p-12 text-surface lg:flex"
        style={{
          backgroundImage:
            "radial-gradient(circle at 90% 10%, rgb(1 135 206 / 0.5), transparent 50%), radial-gradient(circle at 0% 100%, rgb(221 124 2 / 0.3), transparent 45%)",
        }}
      >
        <Icon name="shield" className="size-12 text-brand-orange" />
        <p className="max-w-md font-display text-4xl font-bold leading-tight">{t.auth.asideTitle}</p>
        <p className="max-w-md text-base leading-relaxed text-surface/80">{t.auth.asideBody}</p>
      </aside>
    </div>
  );
}
