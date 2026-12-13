import { recordAudit } from "@/core/audit/audit-log";
import { withTransaction } from "@/core/db/transaction";
import { ValidationError } from "@/core/errors/app-error";
import {
  PLATFORM_IDENTITY_FIELDS,
  PLATFORM_IDENTITY_KEYS,
  type PlatformIdentity,
  type PlatformIdentityField,
  readPlatformIdentity,
} from "@/core/settings/platform-identity";
import { requiredReason } from "@/core/validation/reason";
import { type Principal, assertAdministrator } from "@/modules/identity";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_PATTERN = /^\+[1-9]\d{6,14}$/;
const LIMITS: Record<PlatformIdentityField, number> = { brandName: 80, contactEmail: 320, contactPhone: 20, contactAddress: 300 };

/** What the administrator types: an empty field removes the value. */
export type PlatformIdentityInput = Record<PlatformIdentityField, string>;

export { readPlatformIdentity };

/**
 * Records the brand and the public contact details (lot 23, BD-12 open). Every
 * change keeps its author, its date, its reason and the values before and
 * after; these are public values, never secrets. The documents already issued
 * keep the name they were issued with.
 */
export async function setPlatformIdentity(principal: Principal, input: PlatformIdentityInput, reason: string): Promise<void> {
  assertAdministrator(principal);
  const admin = principal;
  const fieldErrors: Record<string, string[]> = {};
  const values = {} as PlatformIdentity;
  for (const field of PLATFORM_IDENTITY_FIELDS) {
    const value = (input[field] ?? "").trim().replace(/\s+/g, " ");
    if (value.length > LIMITS[field]) fieldErrors[field] = [`${LIMITS[field]} caractères au plus.`];
    values[field] = value || null;
  }
  if (values.contactEmail) {
    values.contactEmail = values.contactEmail.toLowerCase();
    if (!EMAIL_PATTERN.test(values.contactEmail)) fieldErrors.contactEmail = ["Cette adresse e-mail n’est pas valide."];
  }
  if (values.contactPhone) {
    values.contactPhone = values.contactPhone.replace(/[\s().-]/g, "");
    if (!E164_PATTERN.test(values.contactPhone)) fieldErrors.contactPhone = ["Indiquez le numéro avec son indicatif, par exemple +253…"];
  }
  if (values.brandName !== null && values.brandName.length < 2) fieldErrors.brandName = ["Deux caractères au moins, ou laissez vide."];
  let why = "";
  try {
    why = requiredReason(reason);
  } catch (error) {
    if (error instanceof ValidationError) Object.assign(fieldErrors, error.fieldErrors);
  }
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  await withTransaction(async (tx) => {
    const rows = await tx.platformSetting.findMany({ where: { key: { in: Object.values(PLATFORM_IDENTITY_KEYS) } } });
    const before = Object.fromEntries(
      PLATFORM_IDENTITY_FIELDS.map((field) => {
        const value = rows.find((row) => row.key === PLATFORM_IDENTITY_KEYS[field])?.value;
        return [field, typeof value === "string" && value.trim() ? value : null];
      }),
    ) as PlatformIdentity;
    const changed = PLATFORM_IDENTITY_FIELDS.filter((field) => before[field] !== values[field]);
    if (changed.length === 0) return;
    for (const field of changed) {
      const key = PLATFORM_IDENTITY_KEYS[field];
      const value = values[field];
      if (value === null) await tx.platformSetting.deleteMany({ where: { key } });
      else await tx.platformSetting.upsert({ where: { key }, create: { key, value, updatedById: admin.userId }, update: { value, updatedById: admin.userId } });
    }
    await recordAudit(tx, {
      actorId: admin.userId,
      action: "operations.identity.set",
      entityType: "platform_settings",
      entityId: "platform_identity",
      reason: why,
      metadata: {
        before: Object.fromEntries(changed.map((field) => [PLATFORM_IDENTITY_KEYS[field], before[field]])),
        after: Object.fromEntries(changed.map((field) => [PLATFORM_IDENTITY_KEYS[field], values[field]])),
      },
    });
  });
}
