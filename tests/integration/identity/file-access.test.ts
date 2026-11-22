/**
 * Private downloads. A file has no rights of its own: who may read it follows
 * from the row that points to it. These tests are the "seller A against seller
 * B" and "customer A against customer B" proofs for files, by direct identifier.
 */
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { NotFoundError } from "@/core/errors/app-error";
import { generatePublicReference } from "@/core/references/public-reference";
import { type Principal, authorizeFileRead } from "@/modules/identity";
import {
  type CustomerFixture,
  type SellerFixture,
  createConfirmedPayment,
  createCustomer,
  createSale,
  createSeller,
  createStoredFile,
  createVehicle,
} from "../fixtures";

const db = getDb();

const anonymous: Principal = { kind: "anonymous" };
const asCustomer = (customer: CustomerFixture): Principal => ({ kind: "customer", userId: customer.id, sessionId: "s" });
const asSeller = (
  seller: SellerFixture,
  companyStatus: Extract<Principal, { kind: "seller" }>["companyStatus"] = "ACTIVE",
): Principal => ({ kind: "seller", userId: seller.user.id, sessionId: "s", sellerCompanyId: seller.id, companyStatus });
const asAdmin = (secondFactor: Extract<Principal, { kind: "admin" }>["secondFactor"] = "verified"): Principal => ({
  kind: "admin",
  userId: "018f0000-0000-7000-8000-0000000000ad",
  sessionId: "s",
  secondFactor,
});

async function refused(principal: Principal, fileId: string): Promise<boolean> {
  return authorizeFileRead(principal, fileId).then(
    () => false,
    (error: unknown) => {
      if (error instanceof NotFoundError) return true;
      throw error;
    },
  );
}

describe("a document addressed to a customer", () => {
  async function customerDocument() {
    const sale = await createSale();
    const file = await createStoredFile();
    await db.document.create({
      data: {
        reference: generatePublicReference("document"),
        type: "ORDER_CONFIRMATION",
        fileId: file.id,
        customerId: sale.customer.id,
        orderId: sale.order.id,
      },
    });
    return { sale, file };
  }

  it("is read by that customer", async () => {
    const { sale, file } = await customerDocument();

    expect(await authorizeFileRead(asCustomer(sale.customer), file.id)).toMatchObject({ storageKey: file.storageKey });
  });

  it("does not exist for another customer, for the seller of the sale or for a visitor", async () => {
    const { sale, file } = await customerDocument();
    const stranger = await createCustomer();

    expect(await refused(asCustomer(stranger), file.id)).toBe(true);
    expect(await refused(asSeller(sale.seller), file.id)).toBe(true);
    expect(await refused(anonymous, file.id)).toBe(true);
  });

  it("is read by an administrator only once the second factor is passed", async () => {
    const { file } = await customerDocument();

    expect(await refused(asAdmin("required"), file.id)).toBe(true);
    expect(await refused(asAdmin("not_enrolled"), file.id)).toBe(true);
    expect(await authorizeFileRead(asAdmin("verified"), file.id)).toMatchObject({ id: file.id });
  });
});

describe("a document addressed to a seller", () => {
  async function sellerStatement() {
    const seller = await createSeller();
    const file = await createStoredFile();
    const statement = await db.document.create({
      data: {
        reference: generatePublicReference("document"),
        type: "SELLER_STATEMENT",
        fileId: file.id,
        sellerCompanyId: seller.id,
      },
    });
    return { seller, file, statement };
  }

  it("is read by the seller who is paid, and by no other seller", async () => {
    const { seller, file } = await sellerStatement();
    const other = await createSeller();

    expect(await authorizeFileRead(asSeller(seller), file.id)).toMatchObject({ id: file.id });
    expect(await refused(asSeller(other), file.id)).toBe(true);
  });

  it("stays readable by a suspended seller, who keeps a read-only access", async () => {
    const { seller, file } = await sellerStatement();

    expect(await authorizeFileRead(asSeller(seller, "SUSPENDED"), file.id)).toMatchObject({ id: file.id });
  });

  it("does not exist yet for a seller whose account is still pending", async () => {
    const { seller, file } = await sellerStatement();

    expect(await refused(asSeller(seller, "PENDING_VALIDATION"), file.id)).toBe(true);
  });
});

describe("the proof of a payment", () => {
  it("is read by the customer of the order, not by another customer nor by the seller", async () => {
    const sale = await createSale();
    const file = await createStoredFile();
    await createConfirmedPayment(sale, { proofFileId: file.id });
    const stranger = await createCustomer();

    expect(await authorizeFileRead(asCustomer(sale.customer), file.id)).toMatchObject({ id: file.id });
    expect(await refused(asCustomer(stranger), file.id)).toBe(true);
    expect(await refused(asSeller(sale.seller), file.id)).toBe(true);
  });
});

describe("the photo of a listing", () => {
  it("is public once it belongs to the approved revision of a published vehicle", async () => {
    const vehicle = await createVehicle();
    const file = await createStoredFile({ contentType: "image/jpeg", storageKey: "demo/photo-publique.jpg" });
    await db.listingMedia.create({ data: { listingRevisionId: vehicle.revisionId, fileId: file.id } });

    expect(await authorizeFileRead(anonymous, file.id)).toMatchObject({ id: file.id });
  });

  it("stays private while it belongs to a proposal that is not approved: only its seller and the administrator see it", async () => {
    const vehicle = await createVehicle();
    const proposal = await db.listingRevision.create({
      data: { vehicleId: vehicle.id, revisionNumber: 2, createdById: vehicle.seller.user.id },
    });
    const file = await createStoredFile({ contentType: "image/jpeg", storageKey: "demo/photo-en-attente.jpg" });
    await db.listingMedia.create({ data: { listingRevisionId: proposal.id, fileId: file.id } });
    const otherSeller = await createSeller();

    expect(await refused(anonymous, file.id)).toBe(true);
    expect(await refused(asSeller(otherSeller), file.id)).toBe(true);
    expect(await authorizeFileRead(asSeller(vehicle.seller), file.id)).toMatchObject({ id: file.id });
    expect(await authorizeFileRead(asAdmin(), file.id)).toMatchObject({ id: file.id });
  });

  it("stops being public when the vehicle is hidden", async () => {
    const vehicle = await createVehicle();
    const file = await createStoredFile({ contentType: "image/jpeg", storageKey: "demo/photo-masquee.jpg" });
    await db.listingMedia.create({ data: { listingRevisionId: vehicle.revisionId, fileId: file.id } });

    await db.vehicle.update({ where: { id: vehicle.id }, data: { publicationStatus: "HIDDEN" } });

    expect(await refused(anonymous, file.id)).toBe(true);
  });
});

describe("a file nothing points to, or an identifier that is not one", () => {
  it("does not exist for anyone but an administrator", async () => {
    const file = await createStoredFile();
    const customer = await createCustomer();

    expect(await refused(asCustomer(customer), file.id)).toBe(true);
    expect(await refused(anonymous, file.id)).toBe(true);
    expect(await authorizeFileRead(asAdmin(), file.id)).toMatchObject({ id: file.id });
  });

  it("is answered like a missing file, whatever was typed in the address", async () => {
    const customer = await createCustomer();

    expect(await refused(asCustomer(customer), "018f0000-0000-7000-8000-00000000dead")).toBe(true);
    expect(await refused(asCustomer(customer), "../../etc/passwd")).toBe(true);
    expect(await refused(asAdmin(), "pas-un-identifiant")).toBe(true);
  });
});
