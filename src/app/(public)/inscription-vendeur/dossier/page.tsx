import type { Metadata } from "next";
import Link from "next/link";
import { getOnboardingPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { getOnboardingRegistration } from "@/modules/admissions";
import { leaveOnboardingAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.onboarding.dossierTitle, robots: { index: false, follow: false } };
}

/**
 * The registration reached by the restricted session (lot 08). Which
 * application it is comes from the session, never from the address: changing
 * the URL reaches nothing else. The complete form is lot 09.
 */
export default async function OnboardingDossierPage() {
  const { t } = await getI18n();
  const words = t.onboarding;
  const principal = await getOnboardingPrincipal();

  if (principal.kind !== "seller_onboarding") {
    return (
      <section className="page-width flex justify-center py-12 sm:py-16">
        <div className="card flex w-full max-w-xl flex-col gap-5 p-6 sm:p-8">
          <h1 className="text-3xl font-bold">{words.dossierTitle}</h1>
          <p className="leading-relaxed text-ink-soft">{words.sessionEnded}</p>
          <Link href="/contact" className="btn btn-primary self-start">
            {words.contactUs}
          </Link>
        </div>
      </section>
    );
  }

  const registration = await getOnboardingRegistration(principal);
  const status = t.seller.status[registration.status];

  return (
    <section className="page-width flex justify-center py-12 sm:py-16">
      <div className="card flex w-full max-w-2xl flex-col gap-6 p-6 shadow-card sm:p-8">
        <div className="flex flex-col gap-2">
          <p className="eyebrow text-brand-blue-ink">
            {words.company} · {registration.companyName}
          </p>
          <h1 className="text-3xl font-bold">{words.dossierTitle}</h1>
          <p className="leading-relaxed text-ink-soft">{words.dossierLead}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-4">
          <span className="text-sm font-semibold text-ink-soft">{words.status}</span>
          <Badge tone="orange">{status.label}</Badge>
          <span className="w-full text-sm">{status.explanation}</span>
        </div>
        <p className="flex items-start gap-2 rounded-xl bg-surface-muted p-4 text-sm leading-relaxed">
          <Icon name="file" className="mt-0.5 size-4" />
          {words.dossierComing}
        </p>
        <form action={leaveOnboardingAction}>
          <button type="submit" className="btn btn-secondary">
            {words.leave}
          </button>
        </form>
      </div>
    </section>
  );
}
