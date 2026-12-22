/**
 * An administrator who forgot the password gets a new one from the server
 * (`pnpm admin:reset-password`): the second factor stays, the sessions end.
 */
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { NotFoundError, ValidationError } from "@/core/errors/app-error";
import { resetAdministratorPassword, signIn } from "@/modules/identity";
import { createAdmin, createCustomer } from "../fixtures";
import { PASSWORD, givePassword } from "./helpers";

const db = getDb();
const IP = "203.0.113.21";
const NEW_PASSWORD = "nouveau-mot-de-passe-fictif";

describe("resetAdministratorPassword", () => {
  it("replaces the password, ends the sessions, lifts the lock and keeps the second factor", async () => {
    const admin = await createAdmin();
    await givePassword(admin);
    await db.userSecondFactor.create({ data: { userId: admin.id, secretCiphertext: "v1.fictitious.ciphertext.value", confirmedAt: new Date(), lastUsedStep: 1n } });
    await signIn({ email: admin.email, password: PASSWORD, ip: IP });
    for (let n = 0; n < 5; n++) await signIn({ email: admin.email, password: "oublié-oublié", ip: IP }).catch(() => undefined);
    await expect(signIn({ email: admin.email, password: PASSWORD, ip: IP })).rejects.toThrow(/Trop de tentatives/);

    expect(await resetAdministratorPassword({ email: ` ${admin.email.toUpperCase()} `, password: NEW_PASSWORD })).toEqual({ userId: admin.id, sessions: 1 });

    await expect(signIn({ email: admin.email, password: PASSWORD, ip: IP })).rejects.toThrow("Adresse e-mail ou mot de passe incorrect.");
    expect((await signIn({ email: admin.email, password: NEW_PASSWORD, ip: IP })).next).toBe("second_factor");
    const audit = await db.auditLog.findMany({ where: { action: "identity.password.reset" } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actorId: null, entityId: admin.id });
    expect(JSON.stringify(audit[0])).not.toContain(NEW_PASSWORD);
  });

  it("refuses a short password, an unknown address, a customer and an administrator without a password", async () => {
    const admin = await createAdmin();
    await givePassword(admin);
    const customer = await createCustomer();
    await givePassword(customer.user);
    const demo = await createAdmin();

    await expect(resetAdministratorPassword({ email: admin.email, password: "court" })).rejects.toBeInstanceOf(ValidationError);
    for (const email of ["personne@example.test", customer.user.email, demo.email]) {
      await expect(resetAdministratorPassword({ email, password: NEW_PASSWORD })).rejects.toBeInstanceOf(NotFoundError);
    }
    expect((await signIn({ email: admin.email, password: PASSWORD, ip: IP })).next).toBe("second_factor_enrollment");
    expect(await db.auditLog.count({ where: { action: "identity.password.reset" } })).toBe(0);
  });
});
