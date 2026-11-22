import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signInAction } from "@/app/_auth/actions";
import { getPrincipal, homeOfPrincipal } from "@/app/_auth/session";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { AuthShell } from "@/app/_ui/auth-shell";

export const metadata: Metadata = { title: "Connexion" };

const FIELDS: FormField[] = [
  { name: "email", label: "Adresse e-mail", type: "email", autoComplete: "username" },
  { name: "password", label: "Mot de passe", type: "password", autoComplete: "current-password" },
];

const NOTICES: Record<string, string> = {
  "mot-de-passe-modifie": "Votre mot de passe a été modifié. Vous pouvez vous connecter.",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ motif?: string | string[] }> }) {
  const principal = await getPrincipal();
  if (principal.kind !== "anonymous" && principal.kind !== "seller_onboarding") {
    redirect(homeOfPrincipal(principal));
  }
  const { motif } = await searchParams;
  // `motif` comes from the address bar: only a key that is really in the table is looked up.
  const notice = typeof motif === "string" && Object.hasOwn(NOTICES, motif) ? NOTICES[motif] : undefined;

  return (
    <AuthShell title="Connexion">
      {notice && (
        <p role="status" className="rounded border border-brand-navy p-3 text-sm font-medium">
          {notice}
        </p>
      )}
      <ActionForm action={signInAction} fields={FIELDS} submitLabel="Se connecter" />
      <p className="text-sm">
        <Link href="/mot-de-passe-oublie" className="underline">
          Mot de passe oublié ?
        </Link>
      </p>
    </AuthShell>
  );
}
