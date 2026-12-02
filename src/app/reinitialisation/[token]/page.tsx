import type { Metadata } from "next";
import Link from "next/link";
import { resetPasswordAction } from "@/app/_auth/actions";
import { getI18n } from "@/app/_i18n/locale";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { AuthShell } from "@/app/_ui/auth-shell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: t.auth.resetTitle,
    // The address of this page carries a secret: it must not leak to another site.
    referrer: "no-referrer",
  };
}

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t } = await getI18n();
  const words = t.auth;
  const fields: FormField[] = [
    { name: "newPassword", label: words.newPassword, type: "password", autoComplete: "new-password", hint: words.newPasswordHint },
    { name: "confirmation", label: words.confirmPassword, type: "password", autoComplete: "new-password" },
  ];

  return (
    <AuthShell title={words.resetTitle}>
      <p className="text-sm leading-relaxed text-ink-soft">{words.resetBody}</p>
      <ActionForm
        action={resetPasswordAction.bind(null, token)}
        fields={fields}
        submitLabel={words.save}
        words={{ errorPrefix: t.common.errorPrefix, pending: t.common.pending }}
      />
      <p className="text-sm">
        <Link href="/mot-de-passe-oublie" className="text-link">
          {words.requestNewLink}
        </Link>
      </p>
    </AuthShell>
  );
}
