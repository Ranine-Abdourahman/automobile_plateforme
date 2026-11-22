import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { signIn } from "@/modules/identity";
import { seedDemoData } from "../../prisma/seed/demo-data";

const db = getDb();

async function rowCounts() {
  const tables = await db.$queryRaw<Array<{ name: string }>>`
    SELECT tablename AS name FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename`;
  const counts: Record<string, number> = {};
  for (const { name } of tables) {
    const [row] = await db.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM "${name}"`);
    counts[name] = row?.n ?? 0;
  }
  return counts;
}

describe("demo data", () => {
  it("gives one vehicle on sale per proposed category, each with the fields of its category", async () => {
    await seedDemoData(db);

    const categories = await db.vehicleCategory.findMany({
      include: { vehicles: { include: { currentRevision: { include: { attributeValues: true } } } }, attributes: true },
      orderBy: { sortOrder: "asc" },
    });

    expect(categories.map((category) => category.code)).toEqual([
      "car-suv",
      "pickup-van",
      "truck",
      "bus-minibus",
      "motorcycle",
      "machinery",
    ]);
    for (const category of categories) {
      expect(category.vehicles).toHaveLength(1);
      const [vehicle] = category.vehicles;
      expect(vehicle?.publicationStatus).toBe("APPROVED");
      expect(vehicle?.commercialStatus).toBe("AVAILABLE");
      expect(vehicle?.currentRevision?.attributeValues).toHaveLength(category.attributes.length);
    }
  });

  it("identifies a machine by a serial number, not by a car VIN", async () => {
    await seedDemoData(db);

    const machine = await db.vehicle.findFirstOrThrow({ where: { category: { code: "machinery" } } });

    expect(machine.identifierType).toBe("SERIAL_NUMBER");
    expect(machine.identifier).not.toMatch(/^[A-HJ-NPR-Z0-9]{17}$/);
  });

  it("changes nothing when it runs a second time", async () => {
    await seedDemoData(db);
    const first = await rowCounts();

    await seedDemoData(db);

    expect(await rowCounts()).toEqual(first);
  });

  it("is recognisably fictitious: reserved e-mail domain and demo names", async () => {
    await seedDemoData(db);

    const users = await db.user.findMany();
    const companies = await db.sellerCompany.findMany();
    const vehicles = await db.vehicle.findMany();

    expect(users.length).toBeGreaterThanOrEqual(3);
    expect(users.every((user) => user.email.endsWith("@example.test"))).toBe(true);
    expect(companies.every((company) => /démo/i.test(company.legalName))).toBe(true);
    expect(vehicles.every((vehicle) => vehicle.reference.startsWith("VEH-DEMO"))).toBe(true);
  });

  it("creates no password unless one is chosen locally", async () => {
    const summary = await seedDemoData(db);

    expect(summary.passwordsSet).toBe(0);
    expect(await db.userCredential.count()).toBe(0);
  });

  it("gives the demo accounts the password chosen locally, and keeps it at the next run", async () => {
    const first = await seedDemoData(db, { demoPassword: "mot-de-passe-demo-1" });
    const second = await seedDemoData(db, { demoPassword: "un-autre-mot-de-passe-2" });

    expect(first.passwordsSet).toBe(2);
    expect(second.passwordsSet).toBe(0);
    await expect(signIn({ email: "client@example.test", password: "mot-de-passe-demo-1", ip: null })).resolves.toMatchObject({
      role: "CUSTOMER",
      next: "ready",
    });
  });

  it("decides nothing for the business: no rate, fee, payment method, setting, reservation or sale", async () => {
    await seedDemoData(db);

    const counts = await rowCounts();
    const undecided = [
      "commission_rules",
      "commission_snapshots",
      "payment_methods",
      "platform_settings",
      "quote_version_fees",
      "order_fees",
      "reservations",
      "orders",
      "payments",
      "refunds",
      "payouts",
      "seller_ledger_entries",
    ];

    expect(undecided.filter((table) => counts[table] !== 0)).toEqual([]);
  });
});
