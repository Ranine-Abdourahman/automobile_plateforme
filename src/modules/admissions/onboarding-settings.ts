import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ValidationError } from "@/core/errors/app-error";
import { requiredReason } from "@/core/validation/reason";
import { type Principal, assertAdministrator } from "@/modules/identity";

/**
 * Security settings of the invitation and of its code (decision CT-07). The
 * specification wants them configurable and gives no value: none is written
 * in the code. They live in `platform_settings`; while one is missing, the
 * acceptance, the invitation and the code are refused with a plain message.
 */
export type OnboardingSettings = {
  /** How long an invitation link works. */
  invitationHours: number;
  /** How long a code works. */
  codeMinutes: number;
  /** Wrong codes accepted before the code stops working. */
  codeMaxAttempts: number;
  /** Wait between two codes sent for the same invitation. */
  codeResendSeconds: number;
};

export const ONBOARDING_SETTING_KEYS: Record<keyof OnboardingSettings, string> = {
  invitationHours: "seller_onboarding.invitation_valid_hours",
  codeMinutes: "seller_onboarding.code_valid_minutes",
  codeMaxAttempts: "seller_onboarding.code_max_attempts",
  codeResendSeconds: "seller_onboarding.code_resend_seconds",
};

/** Technical bounds that keep a typing mistake out; they decide nothing. */
export const ONBOARDING_SETTING_BOUNDS: Record<keyof OnboardingSettings, [number, number]> = {
  invitationHours: [1, 720],
  codeMinutes: [1, 60],
  codeMaxAttempts: [1, 10],
  codeResendSeconds: [0, 3600],
};

export const SETTINGS_MISSING_MESSAGE =
  "Les paramètres de sécurité de l’invitation et du code (décision CT-07) ne sont pas encore fixés.";

const NAMES = Object.keys(ONBOARDING_SETTING_KEYS) as (keyof OnboardingSettings)[];

function isValid(name: keyof OnboardingSettings, value: unknown): value is number {
  const [min, max] = ONBOARDING_SETTING_BOUNDS[name];
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** The four values, or null while one of them is missing or unreadable. */
export async function readOnboardingSettings(): Promise<OnboardingSettings | null> {
  const rows = await getDb().platformSetting.findMany({ where: { key: { in: Object.values(ONBOARDING_SETTING_KEYS) } } });
  const settings: Partial<OnboardingSettings> = {};
  for (const name of NAMES) {
    const value = rows.find((row) => row.key === ONBOARDING_SETTING_KEYS[name])?.value;
    if (!isValid(name, value)) return null;
    settings[name] = value;
  }
  return settings as OnboardingSettings;
}

export async function requireOnboardingSettings(): Promise<OnboardingSettings> {
  const settings = await readOnboardingSettings();
  if (!settings) throw new BusinessRuleError(SETTINGS_MISSING_MESSAGE, "SETTINGS_MISSING");
  return settings;
}

/**
 * Records the four values at once, with an audit trace. `actorId` is null when
 * they are set from the server (`pnpm settings:onboarding`); the administration
 * screen (lot 23) passes the administrator and the reason. A new value applies
 * to the invitations and codes created afterwards: those already sent keep the
 * end date written with them.
 */
export async function setOnboardingSettings(values: OnboardingSettings, actorId: string | null, reason?: string): Promise<void> {
  const fieldErrors: Record<string, string[]> = {};
  for (const name of NAMES) {
    const [min, max] = ONBOARDING_SETTING_BOUNDS[name];
    if (!isValid(name, values[name])) fieldErrors[name] = [`Nombre entier entre ${min} et ${max} attendu.`];
  }
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  await withTransaction(async (tx) => {
    const before = await tx.platformSetting.findMany({ where: { key: { in: Object.values(ONBOARDING_SETTING_KEYS) } } });
    for (const name of NAMES) {
      const key = ONBOARDING_SETTING_KEYS[name];
      await tx.platformSetting.upsert({
        where: { key },
        create: { key, value: values[name], updatedById: actorId },
        update: { value: values[name], updatedById: actorId },
      });
    }
    await recordAudit(tx, {
      actorId,
      action: "admissions.onboarding_settings.set",
      entityType: "platform_settings",
      entityId: "seller_onboarding",
      reason,
      metadata: {
        before: Object.fromEntries(before.map((row) => [row.key, row.value])),
        after: Object.fromEntries(NAMES.map((name) => [ONBOARDING_SETTING_KEYS[name], values[name]])),
      },
    });
  });
}

/** The same, from the administration (lot 23): an administrator, and a reason. */
export async function updateOnboardingSettings(principal: Principal, values: OnboardingSettings, reason: string): Promise<void> {
  assertAdministrator(principal);
  await setOnboardingSettings(values, principal.userId, requiredReason(reason));
}
