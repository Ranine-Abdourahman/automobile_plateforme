/**
 * Rules of the review of seller applications (lot 06): internal notes and
 * final decisions.
 */
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { SQLSTATE, createAdmin, createApplication, violation } from "../fixtures";

const db = getDb();

async function note(body = "Appel au gérant, rappel prévu demain.") {
  const [application, admin] = await Promise.all([createApplication(), createAdmin()]);
  return db.sellerApplicationNote.create({ data: { applicationId: application.id, authorId: admin.id, channel: "PHONE", body } });
}

describe("internal notes of an application", () => {
  it("say something", async () => {
    expect(await violation(note("   "))).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_application_notes_body_check" });
  });

  it("stay within a size a person reads", async () => {
    expect(await violation(note("x".repeat(4001)))).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_application_notes_body_check" });
    await expect(note("x".repeat(4000))).resolves.toBeTruthy();
  });

  it("are never changed nor removed", async () => {
    const written = await note();

    const changed = await violation(db.sellerApplicationNote.update({ where: { id: written.id }, data: { body: "Autre chose." } }));
    const removed = await violation(db.sellerApplicationNote.delete({ where: { id: written.id } }));

    expect(changed).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_application_notes_permanent" });
    expect(removed).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_application_notes_permanent" });
  });
});

describe("language of an application", () => {
  it("is one of the launch languages", async () => {
    expect(await violation(createApplication({ locale: "de" }))).toEqual({
      sqlState: SQLSTATE.check,
      constraint: "seller_applications_locale_check",
    });
    await expect(createApplication({ locale: "en" })).resolves.toBeTruthy();
  });
});

describe("decision on an application", () => {
  it("is final once rejected", async () => {
    const admin = await createAdmin();
    const application = await createApplication({
      status: "REJECTED",
      decidedById: admin.id,
      decidedAt: new Date(),
      decisionReason: "Activité hors du périmètre.",
    });

    const reopened = await violation(db.sellerApplication.update({ where: { id: application.id }, data: { status: "IN_REVIEW" } }));

    expect(reopened).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_applications_final_status" });
  });

  it("lets an application under review move on", async () => {
    const application = await createApplication({ status: "IN_REVIEW" });

    await expect(db.sellerApplication.update({ where: { id: application.id }, data: { status: "INFO_REQUESTED" } })).resolves.toBeTruthy();
  });
});
