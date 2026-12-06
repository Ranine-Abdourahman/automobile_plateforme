import { getDb } from "@/core/db/client";
import { NotFoundError } from "@/core/errors/app-error";
import { can } from "./policies";
import type { Principal } from "./principal";

export type ReadableFile = {
  id: string;
  storageKey: string;
  contentType: string;
  byteSize: bigint;
  originalName: string | null;
  /** True when anyone may read the file: a photo or inspection report of a public listing. */
  isPublic: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Tells whether the caller may read a stored file, and returns what is needed
 * to serve it. A file has no rights of its own: they follow from the rows that
 * point to it.
 *
 *   - the photos and inspection reports of the approved revision of a public
 *     vehicle (approved, active category, active seller) are public (CLI-04);
 *   - a document is read by its recipient;
 *   - the proof of a payment or of a delivery, by the customer of the order;
 *   - a file of a delivery step, by the customer of the order; the state of
 *     the unit at collection, by its seller too;
 *   - the proof of a payout and the media of a listing, by their seller;
 *   - a file sent in a claim, by the party of its channel (the customer, or
 *     the members of the seller); an internal note's file, by the team only;
 *   - the proof of a refund, by the customer of the order;
 *   - everything, by an administrator who passed the second factor.
 *
 * In every other case the file does not exist for the caller: the answer for
 * "not yours" is the same as for "no such file".
 */
export async function authorizeFileRead(principal: Principal, fileId: string): Promise<ReadableFile> {
  if (!UUID.test(fileId)) throw new NotFoundError();

  const file = await getDb().storedFile.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      storageKey: true,
      contentType: true,
      byteSize: true,
      originalName: true,
      document: { select: { customerId: true, sellerCompanyId: true } },
      // A supporting document of a seller file: administrators only (§6 of the specification).
      sellerDocument: { select: { id: true } },
      paymentProofs: { select: { order: { select: { customerId: true } } } },
      deliveryProofs: { select: { order: { select: { customerId: true } } } },
      payoutProofs: { select: { sellerCompanyId: true } },
      claimMessageAttachments: { select: { channel: true, claim: { select: { order: { select: { customerId: true, sellerCompanyId: true } } } } } },
      refundProofs: { select: { payment: { select: { order: { select: { customerId: true } } } } } },
      deliveryEventAttachments: { select: { status: true, delivery: { select: { order: { select: { customerId: true, sellerCompanyId: true } } } } } },
      listingMedia: {
        select: {
          listingRevisionId: true,
          revision: {
            select: {
              vehicle: {
                select: {
                  sellerCompanyId: true,
                  publicationStatus: true,
                  currentRevisionId: true,
                  category: { select: { isActive: true } },
                  sellerCompany: { select: { status: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!file) throw new NotFoundError();
  if (file.sellerDocument && !can.administer(principal)) throw new NotFoundError();

  // The same condition as the public catalogue: what it shows, anyone may open.
  const isPublic = file.listingMedia.some(
    (media) =>
      media.revision.vehicle.publicationStatus === "APPROVED" &&
      media.revision.vehicle.currentRevisionId === media.listingRevisionId &&
      media.revision.vehicle.category.isActive &&
      media.revision.vehicle.sellerCompany.status === "ACTIVE",
  );

  const customerIds = [
    file.document?.customerId,
    ...file.paymentProofs.map((payment) => payment.order.customerId),
    ...file.deliveryProofs.map((delivery) => delivery.order.customerId),
    ...file.deliveryEventAttachments.map((event) => event.delivery.order.customerId),
    ...file.claimMessageAttachments.filter((message) => message.channel === "CUSTOMER").map((message) => message.claim.order.customerId),
    ...file.refundProofs.map((refund) => refund.payment.order.customerId),
  ];
  const sellerCompanyIds = [
    file.document?.sellerCompanyId,
    ...file.payoutProofs.map((payout) => payout.sellerCompanyId),
    ...file.deliveryEventAttachments.filter((event) => event.status === "COLLECTED").map((event) => event.delivery.order.sellerCompanyId),
    ...file.listingMedia.map((media) => media.revision.vehicle.sellerCompanyId),
    ...file.claimMessageAttachments.filter((message) => message.channel === "SELLER").map((message) => message.claim.order.sellerCompanyId),
  ];

  const allowed =
    isPublic ||
    can.administer(principal) ||
    customerIds.some((customerId) => customerId && can.viewCustomerResource(principal, customerId)) ||
    sellerCompanyIds.some((companyId) => companyId && can.viewSellerResource(principal, companyId));
  if (!allowed) throw new NotFoundError();

  return {
    id: file.id,
    storageKey: file.storageKey,
    contentType: file.contentType,
    byteSize: file.byteSize,
    originalName: file.originalName,
    isPublic,
  };
}
