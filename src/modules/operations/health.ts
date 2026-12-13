import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { readPlatformIdentity } from "@/core/settings/platform-identity";
import { readOnboardingSettings } from "@/modules/admissions";
import { type Principal, assertAdministrator } from "@/modules/identity";
import { readOrderHoldHours } from "@/modules/sales";

/** One element the platform needs to work, and whether it is in place. */
export type ConfigurationCheck = {
  key: ConfigurationKey;
  /** "missing": a function is refused or silent until it is set; "provisional": it works with a stand-in. */
  state: "ok" | "missing" | "provisional";
  /** The decision that gives the value, when one is still expected. */
  decision: string | null;
};

export const CONFIGURATION_KEYS = [
  "brand",
  "contact",
  "onboarding",
  "orderHold",
  "currencies",
  "paymentMethods",
  "commission",
  "categories",
  "mail",
  "storage",
  "appUrl",
  "encryptionKey",
  "secondFactor",
] as const;
export type ConfigurationKey = (typeof CONFIGURATION_KEYS)[number];

/**
 * What is configured and what is not (lot 23), read from the settings, the
 * reference data and the environment. Only states: no value of the
 * environment is ever returned, so no secret can reach a page. A missing
 * element is said plainly; nothing here pretends a service works.
 */
export async function getConfigurationStatus(principal: Principal, now: Date = new Date()): Promise<ConfigurationCheck[]> {
  assertAdministrator(principal);
  return readConfigurationStatus(now);
}

/**
 * The same states, for a command run on the server by an operator (lot 25,
 * `pnpm launch:check`), where there is no signed-in administrator.
 */
export async function readConfigurationStatus(now: Date = new Date()): Promise<ConfigurationCheck[]> {
  const db = getDb();
  const env = getEnv();
  const [identity, onboarding, orderHold, currencies, methods, rule, categories, secured] = await Promise.all([
    readPlatformIdentity(),
    readOnboardingSettings(),
    readOrderHoldHours(),
    db.currency.count({ where: { isActive: true } }),
    db.paymentMethod.count({ where: { isActive: true } }),
    db.commissionRule.findFirst({ where: { sellerCompanyId: null, effectiveFrom: { lte: now } }, select: { id: true } }),
    db.vehicleCategory.count({ where: { isActive: true } }),
    db.user.count({ where: { role: "ADMIN", status: "ACTIVE", secondFactor: { is: { confirmedAt: { not: null } } } } }),
  ]);
  const check = (key: ConfigurationKey, ok: boolean, decision: string | null = null, provisional = false): ConfigurationCheck => ({
    key,
    state: ok ? "ok" : provisional ? "provisional" : "missing",
    decision: ok ? null : decision,
  });
  return [
    check("brand", identity.brandName !== null, "BD-12", true),
    check("contact", identity.contactEmail !== null || identity.contactPhone !== null || identity.contactAddress !== null, "BD-12"),
    check("onboarding", onboarding !== null, "CT-07"),
    check("orderHold", orderHold !== null, "BD-05"),
    check("currencies", currencies > 0, "BD-11"),
    check("paymentMethods", methods > 0, "BD-03"),
    check("commission", rule !== null, "BD-01"),
    check("categories", categories > 0),
    check("mail", env.MAIL_TRANSPORT === "smtp", "CT-03"),
    check("storage", env.STORAGE_DRIVER !== "disabled", "CT-04"),
    check("appUrl", env.APP_URL !== undefined, "BD-12"),
    check("encryptionKey", env.AUTH_ENCRYPTION_KEY !== undefined),
    check("secondFactor", secured > 0),
  ];
}
