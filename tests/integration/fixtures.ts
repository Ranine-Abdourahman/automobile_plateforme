/**
 * Builders for integration tests. Each one writes the smallest valid rows for
 * its object and returns them; a test overrides only what it is about.
 * Everything is fictitious: `example.test` addresses, demo names.
 */
import { type Prisma, getDb } from "@/core/db/client";
import { type ConstraintViolation, readConstraintViolation } from "@/core/db/constraint-violation";
import type { DbTransaction } from "@/core/db/transaction";
import { generatePublicReference } from "@/core/references/public-reference";
import type {
  CustomerProfile,
  Order,
  Payment,
  SellerCompany,
  SellerLedgerEntry,
  User,
  Vehicle,
} from "@/generated/prisma/client";

const db = getDb();

/** PostgreSQL SQLSTATEs of the rules the schema tests exercise. */
export const SQLSTATE = {
  unique: "23505",
  foreignKey: "23503",
  /** A DELETE refused because another row still refers to the row (PostgreSQL 18). */
  restrict: "23001",
  check: "23514",
  exclusion: "23P01",
} as const;

let sequence = 0;
function next(): number {
  sequence += 1;
  return sequence;
}

/** A syntactically valid 17-character VIN, different at every call. */
export function fakeVin(): string {
  return `VF1TEST${String(next()).padStart(10, "0")}`;
}

const MINUTE = 60_000;
export function minutesFromNow(minutes: number): Date {
  return new Date(Date.now() + minutes * MINUTE);
}

/**
 * Runs a write the database must refuse and returns the rule that refused it.
 * Fails when the write is accepted, or when it fails for another reason.
 */
export async function violation(write: PromiseLike<unknown>): Promise<ConstraintViolation> {
  try {
    await write;
  } catch (error) {
    const refused = readConstraintViolation(error);
    if (refused) return refused;
    throw error;
  }
  throw new Error("The database accepted a write it was expected to refuse.");
}

/**
 * Runs every work at the same time, each in its own transaction on its own
 * connection. No work starts writing before all transactions are open, so the
 * writes really overlap. Returns one outcome per work, in order.
 */
