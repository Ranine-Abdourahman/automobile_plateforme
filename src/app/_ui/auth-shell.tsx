import type { ReactNode } from "react";
import { brand } from "@/core/config/brand";

/** Plain frame of the sign-in and account pages. The visual system arrives with lot 05. */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center bg-surface-muted px-4 py-12">
      <div className="flex w-full max-w-md flex-col gap-6 rounded bg-surface p-6">
        <p className="text-sm font-medium">{brand.name}</p>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {children}
      </div>
    </main>
  );
}
