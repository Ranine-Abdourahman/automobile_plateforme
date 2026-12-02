import type { Metadata } from "next";
import Link from "next/link";
import { getI18n } from "@/app/_i18n/locale";
import { Icon } from "@/app/_ui/icons";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.contact.title };
}

export default async function ContactPage() {
  const { t } = await getI18n();

  return (
    <>
      <section className="border-b border-line bg-surface-muted">
        <div className="page-width flex flex-col gap-3 py-12">
          <h1 className="text-4xl font-bold">{t.contact.title}</h1>
          <p className="max-w-2xl text-lg text-ink-soft">{t.contact.lead}</p>
        </div>
      </section>
      <div className="page-width flex flex-col gap-6 py-12">
        <div className="grid gap-6 md:grid-cols-2">
          <section aria-labelledby="acheteur" className="card flex flex-col gap-4 p-6 sm:p-8">
            <span className="flex size-11 items-center justify-center rounded-xl bg-brand-blue-tint">
              <Icon name="car" className="size-6" />
            </span>
            <h2 id="acheteur" className="text-2xl font-bold">
              {t.contact.buyerTitle}
            </h2>
            <p className="leading-relaxed text-ink-soft">{t.contact.buyerBody}</p>
            <Link href="/vehicules" className="btn btn-primary mt-auto self-start">
              {t.contact.buyerCta}
            </Link>
          </section>
          <section aria-labelledby="vendeur" className="card flex flex-col gap-4 p-6 sm:p-8">
            <span className="flex size-11 items-center justify-center rounded-xl bg-brand-orange-tint">
              <Icon name="building" className="size-6" />
            </span>
            <h2 id="vendeur" className="text-2xl font-bold">
              {t.contact.sellerTitle}
            </h2>
            <p className="leading-relaxed text-ink-soft">{t.contact.sellerBody}</p>
            <Link href="/devenir-vendeur" className="btn btn-accent mt-auto self-start">
              {t.contact.sellerCta}
            </Link>
          </section>
        </div>
        <section aria-labelledby="coordonnees" className="flex items-start gap-4 rounded-2xl border border-line bg-surface-muted p-6">
          <Icon name="pin" className="mt-1 size-6" />
          <div className="flex flex-col gap-1">
            <h2 id="coordonnees" className="text-lg font-bold">
              {t.contact.channelsTitle}
            </h2>
            <p className="text-ink-soft">
              <strong className="text-brand-navy">{t.common.comingSoon}.</strong> {t.contact.channelsBody}
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
