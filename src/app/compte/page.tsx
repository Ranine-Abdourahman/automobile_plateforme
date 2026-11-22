import type { Metadata } from "next";
import { requireCustomer } from "@/app/_auth/session";
import { AccountShell } from "@/app/_ui/account-shell";

export const metadata: Metadata = { title: "Mon compte" };

export default async function CustomerHomePage() {
  await requireCustomer();

  return (
    <AccountShell title="Mon compte">
      <p className="text-base">Vous êtes connecté à votre espace client.</p>
      <p className="text-sm">
        Les demandes, les commandes, les paiements et le suivi de livraison apparaîtront ici lorsque ces fonctions
        seront ouvertes.
      </p>
    </AccountShell>
  );
}
