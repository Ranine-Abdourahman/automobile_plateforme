import type { Metadata } from "next";
import Link from "next/link";
import { requireSeller } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel, StatCard } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { listSellerVehicles } from "@/modules/catalog";
import { type SellerAccess, sellerAccessFor } from "@/modules/identity";

const RIGHTS: Array<keyof SellerAccess> = ["viewDossier", "editDossier", "viewOperations", "publish", "sell"];

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.seller.title };
}

export default async function SellerHomePage() {
  const principal = await requireSeller();
  const { t } = await getI18n();
  const status = t.seller.status[principal.companyStatus];
  const access = sellerAccessFor(principal.companyStatus);
  // The matrix decides: a seller who may not see operations gets no figure at all.
  const vehicles = access.viewOperations ? await listSellerVehicles(principal.sellerCompanyId) : null;

  return (
    <AccountShell space="seller" active="overview" title={t.seller.title}>
      <section aria-labelledby="etat" className="flex flex-col gap-3 rounded-2xl bg-brand-navy p-6 text-surface">
        <h2 id="etat" className="eyebrow text-brand-orange">
          {t.seller.accountStatus}
        </h2>
        <p className="font-display text-2xl font-bold">{status.label}</p>
        <p className="max-w-prose text-sm leading-relaxed text-surface/85">{status.explanation}</p>
      </section>

      {vehicles && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard label={t.seller.cards.listings} value={vehicles.length} icon="car" />
          <StatCard label={t.seller.cards.published} value={vehicles.filter((vehicle) => vehicle.publicationStatus === "APPROVED").length} icon="check" />
          <StatCard
            label={t.seller.cards.available}
            value={vehicles.filter((vehicle) => vehicle.publicationStatus === "APPROVED" && vehicle.commercialStatus === "AVAILABLE").length}
            icon="shield"
          />
        </div>
      )}

      <Panel id="droits" title={t.seller.rightsTitle}>
        <ul className="flex flex-col divide-y divide-line">
          {RIGHTS.map((right) => (
            <li key={right} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <span className="font-medium">{t.seller.rights[right]}</span>
              <Badge tone={access[right] ? "blue" : "neutral"}>
                <Icon name={access[right] ? "check" : "close"} className="size-3.5" />
                {access[right] ? t.seller.allowed : t.seller.denied}
              </Badge>
            </li>
          ))}
        </ul>
      </Panel>

      {vehicles && (
        <p>
          <Link href="/vendeur/annonces" className="btn btn-primary">
            {t.seller.nav.listings}
            <Icon name="arrow-right" className="size-4" />
          </Link>
        </p>
      )}
    </AccountShell>
  );
}
