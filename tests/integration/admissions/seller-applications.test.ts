import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { TooManyRequestsError, ValidationError } from "@/core/errors/app-error";
import { createAdmin } from "../fixtures";
import { getAdmissionCounts, normalizePhone, submitSellerApplication } from "@/modules/admissions";

const db = getDb();
const VALID = { companyName: "  Garage   Test SARL ", email: " Contact@Garage.Example.Test ", phone: "+253 77 00 00 01", ip: null };

describe("seller application", () => {
  it("records the three fields, normalised, with the status RECEIVED", async () => {
    await submitSellerApplication(VALID);

    const rows = await db.sellerApplication.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      companyName: "Garage Test SARL",
      email: "contact@garage.example.test",
      phone: "+25377000001",
      status: "RECEIVED",
    });
    expect((await getAdmissionCounts()).applicationsToReview).toBe(1);
  });

  it("accepts an address of a consumer mail domain", async () => {
    await submitSellerApplication({ ...VALID, email: "garage.test@gmail.com" });
    expect(await db.sellerApplication.count()).toBe(1);
  });

  it("does not open a second application while one is alive, and answers the same way", async () => {
    await submitSellerApplication(VALID);
    await expect(submitSellerApplication({ ...VALID, companyName: "Autre nom" })).resolves.toBeUndefined();
    expect(await db.sellerApplication.count()).toBe(1);
  });

  it("opens a new application once the previous one was rejected", async () => {
    await submitSellerApplication(VALID);
    const admin = await createAdmin();
    await db.sellerApplication.updateMany({
      data: { status: "REJECTED", decidedById: admin.id, decidedAt: new Date(), decisionReason: "Dossier fictif refusé pour le test." },
    });
    await submitSellerApplication(VALID);
    expect(await db.sellerApplication.count()).toBe(2);
  });

  it.each([
    ["company name", { companyName: "   " }, "companyName"],
    ["email", { email: "pas-une-adresse" }, "email"],
    ["phone without country code", { phone: "77 00 00 01" }, "phone"],
  ])("refuses a missing or malformed %s and writes nothing", async (_label, change, field) => {
    const refused = await submitSellerApplication({ ...VALID, ...change }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(ValidationError);
    expect(Object.keys((refused as ValidationError).fieldErrors ?? {})).toEqual([field]);
    expect(await db.sellerApplication.count()).toBe(0);
  });

  it("limits repeated submissions from the same address", async () => {
    const attempts = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      attempts.push(await submitSellerApplication(VALID).then(() => "ok", (error: unknown) => error));
    }
    expect(attempts.slice(0, 5)).toEqual(["ok", "ok", "ok", "ok", "ok"]);
    expect(attempts[5]).toBeInstanceOf(TooManyRequestsError);
  });
});

describe("normalizePhone", () => {
  it("keeps a number with its country code and removes the separators", () => {
    expect(normalizePhone("+253 77.00-00 (01)")).toBe("+25377000001");
  });
  it("refuses a number without country code or with letters", () => {
    expect(normalizePhone("77000001")).toBeNull();
    expect(normalizePhone("+253 77 AB")).toBeNull();
  });
});
