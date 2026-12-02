import type { Metadata } from "next";
import Link from "next/link";
import { getI18n } from "@/app/_i18n/locale";
import { Icon, type IconName } from "@/app/_ui/icons";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.how.title };
}

function Steps({ id, title, icon, steps, tone }: { id: string; title: string; icon: IconName; steps: Array<{ title: string; body: string }>; tone: "blue" | "orange" }) {
  return (
    <section aria-labelledby={id} className="card flex flex-col gap-6 p-6 sm:p-8">
      <h2 id={id} className="flex items-center gap-3 text-2xl font-bold">
        <span className={`flex size-11 items-center justify-center rounded-xl text-brand-navy ${tone === "blue" ? "bg-brand-blue-tint" : "bg-brand-orange-tint"}`}>
          <Icon name={icon} className="size-6" />
        </span>
        {title}
      </h2>
      <ol className="flex flex-col gap-5">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-navy font-display text-sm font-bold text-surface">{index + 1}</span>
            <div className="flex flex-col gap-1">
              <h3 className="font-bold">{step.title}</h3>
              <p className="text-sm leading-relaxed text-ink-soft">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default async function HowItWorksPage() {
  const { t } = await getI18n();

  return (
    <>
      <section className="border-b border-line bg-surface-muted">
        <div className="page-width flex flex-col gap-3 py-12">
          <h1 className="text-4xl font-bold">{t.how.title}</h1>
          <p className="max-w-2xl text-lg text-ink-soft">{t.how.lead}</p>
        </div>
      </section>
      <div className="page-width flex flex-col gap-8 py-12">
        <div className="grid gap-6 lg:grid-cols-2">
          <Steps id="acheter" title={t.how.buyerTitle} icon="car" steps={t.how.buyer} tone="blue" />
          <Steps id="vendre" title={t.how.sellerTitle} icon="building" steps={t.how.seller} tone="orange" />
        </div>
        <p className="flex items-start gap-3 rounded-2xl border border-line bg-surface-muted p-4 text-sm font-medium">
          <Icon name="alert" className="mt-0.5 size-5" />
          {t.how.pendingNote}
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/vehicules" className="btn btn-primary">
            {t.home.browseAll}
          </Link>
          <Link href="/devenir-vendeur" className="btn btn-accent">
            {t.nav.becomeSeller}
          </Link>
        </div>
      </div>
    </>
  );
}
