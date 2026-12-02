import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getI18n } from "@/app/_i18n/locale";
import { brand } from "@/core/config/brand";
import { isIndexingOpen, siteUrl } from "./_seo/indexing";
import "./globals.css";

/** Indexing is closed unless the operator opens it (SEARCH_INDEXING, lot 12). */
export function generateMetadata(): Metadata {
  const open = isIndexingOpen();
  return {
    metadataBase: siteUrl(),
    title: { default: brand.name, template: `%s · ${brand.name}` },
    robots: open ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, t } = await getI18n();

  return (
    <html lang={locale}>
      <body className="bg-surface text-brand-navy antialiased">
        <a
          href="#contenu"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand-navy focus:px-4 focus:py-2 focus:text-surface"
        >
          {t.common.skipToContent}
        </a>
        {children}
      </body>
    </html>
  );
}
