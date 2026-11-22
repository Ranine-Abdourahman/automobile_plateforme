import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { ConflictError, NotFoundError, ServiceUnavailableError, TooManyRequestsError, ValidationError } from "@/core/errors/app-error";
import { decryptSecret } from "@/core/security/secret-box";
import { totpCode } from "@/core/security/totp";
import {
  type Principal,
  beginSecondFactorEnrollment,
  can,
  confirmSecondFactorEnrollment,
  createAdministrator,
  resolvePrincipal,
  signIn,
  verifySecondFactor,
} from "@/modules/identity";
import { createAdmin, createCustomer } from "../fixtures";
import { ENCRYPTION_KEY, PASSWORD, givePassword } from "./helpers";

const db = getDb();
const IP = "203.0.113.10";
const deps = { encryptionKey: ENCRYPTION_KEY, issuer: "Marketplace (test)" };

async function signedInAdmin() {
  const admin = await givePassword(await createAdmin());
  const session = await signIn({ email: admin.email, password: PASSWORD, ip: IP });
  const principal = await resolvePrincipal(session.sessionToken);
  return { admin, session, principal };
}

/** An administrator whose authenticator app is set up, signed in again without the code yet. */
async function enrolledAdmin() {
  const first = await signedInAdmin();
  const { secret } = await beginSecondFactorEnrollment(first.principal, deps);
  const { recoveryCodes } = await confirmSecondFactorEnrollment(first.principal, totpCode(secret, Date.now()), deps);
  const session = await signIn({ email: first.admin.email, password: PASSWORD, ip: IP });
  const principal = await resolvePrincipal(session.sessionToken);
  return { admin: first.admin, secret, recoveryCodes, session, principal, firstSession: first.session };
}

