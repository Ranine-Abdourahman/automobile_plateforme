import type { Metadata } from "next";
import { requireAdministrator } from "@/app/_auth/session";
import { AccountShell } from "@/app/_ui/account-shell";

export const metadata: Metadata = { title: "Administration" };

export default async function AdminHomePage() {
  await requireAdministrator();

  return (
    <AccountShell title="Administration">
      <p className="text-base">Vous êtes connecté à l’administration, avec la double authentification.</p>
      <p className="text-sm">
        Les files de travail (candidatures, dossiers, annonces, paiements, livraisons, réclamations, reversements)
        apparaîtront ici lorsque ces fonctions seront ouvertes.
      </p>
    </AccountShell>
  );
}
