import type { Metadata } from "next";
import Link from "next/link";
import { requestPasswordResetAction } from "@/app/_auth/actions";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { AuthShell } from "@/app/_ui/auth-shell";

export const metadata: Metadata = { title: "Mot de passe oublié" };

const FIELDS: FormField[] = [{ name: "email", label: "Adresse e-mail du compte", type: "email", autoComplete: "username" }];

export default function ForgottenPasswordPage() {
  return (
    <AuthShell title="Mot de passe oublié">
      <p className="text-sm">
        Indiquez l’adresse de votre compte. Si elle est connue, vous recevrez un lien valable trente minutes pour
        choisir un nouveau mot de passe.
      </p>
      <ActionForm action={requestPasswordResetAction} fields={FIELDS} submitLabel="Recevoir le lien" />
      <p className="text-sm">
        <Link href="/connexion" className="underline">
          Retour à la connexion
        </Link>
      </p>
    </AuthShell>
  );
}
