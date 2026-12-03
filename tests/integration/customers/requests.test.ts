import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { BusinessRuleError, ConflictError, ForbiddenError, NotFoundError, TooManyRequestsError, ValidationError } from "@/core/errors/app-error";
import {
  addCustomerMessage,
  closeRequest,
  createCustomerRequest,
  getCustomerAccount,
  getOwnRequest,
  getRequestForAdmin,
  listOwnRequests,
  listRequests,
  replyToRequest,
  requestCustomerEmailCode,
  requestQuoteChange,
  sendQuoteVersion,
  signUpCustomer,
  updateCustomerProfile,
  verifyCustomerEmail,
} from "@/modules/customers";
import { resolvePrincipal } from "@/modules/identity";
import { createVehicle } from "../fixtures";
import { admin, deliver, quoteInput, quoted, setUpSettings, verifiedCustomer } from "./helpers";

const db = getDb();
const SIGN_UP = { email: "Nouveau.Client@Example.test", fullName: "  Amina   Hassan ", password: "un mot de passe solide", confirmation: "un mot de passe solide", phone: "", locale: "fr", ip: null };

const codeOf = (text: string) => /(\d{6})/.exec(text)?.[1] ?? "";

beforeEach(setUpSettings);

describe("customer account (lot 13, CLI-05)", () => {
  it("creates a signed-in account whose address is proven by the code before any request", async () => {
    const session = await signUpCustomer(SIGN_UP);
    const principal = await resolvePrincipal(session.sessionToken);
    const vehicle = await createVehicle();

    expect(principal.kind).toBe("customer");
    expect((await getCustomerAccount(principal)).emailVerifiedAt).toBeNull();
    await expect(createCustomerRequest(principal, { vehicleReference: vehicle.vehicle.reference, kind: "INFORMATION", message: "Bonjour" })).rejects.toBeInstanceOf(ForbiddenError);

    const mail = (await deliver()).find((message) => message.to === "nouveau.client@example.test")!;
    const wrong = (await verifyCustomerEmail(principal, { code: "000000" }).catch((e: unknown) => e)) as ValidationError;
    await verifyCustomerEmail(principal, { code: codeOf(mail.text) });

    expect(mail.subject).toBe("Votre code de vérification");
    expect(wrong.fieldErrors.code?.[0]).toMatch(/Essais restants : 4\.|ne fonctionne plus/);
    const account = await getCustomerAccount(principal);
    expect(account.emailVerifiedAt).not.toBeNull();
    expect(account.fullName).toBe("Amina Hassan");
  });

  it("refuses a second account on the same address, and spaces the codes", async () => {
    const session = await signUpCustomer(SIGN_UP);
    await expect(signUpCustomer({ ...SIGN_UP, email: "nouveau.client@example.test" })).rejects.toBeInstanceOf(ConflictError);
    await expect(requestCustomerEmailCode(await resolvePrincipal(session.sessionToken))).rejects.toBeInstanceOf(TooManyRequestsError);
  });

  it("refuses sign-up while the code settings are not recorded", async () => {
    await db.platformSetting.deleteMany({ where: { key: { startsWith: "seller_onboarding." } } });
    await expect(signUpCustomer(SIGN_UP)).rejects.toBeInstanceOf(BusinessRuleError);
    expect(await db.user.count({ where: { email: "nouveau.client@example.test" } })).toBe(0);
  });

  it("keeps billing and delivery details, checked", async () => {
    const customer = await verifiedCustomer();
    const base = { fullName: "Amina Hassan", phone: "+253 77 12 34 56", billingName: "", billingAddress: "Rue 1", billingCity: "Djibouti", billingCountryCode: "DJ", deliveryAddress: "", deliveryCity: "", deliveryCountryCode: "" };

    const refused = (await updateCustomerProfile(customer, { ...base, billingCountryCode: "Djibouti" }).catch((e: unknown) => e)) as ValidationError;
    await updateCustomerProfile(customer, base);

    expect(Object.keys(refused.fieldErrors)).toEqual(["billingCountryCode"]);
    expect(await getCustomerAccount(customer)).toMatchObject({ phone: "+25377123456", customerProfile: { billingCity: "Djibouti", billingCountryCode: "DJ" } });
  });
});

