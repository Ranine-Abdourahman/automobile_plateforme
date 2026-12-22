import { describe, expect, it } from "vitest";
import { en } from "@/app/_i18n/dictionaries/en";
import { fr } from "@/app/_i18n/dictionaries/fr";
import { zh } from "@/app/_i18n/dictionaries/zh";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { LANGUAGES, isLanguage, languageOf, storedLabel } from "@/core/i18n/language";
import { applicantMessage, dossierMessage, onboardingMessage } from "@/modules/admissions/events";
import { afterSalesMessage } from "@/modules/aftersales/events";
import { listingDecisionMessage } from "@/modules/catalog/events";
import { LAUNCH_ATTRIBUTES, LAUNCH_CATEGORIES } from "@/modules/catalog/launch-referential";
import { customerMessage } from "@/modules/customers/events";
import { wordsFor } from "@/modules/documents/words";
import { payoutMessage } from "@/modules/finance/payout-events";
import { recoveryMessage } from "@/modules/identity/passwords";
import { reportWords } from "@/modules/reports";
import { deliveryMessage } from "@/modules/sales/delivery-events";
import { orderMessage } from "@/modules/sales/events";
import { paymentMessage } from "@/modules/sales/payment-events";

const HAN = /\p{Script=Han}/u;

/** Every text of a dictionary, with its path: "nav.home". */
function texts(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => texts(child, path ? `${path}.${key}` : key));
}
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

/** Texts that are the same in every language. */
const SAME = new Set(["common.languageNames.fr", "common.languageNames.en", "space.emptyValue", "reports.exportExcel", "reports.exportPdf", "admin.review.noteBy"]);

describe("the interface in Chinese", () => {
  const french = new Map(texts(fr));
  const chinese = texts(zh);

  it("has every text, written in Chinese", () => {
    expect(chinese.map(([path]) => path).sort()).toEqual([...french.keys()].sort());
    expect(chinese.filter(([path, text]) => !SAME.has(path) && !HAN.test(text))).toEqual([]);
  });

  it("keeps the values each text carries", () => {
    const different = chinese.filter(([path, text]) => placeholders(text).join() !== placeholders(french.get(path) ?? "").join());

    expect(different).toEqual([]);
    expect(zh.catalog.pageOf(2, 5)).toBe("第 2 页，共 5 页");
  });

  it("leaves no Chinese in the other two languages, except the name of the language", () => {
    for (const dictionary of [fr, en]) {
      expect(texts(dictionary).filter(([, text]) => HAN.test(text)).map(([path]) => path)).toEqual(["common.languageNames.zh"]);
    }
  });

  it("translates the errors of the server, with their numbers", () => {
    expect(translateServerMessage("Élément introuvable.", "zh")).toBe("未找到该内容。");
    expect(translateServerMessage("Trop de tentatives. Veuillez réessayer dans 15 minutes.", "zh")).toBe("尝试次数过多，请在 15 分钟后重试。");
    expect(translateServerMessage("Un montant en USD comporte au plus 2 décimales.", "zh")).toBe("USD 金额最多 2 位小数。");
  });
});

describe("languages", () => {
  it("are French, English and Chinese; an unknown one gives French", () => {
    expect(LANGUAGES).toEqual(["fr", "en", "zh"]);
    expect(isLanguage("de")).toBe(false);
    expect([languageOf("zh"), languageOf("de"), languageOf(null)]).toEqual(["zh", "fr", "fr"]);
  });

  it("show the English label when the Chinese one is missing, then the French one", () => {
    expect(storedLabel({ fr: "Camion", en: "Truck", zh: "卡车" }, "zh")).toBe("卡车");
    expect(storedLabel({ fr: "Camion", en: "Truck", zh: " " }, "zh")).toBe("Truck");
    expect(storedLabel({ fr: "Camion" }, "zh")).toBe("Camion");
    expect(storedLabel({ fr: "Camion", zh: "卡车" }, "en")).toBe("Camion");
    expect(storedLabel(null, "zh")).toBeNull();
  });

  it("name every category, field and option of the launch", () => {
    const labels = [...LAUNCH_CATEGORIES, ...LAUNCH_ATTRIBUTES, ...LAUNCH_ATTRIBUTES.flatMap((attribute) => attribute.options ?? [])].map((item) => item.labels.zh);

    expect(labels.filter((label) => label !== "SUV" && !HAN.test(label))).toEqual([]);
  });
});

