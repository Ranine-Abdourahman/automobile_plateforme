import { recordAudit } from "@/core/audit/audit-log";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import type { DbTransaction } from "@/core/db/transaction";
import { ConflictError, ValidationError } from "@/core/errors/app-error";
import { hashPassword } from "@/core/security/password-hash";
import { assertAcceptablePassword } from "./passwords";
import { type IssuedSession, createAccountSession } from "./sessions";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Creates a customer account and signs it in (lot 13, CLI-05), inside the
 * caller's transaction. The address is not proven yet: the caller sends the
 * verification code in the same transaction, and nothing that commits the
 * customer (a request, an acceptance) is allowed before the code is given.
 */
export async function createCustomerAccount(
  tx: DbTransaction,
  input: { email: string; fullName: string; password: string; phone: string | null; locale: string | null },
  now: Date = new Date(),
): Promise<{ userId: string; email: string; session: IssuedSession }> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim().replace(/\s+/g, " ");
  const fieldErrors: Record<string, string[]> = {};
  if (!email) fieldErrors.email = ["L’adresse e-mail est obligatoire."];
  else if (email.length > 254 || !EMAIL.test(email)) fieldErrors.email = ["Adresse e-mail invalide."];
  if (!fullName || fullName.length > 200) fieldErrors.fullName = ["Indiquez votre nom complet."];
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);
  assertAcceptablePassword(input.password, "password");
  const passwordHash = await hashPassword(input.password);

  let user: { id: string };
  try {
    user = await tx.user.create({
      data: { email, role: "CUSTOMER", fullName, phone: input.phone, locale: input.locale, createdAt: now },
      select: { id: true },
    });
  } catch (error) {
    if (readConstraintViolation(error)?.constraint === "users_email_key") {
      throw new ConflictError("Un compte existe déjà avec cette adresse. Connectez-vous, ou utilisez « Mot de passe oublié ».", { cause: error });
    }
    throw error;
  }
  await tx.userCredential.create({ data: { userId: user.id, passwordHash, passwordChangedAt: now } });
  await tx.customerProfile.create({ data: { userId: user.id, createdAt: now } });
  await recordAudit(tx, { actorId: user.id, action: "identity.customer_account.created", entityType: "user", entityId: user.id });
  const session = await createAccountSession(tx, { id: user.id, role: "CUSTOMER" }, now);
  return { userId: user.id, email, session };
}
