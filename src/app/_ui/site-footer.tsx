import Link from "next/link";
import { getI18n } from "@/app/_i18n/locale";
import { brandName } from "./brand";
import { BrandLink } from "./site-header";

export async function SiteFooter() {
  const { t } = await getI18n();
  const name = await brandName();
  const columns = [
    {
      title: t.footer.explore,
      links: [
        { href: "/vehicules", label: t.nav.catalog },
        { href: "/fonctionnement", label: t.nav.howItWorks },
        { href: "/contact", label: t.nav.contact },
      ],
    },
    {
      title: t.footer.sellers,
      links: [
        { href: "/devenir-vendeur", label: t.nav.becomeSeller },
        { href: "/vendeur", label: t.footer.sellerSpace },
      ],
    },
    {
      title: t.footer.account,
      links: [
        { href: "/connexion", label: t.nav.signIn },
        { href: "/compte", label: t.footer.customerSpace },
      ],
    },
  ];

  return (
    <footer className="mt-auto bg-brand-navy text-surface">
      <div className="page-width grid gap-10 py-12 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="flex flex-col gap-4">
          <BrandLink onDark />
          <p className="max-w-sm text-sm leading-relaxed text-surface/80">{t.footer.tagline}</p>
        </div>
        {columns.map((column) => (
          <nav key={column.title} aria-label={column.title} className="flex flex-col gap-3">
            <h2 className="eyebrow text-brand-orange">{column.title}</h2>
            <ul className="flex flex-col gap-2 text-sm">
              {column.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-surface/85 underline-offset-4 hover:text-surface hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-surface/15">
        <div className="page-width flex flex-col gap-1 py-5 text-xs text-surface/70 sm:flex-row sm:justify-between">
          <p>
            © {new Date().getFullYear()} {name}. {t.footer.rights}
          </p>
          <p>{t.footer.timezone}</p>
        </div>
      </div>
    </footer>
  );
}
