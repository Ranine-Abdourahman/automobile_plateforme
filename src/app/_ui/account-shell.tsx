import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/app/_auth/actions";
import { brand } from "@/core/config/brand";

/** Plain frame of the private spaces. Navigation and visual system arrive with lot 05. */
export function AccountShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center bg-surface-muted px-4 py-12">
      <div className="flex w-full max-w-2xl flex-col gap-6 rounded bg-surface p-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium">{brand.name}</p>
          <nav aria-label="Compte" className="flex items-center gap-4 text-sm">
            <Link href="/securite" className="underline">
              Sécurité du compte
            </Link>
            <form action={signOutAction}>
              <button type="submit" className="underline">
                Se déconnecter
              </button>
            </form>
          </nav>
        </header>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {children}
      </div>
    </main>
  );
}
