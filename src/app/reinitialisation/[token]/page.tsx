import type { Metadata } from "next";
import Link from "next/link";
import { resetPasswordAction } from "@/app/_auth/actions";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { AuthShell } from "@/app/_ui/auth-shell";

export const metadata: Metadata = {
  title: "Nouveau mot de passe",
  // The address of this page carries a secret: it must not leak to another site.
  referrer: "no-referrer",
};

const FIELDS: FormField[] = [
  {
    name: "newPassword",
    label: "Nouveau mot de passe",
    type: "password",
    autoComplete: "new-password",
    hint: "Au moins 12 caractères.",
  },
  { name: "confirmation", label: "Confirmez le mot de passe", type: "password", autoComplete: "new-password" },
];

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  return (
    <AuthShell title="Nouveau mot de passe">
      <p className="text-sm">Ce lien ne fonctionne qu’une fois. Toutes les sessions du compte seront fermées.</p>
      <ActionForm action={resetPasswordAction.bind(null, token)} fields={FIELDS} submitLabel="Enregistrer" />
      <p className="text-sm">
        <Link href="/mot-de-passe-oublie" className="underline">
          Demander un nouveau lien
        </Link>
      </p>
    </AuthShell>
  );
}
