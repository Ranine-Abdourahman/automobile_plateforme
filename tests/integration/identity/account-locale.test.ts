import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { rememberAccountLocale, requestPasswordReset, resolvePrincipal, signIn } from "@/modules/identity";
import { createAdmin, createCustomer } from "../fixtures";
import { PASSWORD, givePassword, recordingMail } from "./helpers";

const db = getDb();
const IP = "203.0.113.20";

async function customerWithPassword(locale?: "fr" | "en" | "zh") {
  const customer = await createCustomer();
  if (locale) await db.user.update({ where: { id: customer.id }, data: { locale } });
  await givePassword(customer.user);
  return customer;
}

const localeOf = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id }, select: { locale: true } })).locale;

describe("language of an account", () => {
  it("is empty until the person chooses one", async () => {
    const customer = await customerWithPassword();

    const session = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });

    expect(session.locale).toBeNull();
    expect(await localeOf(customer.id)).toBeNull();
  });

  it("takes the language chosen on the browser at sign-in", async () => {
    const customer = await customerWithPassword("fr");

    const session = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP, locale: "en" });

    expect(session.locale).toBe("en");
    expect(await localeOf(customer.id)).toBe("en");
  });

  it("keeps its language when the browser never chose one, and gives it back", async () => {
    const customer = await customerWithPassword("en");

    const session = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });

    expect(session.locale).toBe("en");
    expect(await localeOf(customer.id)).toBe("en");
  });

  it("is not changed by a wrong password", async () => {
    const customer = await customerWithPassword("fr");

    await expect(signIn({ email: customer.user.email, password: "pas-le-bon", ip: IP, locale: "en" })).rejects.toThrow();

    expect(await localeOf(customer.id)).toBe("fr");
  });

  it("follows the language switch of a signed-in account", async () => {
    const customer = await customerWithPassword();
    const session = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });

    await rememberAccountLocale(await resolvePrincipal(session.sessionToken), "en");

    expect(await localeOf(customer.id)).toBe("en");
  });

  it("is not changed by an administrator session before the second factor", async () => {
    const admin = await createAdmin();
    await givePassword(admin);

    const session = await signIn({ email: admin.email, password: PASSWORD, ip: IP, locale: "en" });
    await rememberAccountLocale(await resolvePrincipal(session.sessionToken), "en");

    expect(session.next).toBe("second_factor_enrollment");
    expect(await localeOf(admin.id)).toBeNull();
  });

  it("changes nothing for a visitor", async () => {
    await expect(rememberAccountLocale({ kind: "anonymous" }, "en")).resolves.toBeUndefined();
  });
});

describe("recovery e-mail", () => {
  const send = async (email: string) => {
    const mail = recordingMail();
    await requestPasswordReset({ email, ip: IP }, { mail, baseUrl: "http://localhost:3000" });
    return mail.sent[0];
  };

  it("is in English for an account that chose English", async () => {
    const customer = await customerWithPassword("en");

    const message = await send(customer.user.email);

    expect(message?.subject).toBe("Reset your password");
    expect(message?.text).toContain("works only once");
  });

  it("is in Chinese for an account that chose Chinese", async () => {
    const customer = await customerWithPassword("zh");

    const message = await send(customer.user.email);

    expect(message?.subject).toBe("重置您的密码");
  });

  it("is in French otherwise", async () => {
    const customer = await customerWithPassword();

    const message = await send(customer.user.email);

    expect(message?.subject).toBe("Réinitialisation de votre mot de passe");
  });
});
