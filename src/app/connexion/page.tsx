import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signInAction } from "@/app/_auth/actions";
import { getPrincipal, homeOfPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { AuthShell } from "@/app/_ui/auth-shell";
import { Icon } from "@/app/_ui/icons";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.signInTitle };
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ motif?: string | string[] }> }) {
  const principal = await getPrincipal();
  if (principal.kind !== "anonymous" && principal.kind !== "seller_onboarding") {
    redirect(homeOfPrincipal(principal));
  }
  const { t } = await getI18n();
  const words = t.auth;
  const fields: FormField[] = [
    { name: "email", label: words.email, type: "email", autoComplete: "username" },
    { name: "password", label: words.password, type: "password", autoComplete: "current-password" },
  ];
  const notices: Record<string, string> = { "mot-de-passe-modifie": words.passwordChangedNotice };

  const { motif } = await searchParams;
  // `motif` comes from the address bar: only a key that is really in the table is looked up.
  const notice = typeof motif === "string" && Object.hasOwn(notices, motif) ? notices[motif] : undefined;

  return (
    <AuthShell title={words.signInTitle}>
      {notice && (
        <p role="status" className="flex items-start gap-2.5 rounded-xl border border-brand-blue bg-brand-blue-tint p-3 text-sm font-semibold">
          <Icon name="check" className="mt-0.5 size-4" />
          {notice}
        </p>
      )}
      <ActionForm action={signInAction} fields={fields} submitLabel={words.signInSubmit} words={{ errorPrefix: t.common.errorPrefix, pending: t.common.pending }} />
      <p className="text-sm">
        <Link href="/mot-de-passe-oublie" className="text-link">
          {words.forgotten}
        </Link>
      </p>
      <p className="text-sm">
        {t.signup.noAccount}{" "}
        <Link href="/inscription" className="text-link">
          {t.signup.create}
        </Link>
      </p>
    </AuthShell>
  );
}
