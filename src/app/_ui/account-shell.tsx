import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/app/_auth/actions";
import { getPrincipal } from "@/app/_auth/session";
import { type Dictionary, getI18n } from "@/app/_i18n/locale";
import { countUnreadNotifications } from "@/modules/notifications";
import { startBackgroundPassAfterResponse } from "./background-on-request";
import { Icon, type IconName } from "./icons";
import { LanguageSwitch } from "./language-switch";
import { NotificationBell } from "./notification-bell";
import { NOTIFICATIONS_PATH } from "./notification-text";
import { BrandLink } from "./site-header";

export type Space = "customer" | "seller" | "admin";

type NavItem = { key: string; label: string; icon: IconName; href?: string };

/**
 * The menu of each space. An entry without an address is a section that is not
 * built yet: it is shown, marked "À venir", and leads nowhere.
 */
function navOf(space: Space, t: Dictionary): { name: string; items: NavItem[] } {
  if (space === "customer") {
    const n = t.customer.nav;
    return {
      name: t.customer.spaceName,
      items: [
        { key: "overview", label: n.overview, icon: "grid", href: "/compte" },
        { key: "requests", label: n.requests, icon: "inbox", href: "/compte/demandes" },
        { key: "orders", label: n.orders, icon: "package", href: "/compte/commandes" },
        { key: "profile", label: n.profile, icon: "user", href: "/compte/profil" },
        { key: "payments", label: n.payments, icon: "wallet" },
        { key: "deliveries", label: n.deliveries, icon: "truck", href: "/compte/livraisons" },
        { key: "claims", label: n.claims, icon: "flag", href: "/compte/reclamations" },
        { key: "documents", label: n.documents, icon: "file", href: "/compte/documents" },
      ],
    };
  }
  if (space === "seller") {
    const n = t.seller.nav;
    return {
      name: t.seller.spaceName,
      items: [
        { key: "overview", label: n.overview, icon: "grid", href: "/vendeur" },
        { key: "listings", label: n.listings, icon: "car", href: "/vendeur/annonces" },
        { key: "dossier", label: n.dossier, icon: "building", href: "/vendeur/dossier" },
        { key: "sales", label: n.sales, icon: "package", href: "/vendeur/ventes" },
        { key: "payouts", label: n.payouts, icon: "wallet", href: "/vendeur/reversements" },
        { key: "claims", label: n.claims, icon: "flag", href: "/vendeur/reclamations" },
        { key: "documents", label: n.documents, icon: "file", href: "/vendeur/documents" },
        { key: "reports", label: n.reports, icon: "list", href: "/vendeur/rapports" },
      ],
    };
  }
  const n = t.admin.nav;
  return {
    name: t.admin.spaceName,
    items: [
      { key: "overview", label: n.overview, icon: "grid", href: "/admin" },
      { key: "applications", label: n.applications, icon: "inbox", href: "/admin/candidatures" },
      { key: "sellers", label: n.sellers, icon: "building", href: "/admin/vendeurs" },
      { key: "listings", label: n.listings, icon: "car", href: "/admin/annonces" },
      { key: "referentials", label: n.referentials, icon: "list", href: "/admin/referentiels" },
      { key: "requests", label: n.requests, icon: "inbox", href: "/admin/demandes" },
      { key: "orders", label: n.orders, icon: "package", href: "/admin/commandes" },
      { key: "payments", label: n.payments, icon: "wallet", href: "/admin/paiements" },
      { key: "commissions", label: n.commissions, icon: "list", href: "/admin/commissions" },
      { key: "deliveries", label: n.deliveries, icon: "truck", href: "/admin/livraisons" },
      { key: "claims", label: n.claims, icon: "flag", href: "/admin/reclamations" },
      { key: "refunds", label: n.refunds, icon: "wallet", href: "/admin/remboursements" },
      { key: "payouts", label: n.payouts, icon: "list", href: "/admin/reversements" },
      { key: "reports", label: n.reports, icon: "list", href: "/admin/rapports" },
      { key: "sending", label: n.sending, icon: "send", href: "/admin/envois" },
      { key: "settings", label: n.settings, icon: "settings", href: "/admin/parametres" },
      { key: "audit", label: n.audit, icon: "shield", href: "/admin/journal" },
      { key: "operations", label: n.operations, icon: "alert", href: "/admin/exploitation" },
    ],
  };
}

