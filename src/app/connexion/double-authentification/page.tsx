import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/_auth/actions";
import { SECOND_FACTOR_PATH, requireAccount } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AuthShell } from "@/app/_ui/auth-shell";
import { Enrollment } from "./enrollment";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.enrollTitle };
}

export default async function SecondFactorEnrollmentPage() {
  const principal = await requireAccount();
  if (principal.kind !== "admin") notFound();
  if (principal.secondFactor === "required") redirect(SECOND_FACTOR_PATH);
  // Once verified, the page stays reachable in this request only to show the recovery codes.

  const { t } = await getI18n();

  return (
    <AuthShell title={t.auth.enrollTitle}>
      <Enrollment words={{ ...t.auth.enroll, errorPrefix: t.common.errorPrefix, pending: t.common.pending }} />
      <form action={signOutAction}>
        <button type="submit" className="text-link text-sm">
          {t.nav.signOut}
        </button>
      </form>
    </AuthShell>
  );
}
