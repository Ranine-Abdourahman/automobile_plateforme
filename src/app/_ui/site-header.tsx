import Link from "next/link";
import { getPrincipal, homeOfPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { brandName } from "./brand";
import { BrandMark, Icon } from "./icons";
import { LanguageSwitch } from "./language-switch";

/** The brand: our own mark and the configurable name. */
export async function BrandLink({ onDark = false }: { onDark?: boolean }) {
  const name = await brandName();
  return (
    <Link href="/" className={`flex items-center gap-2.5 font-display text-base font-bold leading-tight ${onDark ? "text-surface" : "text-brand-navy"}`}>
      <BrandMark />
      <span className="max-w-40 sm:max-w-none">{name}</span>
    </Link>
  );
}

/** Header of the public site. The menu of small screens works without JavaScript. */
export async function SiteHeader() {
  const { t } = await getI18n();
  const principal = await getPrincipal();
  const signedIn = principal.kind !== "anonymous" && principal.kind !== "seller_onboarding";
  const links = [
    { href: "/vehicules", label: t.nav.catalog },
    { href: "/fonctionnement", label: t.nav.howItWorks },
    { href: "/contact", label: t.nav.contact },
  ];
  const account = signedIn ? { href: homeOfPrincipal(principal), label: t.nav.mySpace } : { href: "/connexion", label: t.nav.signIn };

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div className="page-width flex min-h-16 items-center justify-between gap-4">
        <BrandLink />

        <nav aria-label={t.nav.main} className="hidden items-center gap-1 lg:flex">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-surface-muted">
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <LanguageSwitch />
          <Link href={account.href} className="btn btn-secondary">
            <Icon name="user" className="size-4" />
            {account.label}
          </Link>
          <Link href="/devenir-vendeur" className="btn btn-accent">
            {t.nav.becomeSeller}
          </Link>
        </div>

        <details className="group lg:hidden">
          <summary className="btn btn-secondary list-none [&::-webkit-details-marker]:hidden" aria-label={t.nav.openMenu}>
            <Icon name="menu" className="size-5 group-open:hidden" />
            <Icon name="close" className="hidden size-5 group-open:block" />
          </summary>
          <div className="absolute inset-x-0 top-full border-b border-line bg-surface shadow-card">
            <nav aria-label={t.nav.main} className="page-width flex flex-col gap-1 py-4">
              {links.map((link) => (
                <Link key={link.href} href={link.href} className="rounded-lg px-3 py-3 text-base font-semibold hover:bg-surface-muted">
                  {link.label}
                </Link>
              ))}
              <div className="mt-3 flex flex-col gap-3 border-t border-line pt-4">
                <Link href={account.href} className="btn btn-secondary">
                  <Icon name="user" className="size-4" />
                  {account.label}
                </Link>
                <Link href="/devenir-vendeur" className="btn btn-accent">
                  {t.nav.becomeSeller}
                </Link>
                <div className="flex justify-center pt-1">
                  <LanguageSwitch />
                </div>
              </div>
            </nav>
          </div>
        </details>
      </div>
    </header>
  );
}
