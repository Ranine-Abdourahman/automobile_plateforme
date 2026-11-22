import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { signOutAction, verifySecondFactorAction } from "@/app/_auth/actions";
import { SECOND_FACTOR_ENROLLMENT_PATH, requireAccount } from "@/app/_auth/session";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { AuthShell } from "@/app/_ui/auth-shell";

export const metadata: Metadata = { title: "Double authentification" };

const FIELDS: FormField[] = [
  {
    name: "code",
    label: "Code de vérification",
    type: "text",
    autoComplete: "one-time-code",
    inputMode: "numeric",
    hint: "Le code à six chiffres de votre application d’authentification, ou l’un de vos codes de secours.",
  },
];

export default async function SecondFactorPage() {
  const principal = await requireAccount();
  if (principal.kind !== "admin") notFound();
  if (principal.secondFactor === "verified") redirect("/admin");
  if (principal.secondFactor === "not_enrolled") redirect(SECOND_FACTOR_ENROLLMENT_PATH);

  return (
    <AuthShell title="Double authentification">
      <p className="text-sm">L’accès à l’administration demande un second code à chaque connexion.</p>
      <ActionForm action={verifySecondFactorAction} fields={FIELDS} submitLabel="Valider" />
      <form action={signOutAction}>
        <button type="submit" className="text-sm underline">
          Se déconnecter
        </button>
      </form>
    </AuthShell>
  );
}
