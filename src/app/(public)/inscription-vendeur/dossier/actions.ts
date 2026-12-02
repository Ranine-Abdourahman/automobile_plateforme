"use server";

import { redirect } from "next/navigation";
import { clearOnboardingCookie, readOnboardingToken } from "@/app/_auth/session";
import { endOnboardingSession } from "@/modules/identity";

/** Ends the restricted registration session of this browser, in the database first. */
export async function leaveOnboardingAction(): Promise<void> {
  await endOnboardingSession(await readOnboardingToken());
  await clearOnboardingCookie();
  redirect("/");
}
