import type { ReactNode } from "react";
import { requireCustomer } from "@/app/_auth/session";

/**
 * The gate of the customer space, checked before the page starts streaming so
 * that a visitor or another role gets a real redirect or 404. Each page checks
 * again: a layout does not run on every navigation.
 */
export default async function CustomerLayout({ children }: { children: ReactNode }) {
  await requireCustomer();
  return children;
}
