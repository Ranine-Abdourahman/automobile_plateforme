import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { signOutAction, verifySecondFactorAction } from "@/app/_auth/actions";
import { SECOND_FACTOR_ENROLLMENT_PATH, requireAccount } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { AuthShell } from "@/app/_ui/auth-shell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.secondFactorTitle };
}

export default async function SecondFactorPage() {
  const principal = await requireAccount();
  if (principal.kind !== "admin") notFound();
  if (principal.secondFactor === "verified") redirect("/admin");
  if (principal.secondFactor === "not_enrolled") redirect(SECOND_FACTOR_ENROLLMENT_PATH);

  const { t } = await getI18n();
  const words = t.auth;
  const fields: FormField[] = [
    { name: "code", label: words.code, type: "text", autoComplete: "one-time-code", inputMode: "numeric", hint: words.codeHint },
  ];

  return (
    <AuthShell title={words.secondFactorTitle}>
      <p className="text-sm leading-relaxed text-ink-soft">{words.secondFactorBody}</p>
      <ActionForm
        action={verifySecondFactorAction}
        fields={fields}
        submitLabel={words.validate}
        words={{ errorPrefix: t.common.errorPrefix, pending: t.common.pending }}
      />
      <form action={signOutAction}>
        <button type="submit" className="text-link text-sm">
          {t.nav.signOut}
        </button>
      </form>
    </AuthShell>
  );
}