export function runConcurrently(
  works: Array<(tx: DbTransaction) => Promise<unknown>>,
  isolationLevel?: Prisma.TransactionIsolationLevel,
): Promise<PromiseSettledResult<unknown>[]> {
  let open = 0;
  let release: () => void = () => undefined;
  const allOpen = new Promise<void>((resolve) => {
    release = resolve;
  });

  return Promise.allSettled(
    works.map((work) =>
      db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT 1`;
          open += 1;
          if (open === works.length) release();
          await allOpen;
          return work(tx);
        },
        { isolationLevel, maxWait: 10_000, timeout: 15_000 },
      ),
    ),
  );
}

export function rejections(outcomes: PromiseSettledResult<unknown>[]): unknown[] {
  return outcomes.flatMap((outcome) => (outcome.status === "rejected" ? [outcome.reason] : []));
}

// ─── Reference data ──────────────────────────────────────────

export async function createCurrency(code = "DJF", minorUnitDigits = 0) {
  return db.currency.upsert({ where: { code }, create: { code, minorUnitDigits }, update: {} });
}

export async function createPaymentMethod(overrides: Partial<Prisma.PaymentMethodUncheckedCreateInput> = {}) {
  return db.paymentMethod.create({
    data: { code: `demo_method_${next()}`, labels: { fr: "Virement (démo)" }, ...overrides },
  });
}

export async function createCategory(overrides: Partial<Prisma.VehicleCategoryUncheckedCreateInput> = {}) {
  return db.vehicleCategory.create({
    data: { code: `demo-category-${next()}`, labels: { fr: "Catégorie (démo)" }, identifierType: "VIN", ...overrides },
  });
}

export async function createStoredFile(overrides: Partial<Prisma.StoredFileUncheckedCreateInput> = {}) {
  return db.storedFile.create({
    data: { storageKey: `demo/file-${next()}.pdf`, contentType: "application/pdf", byteSize: 1024n, ...overrides },
  });
}

// ─── Identity ────────────────────────────────────────────────

export async function createAdmin(overrides: Partial<Prisma.UserUncheckedCreateInput> = {}): Promise<User> {
  const n = next();
  return db.user.create({
    data: { email: `admin-${n}@example.test`, role: "ADMIN", fullName: `Admin Démo ${n}`, ...overrides },
  });
}

export type CustomerFixture = { user: User; profile: CustomerProfile; id: string };

export async function createCustomer(overrides: Partial<Prisma.UserUncheckedCreateInput> = {}): Promise<CustomerFixture> {
  const n = next();
  const user = await db.user.create({
    data: { email: `client-${n}@example.test`, role: "CUSTOMER", fullName: `Client Démo ${n}`, ...overrides },
  });
  const profile = await db.customerProfile.create({ data: { userId: user.id } });
  return { user, profile, id: user.id };
}

export async function createApplication(overrides: Partial<Prisma.SellerApplicationUncheckedCreateInput> = {}) {
  const n = next();
  return db.sellerApplication.create({
    data: {
      companyName: `Garage Démo ${n}`,
      email: `vendeur-${n}@example.test`,
      phone: "+25377000000",
      ...overrides,
    },
  });
}

export type SellerFixture = { company: SellerCompany; user: User; admin: User; id: string };

/** An admitted seller: accepted application, activated company, one user. */
export async function createSeller(
  overrides: Partial<Prisma.SellerCompanyUncheckedCreateInput> = {},
): Promise<SellerFixture> {
  const admin = await createAdmin();
  const application = await createApplication({ status: "ACCEPTED", decidedById: admin.id, decidedAt: new Date() });
  const company = await db.sellerCompany.create({
    data: {
      applicationId: application.id,
      status: "ACTIVE",
      legalName: application.companyName,
      contactEmail: application.email,
      submittedAt: new Date(),
      activatedAt: new Date(),
      activatedById: admin.id,
      ...overrides,
    },
  });
  const user = await db.user.create({
    data: {
      email: application.email,
      role: "SELLER",
      fullName: `Représentant ${application.companyName}`,
      sellerCompanyId: company.id,
    },
  });
  return { company, user, admin, id: company.id };
}

// ─── Catalogue ───────────────────────────────────────────────

export type VehicleFixture = { vehicle: Vehicle; revisionId: string; seller: SellerFixture; id: string };

/**
 * A vehicle that is on sale: approved, available, with its approved revision
 * priced 1 000 000 DJF. Pass `seller` to give several vehicles the same owner.
 */
export async function createVehicle(
  options: { seller?: SellerFixture; vehicle?: Partial<Prisma.VehicleUncheckedCreateInput> } = {},
): Promise<VehicleFixture> {
  const seller = options.seller ?? (await createSeller());
  const currency = await createCurrency();
  const categoryId = options.vehicle?.categoryId ?? (await createCategory()).id;

  const draft = await db.vehicle.create({
    data: {
      reference: generatePublicReference("vehicle"),
      sellerCompanyId: seller.id,
      identifierType: "VIN",
      identifier: fakeVin(),
      ...options.vehicle,
      categoryId,
      publicationStatus: "DRAFT",
    },
  });
  const revision = await db.listingRevision.create({
    data: {
      vehicleId: draft.id,
      revisionNumber: 1,
      status: "APPROVED",
      brand: "Marque Démo",
      modelName: "Modèle Démo",
      modelYear: 2022,
      condition: "USED",
      description: "Véhicule fictif pour les tests.",
      priceAmountMinor: 1_000_000n,
      currencyCode: currency.code,
      submittedAt: new Date(),
      createdById: seller.user.id,
    },
  });
  const vehicle = await db.vehicle.update({
    where: { id: draft.id },
    data: { currentRevisionId: revision.id, publicationStatus: options.vehicle?.publicationStatus ?? "APPROVED" },
  });
  return { vehicle, revisionId: revision.id, seller, id: vehicle.id };
}

// ─── Commerce ────────────────────────────────────────────────

/** Columns of an order for a vehicle and a customer: frozen copies of the sale. */
export function orderData(
  vehicle: VehicleFixture,
  customer: CustomerFixture,
  overrides: Partial<Prisma.OrderUncheckedCreateInput> = {},
): Prisma.OrderUncheckedCreateInput {
  return {
    reference: generatePublicReference("order"),
    customerId: customer.id,
    vehicleId: vehicle.id,
    sellerCompanyId: vehicle.seller.id,
    listingRevisionId: vehicle.revisionId,
    currencyCode: "DJF",
    vehiclePriceAmountMinor: 1_000_000n,
    vehicleSnapshot: { reference: vehicle.vehicle.reference, brand: "Marque Démo", model: "Modèle Démo" },
    sellerSnapshot: { legalName: vehicle.seller.company.legalName },
    customerSnapshot: { fullName: customer.user.fullName, email: customer.user.email },
    termsSnapshot: { payment: "Conditions fictives", delivery: "Conditions fictives" },
    termsAcceptedAt: new Date(),
    ...overrides,
  };
}

export type SaleFixture = {
  order: Order;
  vehicle: VehicleFixture;
  customer: CustomerFixture;
  seller: SellerFixture;
  admin: User;
};

/** One order of 1 000 000 DJF with its vehicle, seller and customer. */
export async function createSale(
  options: { vehicle?: VehicleFixture; customer?: CustomerFixture; order?: Partial<Prisma.OrderUncheckedCreateInput> } = {},
): Promise<SaleFixture> {
  const vehicle = options.vehicle ?? (await createVehicle());
  const customer = options.customer ?? (await createCustomer());
  const order = await db.order.create({ data: orderData(vehicle, customer, options.order) });
  return { order, vehicle, customer, seller: vehicle.seller, admin: vehicle.seller.admin };
}

export function reservationData(
  vehicle: VehicleFixture,
  customer: CustomerFixture,
  overrides: Partial<Prisma.ReservationUncheckedCreateInput> = {},
): Prisma.ReservationUncheckedCreateInput {
  return { vehicleId: vehicle.id, customerId: customer.id, expiresAt: minutesFromNow(60), ...overrides };
}

// ─── Finance ─────────────────────────────────────────────────

export async function paymentData(
  sale: SaleFixture,
  overrides: Partial<Prisma.PaymentUncheckedCreateInput> = {},
): Promise<Prisma.PaymentUncheckedCreateInput> {
  return {
    reference: generatePublicReference("payment"),
    orderId: sale.order.id,
    currencyCode: sale.order.currencyCode,
    amountMinor: 1_000_000n,
    paymentMethodId: overrides.paymentMethodId ?? (await createPaymentMethod()).id,
    recordedById: sale.customer.id,
    ...overrides,
  };
}

/** A payment the administrator confirmed: funds received. */
export async function createConfirmedPayment(
  sale: SaleFixture,
  overrides: Partial<Prisma.PaymentUncheckedCreateInput> = {},
): Promise<Payment> {
  return db.payment.create({
    data: await paymentData(sale, {
      status: "CONFIRMED",
      externalReference: `VIR-${next()}`,
      confirmedById: sale.admin.id,
      confirmedAt: new Date(),
      ...overrides,
    }),
  });
}

export function refundData(
  payment: Payment,
  requestedById: string,
  overrides: Partial<Prisma.RefundUncheckedCreateInput> = {},
): Prisma.RefundUncheckedCreateInput {
  return {
    reference: generatePublicReference("refund"),
    paymentId: payment.id,
    orderId: payment.orderId,
    currencyCode: payment.currencyCode,
    amountMinor: 100_000n,
    reason: "Motif fictif",
    requestedById,
    ...overrides,
  };
}

/** A refund already sent: approved, then executed with its transfer reference (lot 19). */
export function executedRefundData(
  payment: Payment,
  adminId: string,
  overrides: Partial<Prisma.RefundUncheckedCreateInput> = {},
): Prisma.RefundUncheckedCreateInput {
  return refundData(payment, adminId, {
    status: "EXECUTED",
    approvedById: adminId,
    approvedAt: new Date(),
    executedById: adminId,
    executedAt: new Date(),
    executionReference: `REMB-${next()}`,
    ...overrides,
  });
}

/** The gross amount of a sale, credited to the seller's account. */
export async function createSaleEntry(
  sale: SaleFixture,
  overrides: Partial<Prisma.SellerLedgerEntryUncheckedCreateInput> = {},
): Promise<SellerLedgerEntry> {
  return db.sellerLedgerEntry.create({
    data: {
      sellerCompanyId: sale.seller.id,
      currencyCode: sale.order.currencyCode,
      entryType: "SALE",
      amountMinor: 1_000_000n,
      orderId: sale.order.id,
      ...overrides,
    },
  });
}

export async function createPayout(
  seller: SellerFixture,
  overrides: Partial<Prisma.PayoutUncheckedCreateInput> = {},
) {
  const currency = await createCurrency();
  return db.payout.create({
    data: {
      reference: generatePublicReference("payout"),
      sellerCompanyId: seller.id,
      currencyCode: currency.code,
      ...overrides,
    },
  });
}

export async function createPayoutDetails(
  seller: SellerFixture,
  overrides: Partial<Prisma.SellerPayoutDetailsUncheckedCreateInput> = {},
) {
  return db.sellerPayoutDetails.create({
    data: {
      sellerCompanyId: seller.id,
      accountHolderName: seller.company.legalName,
      institutionName: "Banque Démo",
      accountIdentifier: `DEMO-${next()}`,
      ...overrides,
    },
  });
}

/** Payout details an administrator validated: the only ones a payout may be approved on. */
export async function createValidatedPayoutDetails(seller: SellerFixture) {
  return createPayoutDetails(seller, { status: "VALIDATED", validatedById: seller.admin.id, validatedAt: new Date() });
}

export function allocationData(payout: { id: string; sellerCompanyId: string; currencyCode: string }, entry: SellerLedgerEntry) {
  return {
    payoutId: payout.id,
    ledgerEntryId: entry.id,
    sellerCompanyId: payout.sellerCompanyId,
    currencyCode: payout.currencyCode,
  };
}
