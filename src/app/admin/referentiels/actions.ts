"use server";

import { revalidatePath } from "next/cache";
import { getPrincipal } from "@/app/_auth/session";
import { setCategoryFieldActive, setCategoryOpen } from "@/modules/catalog";

/** Opens or closes a category. The module checks the administrator again. */
export async function setCategoryOpenAction(categoryId: string, open: boolean): Promise<void> {
  await setCategoryOpen(await getPrincipal(), categoryId, open);
  revalidatePath("/admin/referentiels");
}

/** Retires a field from a category's form, or restores it. Values already given are kept. */
export async function setFieldActiveAction(categoryId: string, attributeDefinitionId: string, active: boolean): Promise<void> {
  await setCategoryFieldActive(await getPrincipal(), categoryId, attributeDefinitionId, active);
  revalidatePath("/admin/referentiels");
}
