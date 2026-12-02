import type { Metadata } from "next";
import { DossierView } from "@/app/_dossier/dossier-view";
import { requireSeller } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.seller.nav.dossier };
}

/** The seller's own file, from the seller account: editable in registration or when corrections are asked. */
export default async function SellerDossierPage() {
  const principal = await requireSeller();
  const { t } = await getI18n();

  return (
    <AccountShell
      space="seller"
      active="dossier"
      title={t.seller.nav.dossier}
      lead={["REGISTRATION_IN_PROGRESS", "CHANGES_REQUESTED"].includes(principal.companyStatus) ? t.dossier.lead : t.dossier.readOnlyLead}
    >
      <DossierView principal={principal} />
    </AccountShell>
  );
}