type Props = {
  space: Space;
  /** Key of the current menu entry; "security" for the account security page. */
  active: string;
  title: string;
  lead?: string;
  children: ReactNode;
};

/** Frame of the three private spaces: a navy top bar, the menu of the space, the page. */
export async function AccountShell({ space, active, title, lead, children }: Props) {
  startBackgroundPassAfterResponse();
  const { t } = await getI18n();
  const nav = navOf(space, t);
  // The counter is read with the page, so it shows at once; the bell keeps it current.
  const unread = await countUnreadNotifications(await getPrincipal()).catch(() => null);

  return (
    <div className="flex min-h-dvh flex-col bg-surface-muted">
      <header className="bg-brand-navy text-surface">
        <div className="page-width flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
          <div className="flex items-center gap-3">
            <BrandLink onDark />
            <span className="hidden rounded-full bg-brand-orange px-2.5 py-0.5 text-xs font-bold text-brand-navy sm:inline">{nav.name}</span>
          </div>
          <div className="flex items-center gap-2 text-sm sm:gap-3">
            <LanguageSwitch onDark />
            {unread !== null && (
              <NotificationBell initialCount={unread} href={NOTIFICATIONS_PATH[space]} labels={{ bell: t.notifications.bell, unread: t.notifications.bellUnread }} />
            )}
            <Link
              href="/securite"
              aria-current={active === "security" ? "page" : undefined}
              className="flex min-h-10 items-center gap-1.5 rounded-lg px-2 font-semibold hover:bg-brand-navy-raised"
            >
              <Icon name="lock" className="size-4" />
              <span className="hidden md:inline">{t.nav.security}</span>
            </Link>
            <form action={signOutAction}>
              <button type="submit" className="btn btn-on-dark min-h-10 px-3 py-1.5 text-sm">
                {t.nav.signOut}
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="page-width flex flex-1 flex-col gap-6 py-6 lg:flex-row lg:gap-8 lg:py-8">
        <nav aria-label={t.space.navLabel} className="lg:w-64 lg:shrink-0">
          <p className="eyebrow mb-3 text-ink-soft sm:hidden">{nav.name}</p>
          <ul className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
            {nav.items.map((item) => {
              const isCurrent = item.key === active;
              const base = "flex min-h-11 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold";
              return (
                <li key={item.key} className="shrink-0">
                  {item.href ? (
                    <Link
                      href={item.href}
                      aria-current={isCurrent ? "page" : undefined}
                      className={`${base} ${isCurrent ? "bg-brand-navy text-surface" : "bg-surface text-brand-navy hover:bg-brand-blue-tint lg:bg-transparent"}`}
                    >
                      <Icon name={item.icon} />
                      {item.label}
                    </Link>
                  ) : (
                    <span aria-disabled="true" className={`${base} justify-between text-ink-soft`}>
                      <span className="flex items-center gap-2.5">
                        <Icon name={item.icon} />
                        {item.label}
                      </span>
                      <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[0.6875rem] font-semibold">{t.common.comingSoon}</span>
                    </span>
                  )}
                </li>
              );
            })}
            <li className="shrink-0 lg:mt-4 lg:border-t lg:border-line lg:pt-4">
              <Link href="/" className="flex min-h-11 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold text-brand-blue-ink hover:bg-brand-blue-tint">
                <Icon name="globe" />
                {t.space.publicSite}
              </Link>
            </li>
          </ul>
        </nav>

        <main id="contenu" className="flex min-w-0 flex-1 flex-col gap-6">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
            {lead && <p className="max-w-prose text-base text-ink-soft">{lead}</p>}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}

/** A figure of a dashboard, with what it counts. `value` absent: the function is not open yet. */
export function StatCard({ label, value, icon, soonLabel }: { label: string; value?: number | string; icon: IconName; soonLabel?: string }) {
  return (
    <div className="card flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-brand-blue-tint text-brand-navy">
          <Icon name={icon} />
        </span>
        {value === undefined && soonLabel && (
          <span className="rounded-full border border-line px-2 py-0.5 text-[0.6875rem] font-semibold text-ink-soft">{soonLabel}</span>
        )}
      </div>
      <p className="font-display text-3xl font-bold">{value ?? "—"}</p>
      <p className="text-sm font-medium text-ink-soft">{label}</p>
    </div>
  );
}

/** A titled white panel of a private page. */
export function Panel({ title, children, id }: { title: string; children: ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="card flex flex-col gap-4 p-5 sm:p-6">
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}
