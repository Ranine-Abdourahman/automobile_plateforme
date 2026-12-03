"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, toFormError } from "@/app/_auth/form-state";
import { clientIp, getPrincipal, readSessionToken, setSessionCookie } from "@/app/_auth/session";
import { getChosenLocale, getI18n } from "@/app/_i18n/locale";
import {
  addCustomerMessage,
  createCustomerRequest,
  requestCustomerEmailCode,
  requestQuoteChange,
  signUpCustomer,
  updateCustomerProfile,
  verifyCustomerEmail,
} from "@/modules/customers";
import { signOut } from "@/modules/identity";
import { acceptQuote, declarePayment } from "@/modules/sales";

/**
 * Actions of the customer space (lots 13 and 14). Each one reads the account
 * from the session only; the modules check it again, and a resource of
 * another customer does not exist for the caller.
 */

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

export async function signUpAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale } = await getI18n();
  try {
    const previousToken = await readSessionToken();
    const session = await signUpCustomer({
      email: text(formData, "email"),
      fullName: text(formData, "fullName"),
      phone: text(formData, "phone"),
      password: text(formData, "password"),
      confirmation: text(formData, "confirmation"),
      locale: (await getChosenLocale()) ?? locale,
      ip: await clientIp(),
    });
    // A browser holds one session: the one it had before, if any, ends here.
    await signOut(previousToken);
    await setSessionCookie(session);
  } catch (error) {
    return toFormError(error, locale);
  }
  redirect("/compte/verification");
}

export async function verifyEmailAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale } = await getI18n();
  try {
    await verifyCustomerEmail(await getPrincipal(), { code: text(formData, "code") });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/compte", "layout");
  redirect("/compte");
}

export async function resendCodeAction(): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await requestCustomerEmailCode(await getPrincipal());
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/compte/verification");
  return { status: "done", message: t.signup.resent };
}

/** A request from the page of a vehicle; the customer is then taken to it. */
export async function createRequestAction(vehicleReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale } = await getI18n();
  let reference: string;
  try {
    ({ reference } = await createCustomerRequest(await getPrincipal(), {
      vehicleReference,
      kind: text(formData, "kind"),
      message: text(formData, "message"),
      preferredSlots: text(formData, "preferredSlots"),
    }));
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/compte", "layout");
  redirect(`/compte/demandes/${reference}`);
}

export async function sendMessageAction(reference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await addCustomerMessage(await getPrincipal(), reference, { message: text(formData, "message") });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/compte/demandes/${reference}`);
  return { status: "done", message: t.requests.sent };
}

export async function requestChangeAction(reference: string, versionId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await requestQuoteChange(await getPrincipal(), reference, { versionId, message: text(formData, "message") });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath(`/compte/demandes/${reference}`);
  return { status: "done", message: t.quotes.changeSent };
}

/** Accepts a version: the order is created and the customer is taken to it. */
export async function acceptQuoteAction(reference: string, versionId: string): Promise<FormState> {
  const { locale } = await getI18n();
  let orderReference: string;
  try {
    ({ orderReference } = await acceptQuote(await getPrincipal(), { requestReference: reference, versionId }));
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/compte", "layout");
  // The vehicle is now reserved: the catalogue shows it.
  revalidatePath("/vehicules", "layout");
  redirect(`/compte/commandes/${orderReference}`);
}

/** Declares the payment of an order; the amount is its total, never typed (lot 15). */
export async function declarePaymentAction(orderReference: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    const file = formData.get("proof");
    const proof = file instanceof File && file.size > 0 ? { originalName: file.name, data: Buffer.from(await file.arrayBuffer()) } : null;
    await declarePayment(await getPrincipal(), orderReference, {
      methodCode: text(formData, "methodCode"),
      externalReference: text(formData, "externalReference"),
      proof,
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/compte", "layout");
  return { status: "done", message: t.payments.declared };
}

export async function updateProfileAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const { locale, t } = await getI18n();
  try {
    await updateCustomerProfile(await getPrincipal(), {
      fullName: text(formData, "fullName"),
      phone: text(formData, "phone"),
      billingName: text(formData, "billingName"),
      billingAddress: text(formData, "billingAddress"),
      billingCity: text(formData, "billingCity"),
      billingCountryCode: text(formData, "billingCountryCode"),
      deliveryAddress: text(formData, "deliveryAddress"),
      deliveryCity: text(formData, "deliveryCity"),
      deliveryCountryCode: text(formData, "deliveryCountryCode"),
    });
  } catch (error) {
    return toFormError(error, locale);
  }
  revalidatePath("/compte/profil");
  return { status: "done", message: t.profile.saved };
}
