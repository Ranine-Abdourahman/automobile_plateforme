import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/_auth/actions";
import { SECOND_FACTOR_PATH, requireAccount } from "@/app/_auth/session";
import { AuthShell } from "@/app/_ui/auth-shell";
import { Enrollment } from "./enrollment";

export const metadata: Metadata = { title: "Configurer la double authentification" };

export default async function SecondFactorEnrollmentPage() {
  const principal = await requireAccount();
  if (principal.kind !== "admin") notFound();
  if (principal.secondFactor === "required") redirect(SECOND_FACTOR_PATH);
  // Once verified, the page stays reachable in this request only to show the recovery codes.

  return (
    <AuthShell title="Configurer la double authentification">
      <Enrollment />
      <form action={signOutAction}>
        <button type="submit" className="text-sm underline">
          Se déconnecter
        </button>
      </form>
    </AuthShell>
  );
}
