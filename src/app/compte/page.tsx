import type { Metadata } from "next";
import Link from "next/link";
import { requireCustomer } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell, StatCard } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.customer.title };
}

export default async function CustomerHomePage() {
  await requireCustomer();
  const { t } = await getI18n();
  const cards = t.customer.cards;

  return (
    <AccountShell space="customer" active="overview" title={t.customer.title} lead={t.customer.lead}>
      {/* No figure is shown: requests, orders, payments and deliveries do not exist yet (lots 13 to 18). */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label={cards.requests} icon="inbox" soonLabel={t.common.comingSoon} />
        <StatCard label={cards.orders} icon="package" soonLabel={t.common.comingSoon} />
        <StatCard label={cards.payments} icon="wallet" soonLabel={t.common.comingSoon} />
        <StatCard label={cards.deliveries} icon="truck" soonLabel={t.common.comingSoon} />
      </div>
      <div className="card flex flex-col items-center gap-3 p-10 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-brand-blue-tint">
          <Icon name="inbox" className="size-6" />
        </span>
        <p className="text-lg font-bold">{t.customer.emptyTitle}</p>
        <p className="max-w-prose text-ink-soft">{t.customer.emptyBody}</p>
        <Link href="/vehicules" className="btn btn-primary mt-2">
          {t.customer.browse}
          <Icon name="arrow-right" className="size-4" />
        </Link>
      </div>
    </AccountShell>
  );
}
