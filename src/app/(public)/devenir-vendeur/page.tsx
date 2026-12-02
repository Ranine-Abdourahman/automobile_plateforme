import type { Metadata } from "next";
import { getI18n } from "@/app/_i18n/locale";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { submitSellerApplicationAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.becomeSeller.title };
}

export default async function BecomeSellerPage() {
  const { t } = await getI18n();
  const words = t.becomeSeller;
  const fields: FormField[] = [
    { name: "companyName", label: words.companyName, type: "text", autoComplete: "organization" },
    { name: "email", label: words.email, type: "email", autoComplete: "email" },
    { name: "phone", label: words.phone, type: "tel", autoComplete: "tel", inputMode: "tel", hint: words.phoneHint },
  ];

  return (
    <div
      className="bg-brand-navy"
      style={{
        backgroundImage:
          "radial-gradient(ellipse at 100% 0%, rgb(1 135 206 / 0.5), transparent 50%), radial-gradient(circle at 0% 100%, rgb(221 124 2 / 0.25), transparent 40%)",
      }}
    >
      <div className="page-width grid gap-10 py-12 lg:grid-cols-[1fr_1fr] lg:items-start lg:py-16">
        <div className="flex flex-col gap-8 text-surface">
          <div className="flex flex-col gap-4">
            <p className="eyebrow text-brand-orange">{t.footer.sellers}</p>
            <h1 className="text-4xl font-bold leading-tight sm:text-5xl">{words.title}</h1>
            <p className="max-w-lg text-lg leading-relaxed text-surface/85">{words.lead}</p>
          </div>
          <section aria-labelledby="etapes" className="flex flex-col gap-5">
            <h2 id="etapes" className="text-xl font-bold">
              {words.stepsTitle}
            </h2>
            <ol className="flex flex-col gap-4">
              {words.steps.map((step, index) => (
                <li key={step.title} className="flex gap-4">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-orange font-display text-sm font-bold text-brand-navy">
                    {index + 1}
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <h3 className="font-bold">{step.title}</h3>
                    <p className="text-sm leading-relaxed text-surface/80">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="rounded-3xl bg-surface p-6 shadow-card sm:p-8">
          <ActionForm
            action={submitSellerApplicationAction}
            fields={fields}
            submitLabel={words.submit}
            words={t.common}
            tone="accent"
            doneTitle={words.doneTitle}
          />
        </div>
      </div>
    </div>
  );
}
