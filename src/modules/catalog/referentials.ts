import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { NotFoundError } from "@/core/errors/app-error";
import type { VehicleIdentifierType } from "@/generated/prisma/client";
import { type Principal, assertAdministrator } from "@/modules/identity";

export type ActiveCategory = { id: string; code: string; labels: unknown; identifierType: VehicleIdentifierType };

/** The categories open to sellers, in their display order (decision PR-03). */
export async function listActiveCategories(): Promise<ActiveCategory[]> {
  return getDb().vehicleCategory.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: { id: true, code: true, labels: true, identifierType: true },
  });
}

/**
 * The whole referential, closed parts included, with how many vehicles use
 * each category: what an administrator needs to manage it (lot 10).
 */
export async function getReferentialForAdministration(principal: Principal) {
  assertAdministrator(principal);
  return getDb().vehicleCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: {
      id: true,
      code: true,
      labels: true,
      identifierType: true,
      isActive: true,
      _count: { select: { vehicles: true } },
      attributes: {
        orderBy: { sortOrder: "asc" },
        select: {
          isActive: true,
          isRequired: true,
          isFilterable: true,
          definition: { select: { id: true, code: true, labels: true, dataType: true, unit: true } },
        },
      },
    },
  });
}

/**
 * Opens or closes a category to new listings. A closed category keeps its
 * vehicles and their history: nothing is deleted, nothing published changes.
 */
export async function setCategoryOpen(principal: Principal, categoryId: string, open: boolean): Promise<void> {
  assertAdministrator(principal);
  await withTransaction(async (tx) => {
    const changed = await tx.vehicleCategory.updateMany({ where: { id: categoryId }, data: { isActive: open } });
    if (changed.count !== 1) throw new NotFoundError();
    await recordAudit(tx, {
      actorId: principal.userId,
      action: open ? "catalog.category.opened" : "catalog.category.closed",
      entityType: "vehicle_category",
      entityId: categoryId,
    });
  });
}

/**
 * Takes a field out of a category's form, or puts it back. The values already
 * given stay on their revisions and are still read with their label: the
 * field definition itself is kept.
 */
export async function setCategoryFieldActive(principal: Principal, categoryId: string, attributeDefinitionId: string, active: boolean): Promise<void> {
  assertAdministrator(principal);
  await withTransaction(async (tx) => {
    const changed = await tx.categoryAttribute.updateMany({ where: { categoryId, attributeDefinitionId }, data: { isActive: active } });
    if (changed.count !== 1) throw new NotFoundError();
    await recordAudit(tx, {
      actorId: principal.userId,
      action: active ? "catalog.category_field.restored" : "catalog.category_field.retired",
      entityType: "vehicle_category",
      entityId: categoryId,
      metadata: { attributeDefinitionId },
    });
  });
}
