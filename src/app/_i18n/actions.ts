"use server";

import { revalidatePath } from "next/cache";
import { getPrincipal } from "@/app/_auth/session";
import { rememberAccountLocale } from "@/modules/identity";
import { isLocale, writeLocaleCookie } from "./locale";

/**
 * Remembers the language chosen in the header: on this browser, and on the
 * account when someone is signed in, so that the e-mails we send it are in
 * that language. An unknown value changes nothing.
 */
export async function setLocaleAction(formData: FormData): Promise<void> {
  const locale = formData.get("locale");
  if (!isLocale(locale)) return;

  await writeLocaleCookie(locale);
  await rememberAccountLocale(await getPrincipal(), locale);
  revalidatePath("/", "layout");
}