describe("e-mails in Chinese", () => {
  const person = { fullName: "Cliente Fictive", locale: "zh" };
  const link = "https://exemple.test/lien";
  const reference = "DJ00001TO";
  const at = new Date("2026-12-22T11:00:00Z");
  const mails = {
    received: applicantMessage("received", { companyName: "Société Fictive", locale: "zh" }),
    infoRequested: applicantMessage("infoRequested", { companyName: "Société Fictive", locale: "zh" }, "资料"),
    rejected: applicantMessage("rejected", { companyName: "Société Fictive", locale: "zh" }, "原因"),
    invitation: onboardingMessage("invitation", { companyName: "Société Fictive", locale: "zh" }, { link, validUntil: at }),
    code: onboardingMessage("code", { companyName: "Société Fictive", locale: "zh" }, { code: "123456", validUntil: at }),
    ...Object.fromEntries(
      (["submitted", "activated", "changesRequested", "rejected", "suspended", "reactivated", "payoutValidated", "payoutRejected"] as const).map((kind) => [`dossier.${kind}`, dossierMessage(kind, { legalName: "Société Fictive", locale: "zh" }, "原因")]),
    ),
    ...Object.fromEntries((["approved", "changesRequested", "rejected"] as const).map((kind) => [`listing.${kind}`, listingDecisionMessage(kind, { title: "Toyota Hilux", reference: "VEH-FICTIF01", locale: "zh" }, "原因")])),
    ...Object.fromEntries((["code", "received", "answered", "quote"] as const).map((kind) => [`customer.${kind}`, customerMessage(kind, person, { code: "123456", validUntil: at, reference: "DEM-FICTIF01", link })])),
    ...Object.fromEntries((["created", "cancelled", "expired"] as const).map((kind) => [`order.${kind}`, orderMessage(kind, person, { reference, link, holdUntil: at, reason: "原因" })])),
    ...Object.fromEntries((["confirmed", "rejected"] as const).map((kind) => [`payment.${kind}`, paymentMessage(kind, person, { orderReference: reference, link, reason: "原因" })])),
    ...Object.fromEntries((["openedCustomer", "openedSeller", "updated", "deliveredCustomer", "deliveredSeller"] as const).map((kind) => [`delivery.${kind}`, deliveryMessage(kind, person, { reference, link, status: "INCIDENT", incidentType: "DELAY", estimate: at })])),
    ...Object.fromEntries((["claimOpened", "teamMessage", "claimResolved", "claimClosed", "sellerResolved", "refundExecuted"] as const).map((kind) => [`claim.${kind}`, afterSalesMessage(kind, person, { reference: "REC-FICTIF01", orderReference: reference, link })])),
    ...Object.fromEntries((["executed", "failed"] as const).map((kind) => [`payout.${kind}`, payoutMessage(kind, person, { reference: "REV-FICTIF01", link })])),
    recovery: recoveryMessage(link, "zh"),
  };

  it.each(Object.entries(mails))("%s has its subject and its text in Chinese", (_, mail) => {
    expect(mail.subject).toMatch(HAN);
    expect(mail.text).toMatch(HAN);
    expect(`${mail.subject}${mail.text}`).not.toMatch(/\b(Bonjour|Hello|Votre|Your|undefined)\b/);
  });

  it("carry the order number, the link and the time of Djibouti", () => {
    const mail = orderMessage("created", person, { reference, link, holdUntil: at });

    expect(mail.subject).toBe("订单 DJ00001TO 已登记");
    expect(mail.text).toContain(link);
    expect(mail.text).toContain("2026年12月22日 14:00");
  });
});

describe("documents and reports in Chinese", () => {
  it("have every word, written in Chinese", () => {
    const missing = [...texts(wordsFor("zh")), ...texts(reportWords("zh"))].filter(([path, text]) => path !== "labels.of" && !HAN.test(text));

    expect(missing).toEqual([]);
  });
});
