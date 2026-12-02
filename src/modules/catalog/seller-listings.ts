import { getDb } from "@/core/db/client";
import type { CommercialStatus, PublicationStatus } from "@/generated/prisma/client";
import type { ListingPrice } from "./public-catalog";

/** One vehicle of a seller, as shown in the seller's own list. */
export type SellerVehicle = {
  reference: string;
  categoryLabels: unknown;
  brand: string | null;
  modelName: string | null;
  modelYear: number | null;
  price: ListingPrice | null;
  publicationStatus: PublicationStatus;
  commercialStatus: CommercialStatus;
};

/**
 * The vehicles of ONE seller company. The caller passes the company of the
 * signed-in seller, never an identifier that comes from the request (PER-03),
 * and has already asked the permission matrix for `viewOperations`.
 *
 * Shows the approved revision when there is one, the latest revision otherwise.
 */
export async function listSellerVehicles(sellerCompanyId: string): Promise<SellerVehicle[]> {
  const rows = await getDb().vehicle.findMany({
    where: { sellerCompanyId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: {
      category: { select: { labels: true } },
      currentRevision: { include: { currency: { select: { minorUnitDigits: true } } } },
      revisions: { orderBy: { revisionNumber: "desc" }, take: 1, include: { currency: { select: { minorUnitDigits: true } } } },
    },
  });

  return rows.map((row) => {
    const revision = row.currentRevision ?? row.revisions[0];
    return {
      reference: row.reference,
      categoryLabels: row.category.labels,
      brand: revision?.brand ?? null,
      modelName: revision?.modelName ?? null,
      modelYear: revision?.modelYear ?? null,
      price:
        revision?.priceAmountMinor != null && revision.currencyCode && revision.currency
          ? { amountMinor: revision.priceAmountMinor, currencyCode: revision.currencyCode, minorUnitDigits: revision.currency.minorUnitDigits }
          : null,
      publicationStatus: row.publicationStatus,
      commercialStatus: row.commercialStatus,
    };
  });
}

/** Counters of the listings queue, for the administration overview. */
export async function getListingCounts(): Promise<{ inReview: number; published: number }> {
  const db = getDb();
  const [inReview, published] = await Promise.all([
    db.vehicle.count({ where: { publicationStatus: "IN_REVIEW" } }),
    db.vehicle.count({ where: { publicationStatus: "APPROVED" } }),
  ]);
  return { inReview, published };
}
