"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { currentBrandName } from "@/core/settings/platform-identity";
import { getEnv } from "@/core/config/env";
import { createMailTransport } from "@/core/mail/mail-transport";
import { parseInput } from "@/core/validation/parse-input";
import {
  beginSecondFactorEnrollment,
  changePassword,
  confirmSecondFactorEnrollment,
  requestPasswordReset,
  resetPassword,
  revokeOtherSessions,
  signIn,
  signOut,
  verifySecondFactor,
} from "@/modules/identity";
import { fill, getChosenLocale, getI18n, getLocale, writeLocaleCookie } from "@/app/_i18n/locale";
import { type FormState, toFormError as toLocalizedFormError } from "./form-state";
import {
  SECOND_FACTOR_ENROLLMENT_PATH,
  SECOND_FACTOR_PATH,
  SIGN_IN_PATH,
  clearSessionCookie,
  clientIp,
  getPrincipal,
  readSessionToken,
  setSessionCookie,
} from "./session";

/**
 * Server actions of authentication. Each one validates its input, calls the
 * identity module and returns a state the form can show. A redirect is issued
 * outside the try block: it is not an error.
 */

const HOME = { CUSTOMER: "/compte", SELLER: "/vendeur", ADMIN: "/admin" } as const;

const text = (formData: FormData, name: string): unknown => formData.get(name) ?? "";

/** The error, in the language of the page. */
const toFormError = async (error: unknown): Promise<FormState> => toLocalizedFormError(error, await getLocale());

async function secondFactorDependencies() {
  return { encryptionKey: getEnv().AUTH_ENCRYPTION_KEY, issuer: await currentBrandName() };
}

const signInSchema = z.object({
  email: z.string().trim().min(1, "L’adresse e-mail est obligatoire.").max(320, "Adresse e-mail trop longue."),
  password: z.string().min(1, "Le mot de passe est obligatoire.").max(1024, "Mot de passe trop long."),
});

export async function signInAction(_previous: FormState, formData: FormData): Promise<FormState> {
  let destination: string;
  try {
    const input = parseInput(signInSchema, { email: text(formData, "email"), password: text(formData, "password") });
    const previousToken = await readSessionToken();
    const chosen = await getChosenLocale();
    const session = await signIn({ ...input, ip: await clientIp(), locale: chosen ?? undefined });
    // A browser holds one session: the one it had before, if any, ends here.
    await signOut(previousToken);
    await setSessionCookie(session);
    // A browser that never chose a language takes the one of the account.
    if (!chosen && session.locale) await writeLocaleCookie(session.locale);
    destination =
      session.next === "second_factor"
        ? SECOND_FACTOR_PATH
        : session.next === "second_factor_enrollment"
          ? SECOND_FACTOR_ENROLLMENT_PATH
          : HOME[session.role];
  } catch (error) {
    return toFormError(error);
  }
  redirect(destination);
}

/** Ends the session of this browser, in the database first, then in the browser. */
export async function signOutAction(): Promise<void> {
  await signOut(await readSessionToken());
  await clearSessionCookie();
  redirect(SIGN_IN_PATH);
}

/** "Sign out everywhere else": ends the other sessions of the account. */
export async function signOutElsewhereAction(): Promise<FormState> {
  try {
    const ended = await revokeOtherSessions(await getPrincipal());
    const { t } = await getI18n();
    return {
      status: "done",
      message: ended === 0 ? t.security.noOtherSessions : fill(t.security.otherSessionsClosed, { count: ended }),
    };
  } catch (error) {
    return toFormError(error);
  }
}

const codeSchema = z.object({
  code: z.string().trim().min(1, "Le code est obligatoire.").max(64, "Code trop long."),
});

export async function verifySecondFactorAction(_previous: FormState, formData: FormData): Promise<FormState> {
  try {
    const { code } = parseInput(codeSchema, { code: text(formData, "code") });
    await verifySecondFactor(await getPrincipal(), code, await secondFactorDependencies());
  } catch (error) {
    return toFormError(error);
  }
  redirect(HOME.ADMIN);
}

