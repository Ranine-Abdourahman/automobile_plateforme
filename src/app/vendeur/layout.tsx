import type { ReactNode } from "react";
import { requireSeller } from "@/app/_auth/session";

/**
 * The gate of the seller space, in any state of the seller account, checked
 * before the page starts streaming so that a visitor or another role gets a
 * real redirect or 404. Each page checks again, and asks the matrix for what
 * the state of the account allows.
 */
export default async function SellerLayout({ children }: { children: ReactNode }) {
  await requireSeller();
  return children;
}
