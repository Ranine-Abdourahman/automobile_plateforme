import type { Metadata } from "next";
import Link from "next/link";
import { changePasswordAction, signOutElsewhereAction } from "@/app/_auth/actions";
import { homeOfPrincipal, requireVerifiedAccount } from "@/app/_auth/session";
import { AccountShell } from "@/app/_ui/account-shell";
import { ActionForm, type FormField } from "@/app/_ui/action-form";

export const metadata: Metadata = { title: "Sécurité du compte" };

const PASSWORD_FIELDS: FormField[] = [
  { name: "currentPassword", label: "Mot de passe actuel", type: "password", autoComplete: "current-password" },
  {
    name: "newPassword",
    label: "Nouveau mot de passe",
    type: "password",
    autoComplete: "new-password",
    hint: "Au moins 12 caractères.",
  },
  { name: "confirmation", label: "Confirmez le nouveau mot de passe", type: "password", autoComplete: "new-password" },
];

export default async function SecurityPage() {
  const principal = await requireVerifiedAccount();

  return (
    <AccountShell title="Sécurité du compte">
      <p className="text-sm">
        <Link href={homeOfPrincipal(principal)} className="underline">
          Retour à mon espace
        </Link>
      </p>

      <section aria-labelledby="mot-de-passe" className="flex flex-col gap-3">
        <h2 id="mot-de-passe" className="text-lg font-semibold">
          Changer de mot de passe
        </h2>
        <p className="text-sm">Les autres sessions de ce compte seront fermées.</p>
        <ActionForm action={changePasswordAction} fields={PASSWORD_FIELDS} submitLabel="Changer le mot de passe" />
      </section>

      <section aria-labelledby="sessions" className="flex flex-col gap-3">
        <h2 id="sessions" className="text-lg font-semibold">
          Autres appareils
        </h2>
        <p className="text-sm">Ferme toutes les sessions ouvertes ailleurs avec ce compte. Celle-ci reste ouverte.</p>
        <ActionForm action={signOutElsewhereAction} fields={[]} submitLabel="Fermer les autres sessions" />
      </section>
    </AccountShell>
  );
}