describe("requests about a vehicle (lot 13, CLI-06, COM-03)", () => {
  it("records a request without holding the vehicle, and tells the team", async () => {
    const [customer, team] = [await verifiedCustomer(), await admin()];
    const vehicle = await createVehicle();

    const { reference } = await createCustomerRequest(customer, { vehicleReference: vehicle.vehicle.reference, kind: "INFORMATION", message: "Le véhicule a-t-il des factures d’entretien ?" });
    const mails = await deliver();

    expect((await db.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } })).commercialStatus).toBe("AVAILABLE");
    expect((await listRequests(team)).map((item) => item.reference)).toContain(reference);
    expect(await db.notification.count({ where: { type: "customers.request.received" } })).toBeGreaterThan(0);
    expect(mails.some((mail) => mail.subject === `Demande ${reference} reçue`)).toBe(true);
    expect((await getOwnRequest(customer, reference)).messages).toHaveLength(1);
  });

  it("asks a visit request for the customer's availability", async () => {
    const customer = await verifiedCustomer();
    const vehicle = await createVehicle();
    const refused = (await createCustomerRequest(customer, { vehicleReference: vehicle.vehicle.reference, kind: "VISIT", message: "Je voudrais l’essayer." }).catch((e: unknown) => e)) as ValidationError;
    const { reference } = await createCustomerRequest(customer, { vehicleReference: vehicle.vehicle.reference, kind: "VISIT", message: "Je voudrais l’essayer.", preferredSlots: "Samedi matin" });

    expect(Object.keys(refused.fieldErrors)).toEqual(["preferredSlots"]);
    expect((await getOwnRequest(customer, reference)).preferredSlots).toBe("Samedi matin");
  });

  it("refuses a vehicle that is not public, and keeps each customer to their own requests", async () => {
    const [customer, other] = [await verifiedCustomer(), await verifiedCustomer()];
    const hidden = await createVehicle({ vehicle: { publicationStatus: "HIDDEN" } });
    const vehicle = await createVehicle();
    const { reference } = await createCustomerRequest(customer, { vehicleReference: vehicle.vehicle.reference, kind: "QUOTE", message: "Prix ?" });

    await expect(createCustomerRequest(customer, { vehicleReference: hidden.vehicle.reference, kind: "QUOTE", message: "Prix ?" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(getOwnRequest(other, reference)).rejects.toBeInstanceOf(NotFoundError);
    await expect(addCustomerMessage(other, reference, { message: "Intrusion" })).rejects.toBeInstanceOf(NotFoundError);
    expect(await listOwnRequests(other)).toEqual([]);
    await expect(listRequests(customer)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("keeps the thread: answer of the team, message of the customer, closing", async () => {
    const [customer, team] = [await verifiedCustomer(), await admin()];
    const vehicle = await createVehicle();
    const { reference } = await createCustomerRequest(customer, { vehicleReference: vehicle.vehicle.reference, kind: "INFORMATION", message: "Question" });

    await replyToRequest(team, reference, { message: "Réponse de l’équipe" });
    expect((await getOwnRequest(customer, reference)).status).toBe("ANSWERED");
    await addCustomerMessage(customer, reference, { message: "Merci, encore une question" });
    expect((await getOwnRequest(customer, reference)).status).toBe("OPEN");
    await closeRequest(team, reference, { message: "Demande traitée." });

    const request = await getRequestForAdmin(team, reference);
    expect(request.status).toBe("CLOSED");
    expect(request.messages.map((message) => message.fromCustomer)).toEqual([true, false, true, false]);
    await expect(addCustomerMessage(customer, reference, { message: "Encore" })).rejects.toBeInstanceOf(BusinessRuleError);
  });
});

describe("quote versions (lot 13, COM-01, CLI-07)", () => {
  it("shows no final total while a fee is to be confirmed", async () => {
    const { customer, reference } = await quoted({ quote: { fees: [{ label: "Frais de dossier", amount: "10000" }, { label: "Livraison", amount: "" }] } });
    const version = (await getOwnRequest(customer, reference)).quote!.versions[0]!;

    expect(version.totals).toEqual({ vehicleNetMinor: 1_500_000n, knownFeesMinor: 10_000n, pendingFees: ["Livraison"], totalMinor: null });
  });

  it("keeps every version: a new one withdraws the one waiting, a change request declines it", async () => {
    const { customer, moderator, reference, versionId } = await quoted();

    await requestQuoteChange(customer, reference, { versionId, message: "Pouvez-vous inclure la livraison ?" });
    await sendQuoteVersion(moderator, reference, quoteInput({ price: "1450000", message: "Voici une nouvelle proposition." }));
    await sendQuoteVersion(moderator, reference, quoteInput({ price: "1400000" }));

    const request = await getOwnRequest(customer, reference);
    expect(request.quote!.versions.map((version) => [version.versionNumber, version.status])).toEqual([
      [3, "SENT"],
      [2, "WITHDRAWN"],
      [1, "DECLINED"],
    ]);
    expect(request.messages.find((message) => message.quoteVersionId === versionId)?.body).toBe("Pouvez-vous inclure la livraison ?");
    await expect(requestQuoteChange(customer, reference, { versionId, message: "Encore" })).rejects.toBeInstanceOf(ConflictError);
  });

  it("checks what the team sends", async () => {
    const { moderator, reference } = await quoted();
    const refused = (await sendQuoteVersion(moderator, reference, quoteInput({ price: "", validUntil: "2020-01-01", paymentTerms: " ", fees: [{ label: "", amount: "5" }] })).catch(
      (e: unknown) => e,
    )) as ValidationError;

    expect(Object.keys(refused.fieldErrors).sort()).toEqual(["fee0", "paymentTerms", "price", "validUntil"]);
  });
});
