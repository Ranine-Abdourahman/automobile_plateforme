import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ValidationError } from "@/core/errors/app-error";

/**
 * How long an order holds its vehicle while it waits for its payment
 * (decision BD-05 of 2 December 2026: 72 hours, no deposit). The value is
 * data in `platform_settings`, never written in the code; while it is
 * missing, no quote can be accepted.
 */
export const ORDER_HOLD_SETTING_KEY = "sales.order_hold_hours";
/** Technical bounds that keep a typing mistake out; they decide nothing. */
export const ORDER_HOLD_BOUNDS: [number, number] = [1, 720];

export const SALES_SETTINGS_MISSING_MESSAGE =
  "La durée de blocage d’un véhicule par une commande (décision BD-05) n’est pas encore enregistrée.";

export async function readOrderHoldHours(): Promise<number | null> {
  const row = await getDb().platformSetting.findUnique({ where: { key: ORDER_HOLD_SETTING_KEY } });
  const value = row?.value;
  const [min, max] = ORDER_HOLD_BOUNDS;
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

export async function requireOrderHoldHours(): Promise<number> {
  const hours = await readOrderHoldHours();
  if (hours === null) throw new BusinessRuleError(SALES_SETTINGS_MISSING_MESSAGE, "SETTINGS_MISSING");
  return hours;
}

/** Records the value with an audit trace; `actorId` is null from the server command (`pnpm settings:sales`). */
export async function setOrderHoldHours(hours: number, actorId: string | null): Promise<void> {
  const [min, max] = ORDER_HOLD_BOUNDS;
  if (!Number.isInteger(hours) || hours < min || hours > max) {
    throw new ValidationError(undefined, { hours: [`Nombre entier entre ${min} et ${max} attendu.`] });
  }
  await withTransaction(async (tx) => {
    const before = await tx.platformSetting.findUnique({ where: { key: ORDER_HOLD_SETTING_KEY } });
    await tx.platformSetting.upsert({
      where: { key: ORDER_HOLD_SETTING_KEY },
      create: { key: ORDER_HOLD_SETTING_KEY, value: hours, updatedById: actorId },
      update: { value: hours, updatedById: actorId },
    });
    await recordAudit(tx, {
      actorId,
      action: "sales.order_hold.set",
      entityType: "platform_settings",
      entityId: ORDER_HOLD_SETTING_KEY,
      metadata: { before: before?.value ?? null, after: hours },
    });
  });
}
