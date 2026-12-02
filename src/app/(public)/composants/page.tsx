import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getI18n } from "@/app/_i18n/locale";
import { Icon } from "@/app/_ui/icons";
import { StepForm, type StepFormStep } from "@/app/_ui/step-form";
import { Badge } from "@/app/_ui/vehicle-card";
import { demoStepFormAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.demo.title, robots: { index: false, follow: false } };
}

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="card flex flex-col gap-5 p-6 sm:p-8">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-2xl font-bold">
          {title}
        </h2>
        {note && <p className="text-sm text-ink-soft">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Internal page of the visual system (prompt 05): the components as they are
 * used, in both languages. Not linked from the site and absent in production.
 */
export default async function ComponentsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const { locale, t } = await getI18n();
  const f = t.demo.fields;

  const steps: StepFormStep[] = [
    {
      title: t.demo.steps.company,
      fields: [
        { name: "companyName", label: f.companyName, type: "text", required: true, autoComplete: "organization" },
        { name: "tradeName", label: f.tradeName, type: "text" },
      ],
    },
    {
      title: t.demo.steps.contact,
      fields: [
        {
          name: "country",
          label: f.country,
          type: "select",
          required: true,
          options: Object.entries(t.demo.countries).map(([value, label]) => ({ value, label })),
        },
        { name: "city", label: f.city, type: "text", autoComplete: "address-level2" },
        { name: "phone", label: f.phone, type: "tel", required: true, hint: f.phoneHint, autoComplete: "tel" },
      ],
    },
    {
      title: t.demo.steps.activity,
      fields: [
        {
          name: "category",
          label: f.category,
          type: "select",
          options: Object.entries(t.demo.categories).map(([value, label]) => ({ value, label })),
        },
        { name: "description", label: f.description, type: "textarea", required: true },
        { name: "secret", label: f.secret, type: "text", sensitive: true },
      ],
    },
  ];

  return (
    <>
      <section className="border-b border-line bg-surface-muted">
        <div className="page-width flex flex-col gap-3 py-12">
          <h1 className="text-4xl font-bold">{t.demo.title}</h1>
          <p className="max-w-2xl text-lg text-ink-soft">{t.demo.intro}</p>
        </div>
      </section>

      <div className="page-width flex flex-col gap-8 py-12">
        <Section id="boutons" title={t.demo.buttons}>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary">
              {t.demo.primary}
            </button>
            <button type="button" className="btn btn-accent">
              {t.demo.accent}
            </button>
            <button type="button" className="btn btn-secondary">
              {t.demo.secondary}
            </button>
            <button type="button" className="btn btn-primary" disabled>
              {t.demo.disabled}
            </button>
          </div>
          <div className="flex flex-wrap gap-3 rounded-xl bg-brand-navy p-4">
            <button type="button" className="btn btn-on-dark">
              {t.demo.secondary}
            </button>
            <button type="button" className="btn btn-accent">
              {t.demo.accent}
            </button>
          </div>
        </Section>

        <Section id="statuts" title={t.demo.statuses} note={t.demo.statusNote}>
          <div className="flex flex-wrap gap-2">
            <Badge tone="navy">{t.seller.publication.APPROVED}</Badge>
            <Badge tone="blue">{t.seller.publication.IN_REVIEW}</Badge>
            <Badge>{t.seller.publication.DRAFT}</Badge>
            <Badge tone="orange">{t.vehicle.commercial.RESERVED}</Badge>
            <Badge tone="orange">{t.admin.applicationStatus.INFO_REQUESTED}</Badge>
          </div>
        </Section>

        <Section id="messages" title={t.demo.alerts}>
          <p role="note" className="flex items-start gap-2.5 rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
            <Icon name="alert" className="mt-0.5 size-4" />
            <span>
              {t.common.errorPrefix} {t.demo.alertError}
            </span>
          </p>
          <p role="note" className="flex items-start gap-2.5 rounded-xl border border-brand-blue bg-brand-blue-tint p-3 text-sm font-semibold">
            <Icon name="check" className="mt-0.5 size-4" />
            <span>{t.demo.alertDone}</span>
          </p>
        </Section>

        <Section id="etats" title={t.demo.states}>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
              <Icon name="search" className="size-8" />
              <p className="font-bold">{t.demo.emptyTitle}</p>
              <p className="text-sm text-ink-soft">{t.demo.emptyBody}</p>
            </div>
            <div role="status" className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-line p-8 text-center">
              <span aria-hidden="true" className="size-8 animate-spin rounded-full border-4 border-line border-t-brand-navy" />
              <p className="font-bold">{t.demo.loadingTitle}</p>
            </div>
          </div>
        </Section>

        <Section id="formulaire" title={t.demo.stepForm} note={t.demo.stepFormNote}>
          <StepForm
            formId="demonstration"
            steps={steps}
            action={demoStepFormAction}
            submitLabel={t.demo.submit}
            words={{ ...t.form, errorPrefix: t.common.errorPrefix, pending: t.common.pending }}
            locale={locale}
            confirm={{ title: t.demo.confirmTitle, body: t.demo.confirmBody, confirmLabel: t.demo.confirmAction }}
            doneTitle={t.demo.doneTitle}
          />
        </Section>
      </div>
    </>
  );
}
