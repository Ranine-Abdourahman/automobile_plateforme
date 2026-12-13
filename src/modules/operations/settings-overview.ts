import { brand } from "@/core/config/brand";
import { getDb } from "@/core/db/client";
import { readPlatformIdentity } from "@/core/settings/platform-identity";
import { ONBOARDING_SETTING_BOUNDS, readOnboardingSettings } from "@/modules/admissions";
import { ACCOUNT_LOCALES, type Principal, assertAdministrator } from "@/modules/identity";
import { ORDER_HOLD_BOUNDS, listPaymentMethods, readOrderHoldHours } from "@/modules/sales";

/** The audit actions that change a setting, by section of the page. */
const SECTION_ACTIONS = {
  identity: ["operations.identity.set"],
  onboarding: ["admissions.onboarding_settings.set"],
  orderHold: ["sales.order_hold.set"],
  payments: ["sales.payment_method.set"],
} as const;
export type SettingsSection = keyof typeof SECTION_ACTIONS;

/**
 * Everything the settings page of the team shows (lot 23), read in one place:
 * the values, their bounds, the reference data, the languages, the e-mail
 * templates already used and the last change of each section with its author.
 * Public values only: the secrets live in the server configuration.
 */
export async function getSettingsOverview(principal: Principal) {
  assertAdministrator(principal);
  const db = getDb();
  const [identity, onboarding, orderHold, paymentMethods, currencies, templates, lastChanges] = await Promise.all([
    readPlatformIdentity(),
    readOnboardingSettings(),
    readOrderHoldHours(),
    listPaymentMethods(principal),
    db.currency.findMany({ orderBy: { code: "asc" }, select: { code: true, minorUnitDigits: true, isActive: true } }),
    db.emailDelivery.groupBy({ by: ["template"], _count: { _all: true }, _max: { createdAt: true }, orderBy: { template: "asc" } }),
    Promise.all(
      (Object.keys(SECTION_ACTIONS) as SettingsSection[]).map(async (section) => {
        const entry = await db.auditLog.findFirst({
          where: { action: { in: [...SECTION_ACTIONS[section]] } },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true, reason: true, actor: { select: { fullName: true } } },
        });
        return [section, entry ? { at: entry.createdAt, reason: entry.reason, author: entry.actor?.fullName ?? null } : null] as const;
      }),
    ),
  ]);
  return {
    identity,
    fallbackBrandName: brand.name,
    onboarding,
    onboardingBounds: ONBOARDING_SETTING_BOUNDS,
    orderHold,
    orderHoldBounds: ORDER_HOLD_BOUNDS,
    paymentMethods,
    currencies,
    languages: [...ACCOUNT_LOCALES],
    mailTemplates: templates.map((row) => ({ template: row.template, count: row._count._all, lastAt: row._max.createdAt })),
    lastChanges: Object.fromEntries(lastChanges) as Record<SettingsSection, { at: Date; reason: string | null; author: string | null } | null>,
  };
}
