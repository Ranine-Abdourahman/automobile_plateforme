import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getPrincipal, homeOfPrincipal } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { AuthShell } from "@/app/_ui/auth-shell";
import { signUpAction } from "../compte/actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.signup.title, description: t.signup.lead };
}

/** Creation of a customer account (lot 13, CLI-05). The address is then proven by a code. */
export default async function SignUpPage() {
  const principal = await getPrincipal();
  if (principal.kind !== "anonymous" && principal.kind !== "seller_onboarding") redirect(homeOfPrincipal(principal));
  const { t } = await getI18n();
  const words = t.signup;
  const fields: FormField[] = [
    { name: "fullName", label: words.fullName, type: "text", autoComplete: "name" },
    { name: "email", label: words.email, type: "email", autoComplete: "email" },
    { name: "phone", label: words.phone, type: "tel", autoComplete: "tel", hint: words.phoneHint, inputMode: "tel" },
    { name: "password", label: words.password, type: "password", autoComplete: "new-password", hint: words.passwordHint },
    { name: "confirmation", label: words.confirmation, type: "password", autoComplete: "new-password" },
  ];

  return (
    <AuthShell title={words.title}>
      <p className="text-ink-soft">{words.lead}</p>
      <ActionForm action={signUpAction} fields={fields} submitLabel={words.submit} words={{ errorPrefix: t.common.errorPrefix, pending: t.common.pending }} />
      <p className="text-sm">
        {words.haveAccount}{" "}
        <Link href="/connexion" className="text-link">
          {words.signIn}
        </Link>
      </p>
    </AuthShell>
  );
}
