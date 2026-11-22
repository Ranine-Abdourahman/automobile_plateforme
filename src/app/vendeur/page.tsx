import type { Metadata } from "next";
import { requireSeller } from "@/app/_auth/session";
import { AccountShell } from "@/app/_ui/account-shell";
import { type SellerPrincipal, sellerAccessFor } from "@/modules/identity";

export const metadata: Metadata = { title: "Espace vendeur" };

const STATUS: Record<SellerPrincipal["companyStatus"], { label: string; explanation: string }> = {
  REGISTRATION_IN_PROGRESS: {
    label: "Inscription en cours",
    explanation: "Complétez votre dossier puis soumettez-le. Vous ne pouvez pas encore publier ni vendre.",
  },
  PENDING_VALIDATION: {
    label: "En attente de validation",
    explanation:
      "Votre inscription est terminée. Votre compte est en attente de validation par notre équipe. Vous recevrez un e-mail dès son activation.",
  },
  CHANGES_REQUESTED: {
    label: "Corrections demandées",
    explanation: "Notre équipe attend des corrections sur votre dossier. Modifiez-le puis soumettez-le à nouveau.",
  },
  ACTIVE: {
    label: "Compte actif",
    explanation: "Vous pouvez gérer votre catalogue et vos ventes. Chaque annonce est examinée avant publication.",
  },
  SUSPENDED: {
    label: "Compte suspendu",
    explanation:
      "Vous pouvez consulter votre dossier, vos ventes passées, vos reversements et vos documents. Vous ne pouvez plus créer d’annonce ni de vente. Notre équipe termine vos commandes en cours.",
  },
  REJECTED: {
    label: "Dossier refusé",
    explanation: "Vous pouvez consulter votre dossier. Vous ne pouvez ni publier ni vendre.",
  },
};

const RIGHTS: Array<{ key: keyof ReturnType<typeof sellerAccessFor>; label: string }> = [
  { key: "viewDossier", label: "Consulter mon dossier" },
  { key: "editDossier", label: "Modifier mon dossier" },
  { key: "viewOperations", label: "Consulter mes annonces, ventes, reversements et documents" },
  { key: "publish", label: "Créer ou modifier une annonce" },
  { key: "sell", label: "Participer à une nouvelle vente" },
];

export default async function SellerHomePage() {
  const principal = await requireSeller();
  const status = STATUS[principal.companyStatus];
  const access = sellerAccessFor(principal.companyStatus);

  return (
    <AccountShell title="Espace vendeur">
      <p className="text-base">
        État du compte : <strong>{status.label}</strong>
      </p>
      <p className="text-sm">{status.explanation}</p>
      <section aria-labelledby="droits" className="flex flex-col gap-2">
        <h2 id="droits" className="text-lg font-semibold">
          Ce que vous pouvez faire
        </h2>
        <ul className="flex flex-col gap-1 text-sm">
          {RIGHTS.map((right) => (
            <li key={right.key}>
              {access[right.key] ? "Oui" : "Non"} — {right.label}
            </li>
          ))}
        </ul>
      </section>
    </AccountShell>
  );
}