describe("setting up the authenticator app", () => {
  it("gives the administrator a secret to enter in the app, stored encrypted", async () => {
    const { admin, principal } = await signedInAdmin();

    const { secret, uri } = await beginSecondFactorEnrollment(principal, deps);

    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(uri).toContain(`secret=${secret}`);
    expect(decodeURIComponent(uri)).toContain(admin.email);
    const stored = await db.userSecondFactor.findUniqueOrThrow({ where: { userId: admin.id } });
    expect(stored.secretCiphertext).not.toContain(secret);
    expect(stored.confirmedAt).toBeNull();
  });

  it("ties the stored secret to its account: copied to another row, it cannot be read", async () => {
    const { admin, principal } = await signedInAdmin();
    const { secret } = await beginSecondFactorEnrollment(principal, deps);

    const stored = await db.userSecondFactor.findUniqueOrThrow({ where: { userId: admin.id } });

    expect(decryptSecret(stored.secretCiphertext, ENCRYPTION_KEY, admin.id)).toBe(secret);
    expect(() => decryptSecret(stored.secretCiphertext, ENCRYPTION_KEY, "another-account")).toThrow();
  });

  it("gives no administrator rights before the app has proved it works", async () => {
    const { principal, session } = await signedInAdmin();
    await beginSecondFactorEnrollment(principal, deps);

    expect(can.administer(await resolvePrincipal(session.sessionToken))).toBe(false);
  });

  it("is confirmed by a code of the app, which opens the administrator rights and gives recovery codes", async () => {
    const { admin, principal, session } = await signedInAdmin();
    const { secret } = await beginSecondFactorEnrollment(principal, deps);

    const { recoveryCodes } = await confirmSecondFactorEnrollment(principal, totpCode(secret, Date.now()), deps);

    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    expect(can.administer(await resolvePrincipal(session.sessionToken))).toBe(true);
    const stored = await db.userRecoveryCode.findMany({ where: { userId: admin.id } });
    expect(stored).toHaveLength(10);
    expect(recoveryCodes.some((code) => JSON.stringify(stored).includes(code))).toBe(false);
    expect(await db.auditLog.count({ where: { action: "identity.second_factor.enabled", entityId: admin.id } })).toBe(1);
  });

  it("refuses a wrong code and leaves the factor inactive", async () => {
    const { admin, principal } = await signedInAdmin();
    await beginSecondFactorEnrollment(principal, deps);

    await expect(confirmSecondFactorEnrollment(principal, "000000", deps)).rejects.toBeInstanceOf(ValidationError);
    expect((await db.userSecondFactor.findUniqueOrThrow({ where: { userId: admin.id } })).confirmedAt).toBeNull();
  });

  it("cannot be replaced once confirmed without going through its removal", async () => {
    const { principal } = await enrolledAdmin();

    await expect(beginSecondFactorEnrollment(principal, deps)).rejects.toBeInstanceOf(ConflictError);
  });

  it("says plainly when the server has no encryption key", async () => {
    const { principal } = await signedInAdmin();

    const attempt = beginSecondFactorEnrollment(principal, { ...deps, encryptionKey: undefined });

    await expect(attempt).rejects.toBeInstanceOf(ServiceUnavailableError);
    expect(await db.userSecondFactor.count()).toBe(0);
  });

  it("does not exist for a customer or a seller", async () => {
    const customer = await createCustomer();
    await givePassword(customer.user);
    const session = await signIn({ email: customer.user.email, password: PASSWORD, ip: IP });
    const principal = await resolvePrincipal(session.sessionToken);

    await expect(beginSecondFactorEnrollment(principal, deps)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("signing in as an administrator", () => {
  it("asks for the code at every new session", async () => {
    const { session, principal } = await enrolledAdmin();

    expect(session.next).toBe("second_factor");
    expect(principal).toMatchObject({ kind: "admin", secondFactor: "required" });
    expect(can.administer(principal)).toBe(false);
  });

  it("opens the administrator rights with the current code of the app", async () => {
    const { secret, session, principal } = await enrolledAdmin();

    await verifySecondFactor(principal, totpCode(secret, Date.now() + 30_000), deps);

    expect(can.administer(await resolvePrincipal(session.sessionToken))).toBe(true);
  });

  it("leaves a trace each time a session passes the second factor", async () => {
    const { admin, secret, principal } = await enrolledAdmin();

    await verifySecondFactor(principal, totpCode(secret, Date.now() + 30_000), deps);

    const trace = await db.auditLog.findFirstOrThrow({ where: { action: "identity.second_factor.verified" } });
    expect(trace).toMatchObject({ actorId: admin.id, entityType: "user", entityId: admin.id });
    expect(trace.metadata).toEqual({ sessionId: principal.kind === "admin" ? principal.sessionId : null });
  });

  it("refuses a code that was already used, even in another session", async () => {
    const { admin, secret, principal } = await enrolledAdmin();
    const code = totpCode(secret, Date.now() + 30_000);
    await verifySecondFactor(principal, code, deps);
    const other = await signIn({ email: admin.email, password: PASSWORD, ip: IP });
    const otherPrincipal = await resolvePrincipal(other.sessionToken);

    await expect(verifySecondFactor(otherPrincipal, code, deps)).rejects.toBeInstanceOf(ValidationError);
    expect(can.administer(await resolvePrincipal(other.sessionToken))).toBe(false);
  });

  it("accepts a recovery code once, and leaves a trace", async () => {
    const { admin, recoveryCodes, session, principal } = await enrolledAdmin();
    const [code = ""] = recoveryCodes;

    await verifySecondFactor(principal, code.toLowerCase(), deps);

    expect(can.administer(await resolvePrincipal(session.sessionToken))).toBe(true);
    const other = await signIn({ email: admin.email, password: PASSWORD, ip: IP });
    const otherPrincipal: Principal = await resolvePrincipal(other.sessionToken);
    await expect(verifySecondFactor(otherPrincipal, code, deps)).rejects.toBeInstanceOf(ValidationError);
    expect(await db.auditLog.count({ where: { action: "identity.second_factor.recovery_code_used" } })).toBe(1);
  });

  it("slows down guessing of the code", async () => {
    const { secret, principal } = await enrolledAdmin();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await verifySecondFactor(principal, "000000", deps).catch(() => undefined);
    }

    const attempt = verifySecondFactor(principal, totpCode(secret, Date.now() + 30_000), deps);

    await expect(attempt).rejects.toBeInstanceOf(TooManyRequestsError);
  });
});

describe("creating an administrator", () => {
  const input = { email: "Nouvel.Admin@Example.test ", fullName: "Nouvel Admin", password: "un-mot-de-passe-solide-9" };

  it("creates the account with the password that was typed, and no other way in", async () => {
    const admin = await createAdministrator(input);

    expect(admin).toMatchObject({ email: "nouvel.admin@example.test", role: "ADMIN" });
    const session = await signIn({ email: "nouvel.admin@example.test", password: input.password, ip: IP });
    expect(session.next).toBe("second_factor_enrollment");
    const trace = await db.auditLog.findFirstOrThrow({ where: { action: "identity.admin.created" } });
    expect(trace).toMatchObject({ actorId: null, entityId: admin.id });
    expect(JSON.stringify(trace)).not.toContain(input.password);
  });

  it("refuses a password that is too short, and creates nothing", async () => {
    await expect(createAdministrator({ ...input, password: "court" })).rejects.toBeInstanceOf(ValidationError);
    expect(await db.user.count()).toBe(0);
  });

  it("refuses an address that already has an account", async () => {
    await createAdministrator(input);

    await expect(createAdministrator(input)).rejects.toBeInstanceOf(ConflictError);
    expect(await db.user.count()).toBe(1);
  });
});
