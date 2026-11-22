import { recordAudit } from "@/core/audit/audit-log";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { withTransaction } from "@/core/db/transaction";
import { ConflictError, ValidationError } from "@/core/errors/app-error";
import { hashPassword } from "@/core/security/password-hash";
import { assertAcceptablePassword } from "./passwords";
import { normalizeEmail } from "./sign-in";

export type NewAdministrator = { email: string; fullName: string; password: string };

/**
 * Creates an administrator account with the password that was typed. There is
 * no default administrator and no default password anywhere: the first one is
 * created from the server, with `pnpm admin:create`. The administrator then
 * sets up the second factor at the first sign-in.
 */
export async function createAdministrator(input: NewAdministrator): Promise<{ id: string; email: string; role: "ADMIN" }> {
  const email = normalizeEmail(input.email);
  const fullName = input.fullName.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ValidationError(undefined, { email: ["Adresse e-mail invalide."] });
  }
  if (!fullName) {
    throw new ValidationError(undefined, { fullName: ["Le nom est obligatoire."] });
  }
  assertAcceptablePassword(input.password, "password");

  const passwordHash = await hashPassword(input.password);
  try {
    return await withTransaction(async (tx) => {
      const user = await tx.user.create({
        data: { email, fullName, role: "ADMIN", emailVerifiedAt: null },
        select: { id: true, email: true },
      });
      await tx.userCredential.create({ data: { userId: user.id, passwordHash } });
      await recordAudit(tx, {
        // Created from the server, not by a signed-in account.
        actorId: null,
        action: "identity.admin.created",
        entityType: "user",
        entityId: user.id,
        metadata: { email },
      });
      return { ...user, role: "ADMIN" as const };
    });
  } catch (error) {
    if (readConstraintViolation(error)?.constraint === "users_email_key") {
      throw new ConflictError("Un compte existe déjà avec cette adresse e-mail.", { cause: error });
    }
    throw error;
  }
}
