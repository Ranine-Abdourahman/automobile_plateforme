/**
 * Lot 23: settings changed by the team with an author, a date and a reason,
 * never reaching back to operations already recorded; the state of the
 * configuration without any secret; the audit log, read and exported.
 */
import { inflateRawSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { NotFoundError, ValidationError } from "@/core/errors/app-error";
import { currentBrandName, readPlatformIdentity } from "@/core/settings/platform-identity";
import { brand } from "@/core/config/brand";
import { readOnboardingSettings, updateOnboardingSettings } from "@/modules/admissions";
import {
  CONFIGURATION_KEYS,
  MASKED,
  exportAuditEntries,
  getConfigurationStatus,
  getSettingsOverview,
  listAuditEntries,
  setPlatformIdentity,
} from "@/modules/operations";
import { parsePeriod } from "@/modules/reports";
import { acceptQuote, listActivePaymentMethods, readOrderHoldHours, savePaymentMethod, setPaymentMethod, updateOrderHoldHours } from "@/modules/sales";
import { type AdminPrincipal, admin, quoted, recordTestRate, setUpSettings, verifiedCustomer } from "../customers/helpers";

const db = getDb();
const REASON = "Décision fictive (test)";
const IDENTITY = { brandName: "Marque Fictive", contactEmail: "Contact@Exemple.test", contactPhone: "+253 77 00 00 01", contactAddress: "Adresse fictive" };
const fieldsOf = async (promise: Promise<unknown>) => Object.keys(((await promise.catch((e: unknown) => e)) as ValidationError).fieldErrors).sort();
const thisMonth = () => parsePeriod({});

beforeEach(async () => {
  await setUpSettings();
});

describe("brand and contact details (lot 23, BD-12 open)", () => {
  it("keeps the working title until a name is recorded, then records each change with its author and reason", async () => {
    const team = await admin();
    expect(await currentBrandName()).toBe(brand.name);
    expect(await readPlatformIdentity()).toEqual({ brandName: null, contactEmail: null, contactPhone: null, contactAddress: null });

    await setPlatformIdentity(team, IDENTITY, REASON);
    expect(await currentBrandName()).toBe("Marque Fictive");
    expect(await readPlatformIdentity()).toEqual({ brandName: "Marque Fictive", contactEmail: "contact@exemple.test", contactPhone: "+25377000001", contactAddress: "Adresse fictive" });
    const trace = await db.auditLog.findFirstOrThrow({ where: { action: "operations.identity.set" } });
    expect(trace).toMatchObject({ actorId: team.userId, reason: REASON });
    expect(trace.metadata).toMatchObject({ before: { "platform.brand_name": null }, after: { "platform.brand_name": "Marque Fictive" } });

    // An empty field removes the value: the working title comes back.
    await setPlatformIdentity(team, { ...IDENTITY, brandName: "" }, REASON);
    expect(await currentBrandName()).toBe(brand.name);
  });

  it("refuses a bad address, a number without its country code, no reason, and anyone but the team", async () => {
    const team = await admin();
    expect(await fieldsOf(setPlatformIdentity(team, { ...IDENTITY, contactEmail: "pas-une-adresse", contactPhone: "77000001" }, ""))).toEqual(["contactEmail", "contactPhone", "reason"]);
    await expect(setPlatformIdentity(await verifiedCustomer(), IDENTITY, REASON)).rejects.toBeInstanceOf(NotFoundError);
    expect(await db.platformSetting.count({ where: { key: { startsWith: "platform." } } })).toBe(0);
  });
});

describe("settings that never reach back (lot 23)", () => {
  it("applies a new hold duration to the next orders only", async () => {
    const team = await admin();
    await recordTestRate("5.0000");
    const before = await quoted();
    const { orderReference } = await acceptQuote(before.customer, { requestReference: before.reference, versionId: before.versionId });
    const held = async (reference: string) => (await db.order.findUniqueOrThrow({ where: { reference }, select: { reservation: { select: { expiresAt: true, createdAt: true } } } })).reservation!;
    const first = await held(orderReference);

    const hours = (await readOrderHoldHours())! + 24;
    expect(await fieldsOf(updateOrderHoldHours(team, hours, " "))).toEqual(["reason"]);
    await updateOrderHoldHours(team, hours, REASON);

    expect(await held(orderReference)).toEqual(first);
    const after = await quoted();
    const next = await held((await acceptQuote(after.customer, { requestReference: after.reference, versionId: after.versionId })).orderReference);
    expect(next.expiresAt.getTime() - next.createdAt.getTime()).toBe(hours * 3_600_000);
    expect(await db.auditLog.count({ where: { action: "sales.order_hold.set", actorId: team.userId, reason: REASON } })).toBe(1);
  });

  it("records the invitation settings with the administrator and the reason, within their bounds", async () => {
    const team = await admin();
    const values = { invitationHours: 48, codeMinutes: 10, codeMaxAttempts: 5, codeResendSeconds: 60 };
    expect(await fieldsOf(updateOnboardingSettings(team, { ...values, codeMinutes: 0 }, REASON))).toEqual(["codeMinutes"]);
    await updateOnboardingSettings(team, values, REASON);
    expect(await readOnboardingSettings()).toEqual(values);
    expect(await db.auditLog.count({ where: { action: "admissions.onboarding_settings.set", actorId: team.userId, reason: REASON } })).toBe(1);
  });

  it("deactivates a payment method without touching the payments already declared", async () => {
    const team = await admin();
    await setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money", en: "Mobile money" }, instructions: null, isActive: true });
    const labels = { fr: "Mobile money", en: "Mobile money" };

    expect(await fieldsOf(savePaymentMethod(team, { code: "mobile_money", labels: { fr: "", en: "Mobile money" }, instructions: { fr: "Composez le code", en: "" }, isActive: true }, ""))).toEqual([
      "instructionsEn",
      "labelFr",
      "reason",
    ]);
    await savePaymentMethod(team, { code: "mobile_money", labels, instructions: { fr: "Instructions fictives", en: "Fictitious instructions" }, isActive: false }, REASON);

    expect(await listActivePaymentMethods()).toEqual([]);
    const trace = await db.auditLog.findFirstOrThrow({ where: { action: "sales.payment_method.set", actorId: team.userId } });
    expect(trace).toMatchObject({ reason: REASON, metadata: { before: { isActive: true }, after: { isActive: false } } });
    const overview = await getSettingsOverview(team);
    expect(overview.paymentMethods[0]).toMatchObject({ code: "mobile_money", isActive: false });
    // The Chinese texts are optional: without them the English ones are shown.
    expect(overview.paymentMethods[0]!.labels).toEqual(labels);
    await savePaymentMethod(team, { code: "mobile_money", labels: { ...labels, zh: "移动支付" }, instructions: { fr: "", en: "", zh: "" }, isActive: false }, REASON);
    expect((await getSettingsOverview(team)).paymentMethods[0]!.labels).toEqual({ ...labels, zh: "移动支付" });
    expect(overview.lastChanges.payments).toMatchObject({ reason: REASON });
  });
});

describe("the state of the configuration (lot 23)", () => {
  it("says what is missing, with the decision awaited, and never carries a value of the server configuration", async () => {
    const team = await admin();
    const checks = await getConfigurationStatus(team);

    expect(checks.map((check) => check.key)).toEqual([...CONFIGURATION_KEYS]);
    expect(checks.find((check) => check.key === "brand")).toEqual({ key: "brand", state: "provisional", decision: "BD-12" });
    expect(checks.find((check) => check.key === "paymentMethods")).toEqual({ key: "paymentMethods", state: "missing", decision: "BD-03" });
    expect(checks.find((check) => check.key === "orderHold")?.state).toBe("ok");
    const text = JSON.stringify(checks);
    const env = getEnv();
    for (const secret of [env.AUTH_ENCRYPTION_KEY, env.SMTP_PASSWORD, env.SMTP_USER, env.SMTP_HOST, process.env.DATABASE_URL]) {
      if (secret) expect(text).not.toContain(secret);
    }
    await expect(getConfigurationStatus(await verifiedCustomer())).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("the audit log (lot 23)", () => {
  async function traces(team: AdminPrincipal) {
    await setPlatformIdentity(team, IDENTITY, REASON);
    await db.auditLog.create({
      data: { actorId: null, action: "test.secret.written", entityType: "test_object", entityId: "objet-1", metadata: { passwordHash: "h", nested: { token: "t", kept: "visible" } } },
    });
  }

  it("lists the traces of the period, filtered by action, object, identifier and author, with any secret masked", async () => {
    const team = await admin();
    await traces(team);
    const page = { page: 1, pageSize: 20 };

    const all = await listAuditEntries(team, thisMonth(), {}, page);
    expect(all.total).toBeGreaterThanOrEqual(2);
    const byAction = await listAuditEntries(team, thisMonth(), { action: "operations.identity" }, page);
    expect(byAction.items.map((item) => item.action)).toEqual(["operations.identity.set"]);
    expect(byAction.items[0]?.actor?.email).toBeTruthy();
    const platform = await listAuditEntries(team, thisMonth(), { actor: "platform", entityType: "test_object", entityId: "objet-1" }, page);
    expect(platform.items).toHaveLength(1);
    expect(platform.items[0]?.metadata).toEqual({ passwordHash: MASKED, nested: { token: MASKED, kept: "visible" } });
    expect((await listAuditEntries(team, parsePeriod({ kind: "year", year: "2025" }), {}, page)).total).toBe(0);
    await expect(listAuditEntries(await verifiedCustomer(), thisMonth(), {}, page)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listAuditEntries(team, thisMonth(), { action: "x".repeat(101) }, page)).rejects.toBeInstanceOf(ValidationError);
  });

  it("exports the same traces with the period, the filters, the generation date and the rights", async () => {
    const team = await admin();
    await traces(team);
    const file = await exportAuditEntries(team, thisMonth(), { entityType: "test_object" }, "fr");

    expect(file.fileName).toMatch(/^journal-audit-\d{4}-\d{2}-01-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const sheet = unzipped(file.data)["xl/worksheets/sheet1.xml"] ?? "";
    for (const expected of ["Période", "Filtres", "Objet : test_object", "Généré le", "Droits", "test.secret.written", MASKED, "visible"]) expect(sheet).toContain(expected);
    expect(sheet).not.toContain("operations.identity.set");
    expect(sheet).not.toContain('"t"');
    await expect(exportAuditEntries(await verifiedCustomer(), thisMonth(), {}, "fr")).rejects.toBeInstanceOf(NotFoundError);
  });
});

/** The parts of an .xlsx file, read back with the ZIP format itself. */
function unzipped(data: Buffer): Record<string, string> {
  const parts: Record<string, string> = {};
  let offset = 0;
  while (data.readUInt32LE(offset) === 0x04034b50) {
    const size = data.readUInt32LE(offset + 18);
    const nameLength = data.readUInt16LE(offset + 26);
    const name = data.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const start = offset + 30 + nameLength + data.readUInt16LE(offset + 28);
    parts[name] = inflateRawSync(data.subarray(start, start + size)).toString("utf8");
    offset = start + size;
  }
  return parts;
}
