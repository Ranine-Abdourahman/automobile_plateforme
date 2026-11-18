import type { Metadata } from "next";
import type { ReactNode } from "react";
import { brand } from "@/core/config/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: brand.name,
  // Nothing public exists yet: indexing opens with the public catalogue (lot 12).
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="bg-surface text-brand-navy antialiased">{children}</body>
    </html>
  );
}
