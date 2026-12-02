import Link from "next/link";
import { getI18n } from "@/app/_i18n/locale";
import { SiteFooter } from "@/app/_ui/site-footer";
import { SiteHeader } from "@/app/_ui/site-header";

export default async function NotFound() {
  const { t } = await getI18n();

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="contenu" className="page-width flex flex-1 flex-col items-start justify-center gap-4 py-20">
        <p className="eyebrow text-brand-blue-ink">404</p>
        <h1 className="text-4xl font-bold">{t.common.notFoundTitle}</h1>
        <p className="max-w-prose text-lg text-ink-soft">{t.common.notFoundBody}</p>
        <Link href="/" className="btn btn-primary mt-2">
          {t.common.backHome}
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}