export type EnrollmentState =
  | { step: "start"; error?: string }
  | { step: "confirm"; secret: string; uri: string; error?: string }
  | { step: "done"; recoveryCodes: string[] };

/** Step 1: creates the secret to enter in the authenticator app. */
export async function beginEnrollmentAction(): Promise<EnrollmentState> {
  try {
    const { secret, uri } = await beginSecondFactorEnrollment(await getPrincipal(), await secondFactorDependencies());
    return { step: "confirm", secret, uri };
  } catch (error) {
    const failure = await toFormError(error);
    return { step: "start", error: failure.status === "error" ? failure.message : undefined };
  }
}

/** Step 2: a code of the app activates the factor and returns the recovery codes, once. */
export async function confirmEnrollmentAction(previous: EnrollmentState, formData: FormData): Promise<EnrollmentState> {
  if (previous.step !== "confirm") return previous;
  try {
    const { code } = parseInput(codeSchema, { code: text(formData, "code") });
    const { recoveryCodes } = await confirmSecondFactorEnrollment(await getPrincipal(), code, await secondFactorDependencies());
    return { step: "done", recoveryCodes };
  } catch (error) {
    const failure = await toFormError(error);
    const fieldError = failure.status === "error" ? failure.fieldErrors.code?.join(" ") : undefined;
    return { ...previous, error: fieldError ?? (failure.status === "error" ? failure.message : undefined) };
  }
}

const emailSchema = z.object({
  email: z.string().trim().min(1, "L’adresse e-mail est obligatoire.").max(320, "Adresse e-mail trop longue."),
});

export async function requestPasswordResetAction(_previous: FormState, formData: FormData): Promise<FormState> {
  try {
    const { email } = parseInput(emailSchema, { email: text(formData, "email") });
    const env = getEnv();
    await requestPasswordReset(
      { email, ip: await clientIp() },
      // The address of the site comes from the configuration, never from the request.
      // The message leaves once the answer is given: the answer takes the same time for every address.
      { mail: createMailTransport(env), baseUrl: env.APP_URL ?? "http://localhost:3000", defer: after },
    );
    // The same answer whether an account exists or not.
    return { status: "done", message: (await getI18n()).t.auth.resetLinkSent };
  } catch (error) {
    return toFormError(error);
  }
}

const newPasswordSchema = z
  .object({
    newPassword: z.string().min(1, "Le nouveau mot de passe est obligatoire.").max(1024, "Mot de passe trop long."),
    confirmation: z.string().max(1024),
  })
  .refine((value) => value.newPassword === value.confirmation, {
    path: ["confirmation"],
    message: "Les deux saisies ne sont pas identiques.",
  });

/** Bound to the token of the page: `resetPasswordAction.bind(null, token)`. */
export async function resetPasswordAction(token: string, _previous: FormState, formData: FormData): Promise<FormState> {
  try {
    const { newPassword } = parseInput(newPasswordSchema, {
      newPassword: text(formData, "newPassword"),
      confirmation: text(formData, "confirmation"),
    });
    await resetPassword({ token, newPassword });
  } catch (error) {
    return toFormError(error);
  }
  redirect(`${SIGN_IN_PATH}?motif=mot-de-passe-modifie`);
}

const changePasswordSchema = newPasswordSchema.and(
  z.object({ currentPassword: z.string().min(1, "Le mot de passe actuel est obligatoire.").max(1024) }),
);

export async function changePasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  try {
    const input = parseInput(changePasswordSchema, {
      currentPassword: text(formData, "currentPassword"),
      newPassword: text(formData, "newPassword"),
      confirmation: text(formData, "confirmation"),
    });
    await changePassword(await getPrincipal(), input);
    return { status: "done", message: (await getI18n()).t.security.passwordChanged };
  } catch (error) {
    return toFormError(error);
  }
}
