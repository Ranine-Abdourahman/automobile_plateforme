import type { Metadata } from "next";
import Link from "next/link";
import { requestPasswordResetAction } from "@/app/_auth/actions";
import { getI18n } from "@/app/_i18n/locale";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { AuthShell } from "@/app/_ui/auth-shell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.forgottenTitle };
}

export default async function ForgottenPasswordPage() {
  const { t } = await getI18n();
  const words = t.auth;
  const fields: FormField[] = [{ name: "email", label: words.accountEmail, type: "email", autoComplete: "username" }];

  return (
    <AuthShell title={words.forgottenTitle}>
      <p className="text-sm leading-relaxed text-ink-soft">{words.forgottenBody}</p>
      <ActionForm
        action={requestPasswordResetAction}
        fields={fields}
        submitLabel={words.forgottenSubmit}
        words={{ errorPrefix: t.common.errorPrefix, pending: t.common.pending }}
      />
      <p className="text-sm">
        <Link href="/connexion" className="text-link">
          {words.backToSignIn}
        </Link>
      </p>
    </AuthShell>
  );
}
