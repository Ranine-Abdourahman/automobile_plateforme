import { brand } from "@/core/config/brand";
import { getDb } from "@/core/db/client";

/**
 * Identity and public contact details of the platform (lot 23). None is
 * decided yet (decision BD-12): each is a row of `platform_settings`, written
 * by an administrator, and absent until then. The brand then falls back to the
 * working title of `APP_NAME`, and the contact page says the details are to
 * come. These values are public: no secret is ever kept here.
 */
export const PLATFORM_IDENTITY_KEYS = {
  brandName: "platform.brand_name",
  contactEmail: "platform.contact_email",
  contactPhone: "platform.contact_phone",
  contactAddress: "platform.contact_address",
} as const;

export type PlatformIdentityField = keyof typeof PLATFORM_IDENTITY_KEYS;
export type PlatformIdentity = Record<PlatformIdentityField, string | null>;

export const PLATFORM_IDENTITY_FIELDS = Object.keys(PLATFORM_IDENTITY_KEYS) as PlatformIdentityField[];

/** The recorded values; a missing or unreadable one is null. */
export async function readPlatformIdentity(): Promise<PlatformIdentity> {
  const rows = await getDb().platformSetting.findMany({ where: { key: { in: Object.values(PLATFORM_IDENTITY_KEYS) } } });
  const identity = {} as PlatformIdentity;
  for (const field of PLATFORM_IDENTITY_FIELDS) {
    const value = rows.find((row) => row.key === PLATFORM_IDENTITY_KEYS[field])?.value;
    identity[field] = typeof value === "string" && value.trim() ? value : null;
  }
  return identity;
}

/** The name shown everywhere: the recorded brand, or the working title while none is chosen. */
export async function currentBrandName(): Promise<string> {
  const row = await getDb().platformSetting.findUnique({ where: { key: PLATFORM_IDENTITY_KEYS.brandName } });
  return typeof row?.value === "string" && row.value.trim() ? row.value : brand.name;
}
