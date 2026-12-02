import type { Metadata } from "next";
import Link from "next/link";
import { DossierView } from "@/app/_dossier/dossier-view";
import { getOnboardingPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { getOnboardingRegistration } from "@/modules/admissions";
import { leaveOnboardingAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.onboarding.dossierTitle, robots: { index: false, follow: false } };
}

/**
 * The registration reached by the restricted session (lots 08 and 09). Which
 * application it is comes from the session, never from the address: changing
 * the URL reaches nothing else.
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
          <div className="flex flex-wrap gap-3">
            <Link href="/connexion" className="btn btn-primary">
              {t.nav.signIn}
            </Link>
            <Link href="/contact" className="btn btn-secondary">
              {words.contactUs}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const registration = await getOnboardingRegistration(principal);

  return (
    <section className="page-width flex flex-col gap-6 py-10 sm:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-2xl flex-col gap-2">
          <p className="eyebrow text-brand-blue-ink">
            {words.company} · {registration.companyName}
          </p>
          <h1 className="text-3xl font-bold">{t.dossier.title}</h1>
          <p className="leading-relaxed text-ink-soft">
            {["REGISTRATION_IN_PROGRESS", "CHANGES_REQUESTED"].includes(registration.status) ? t.dossier.lead : t.dossier.readOnlyLead}
          </p>
        </div>
        <form action={leaveOnboardingAction}>
          <button type="submit" className="btn btn-secondary">
            {words.leave}
          </button>
        </form>
      </div>
      <DossierView principal={principal} />
    </section>
  );
}
