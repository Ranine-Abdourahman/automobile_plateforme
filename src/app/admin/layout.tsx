import type { ReactNode } from "react";
import { requireAdministrator } from "@/app/_auth/session";

/**
 * The gate of the administration, checked before the page starts streaming so
 * that a visitor, another role or an administrator without the second factor
 * gets a real redirect or 404. Each page checks again: a layout does not run
 * on every navigation.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdministrator();
  return children;
}
