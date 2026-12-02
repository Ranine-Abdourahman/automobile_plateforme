import { recordAudit } from "@/core/audit/audit-log";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import type { DbTransaction } from "@/core/db/transaction";
import { ConflictError, ValidationError } from "@/core/errors/app-error";
import { hashPassword } from "@/core/security/password-hash";
import { assertAcceptablePassword } from "./passwords";

/**
 * Creates the account of a seller during the registration (lot 09), inside the
 * caller's transaction. The caller has checked the restricted session of this
 * company's application. The account can sign in at once, to resume the file
 * later; what it may do follows from the state of its company (a company in
 * registration only has its file).
 */
export async function createSellerAccount(
  tx: DbTransaction,
  input: { sellerCompanyId: string; email: string; fullName: string; password: string; phone?: string | null },
  now: Date = new Date(),
): Promise<{ userId: string }> {
  const fullName = input.fullName.trim().replace(/\s+/g, " ");
  if (!fullName || fullName.length > 200) throw new ValidationError(undefined, { fullName: ["Indiquez votre nom complet."] });
  assertAcceptablePassword(input.password, "password");
  const passwordHash = await hashPassword(input.password);

  let user: { id: string };
  try {
    user = await tx.user.create({
      data: {
        email: input.email.trim().toLowerCase(),
        role: "SELLER",
        fullName,
        phone: input.phone ?? null,
        sellerCompanyId: input.sellerCompanyId,
        // The address was just proven by the one-time code of the invitation.
        emailVerifiedAt: now,
        createdAt: now,
      },
      select: { id: true },
    });
  } catch (error) {
    if (readConstraintViolation(error)?.constraint === "users_email_key") {
      throw new ConflictError("Cette adresse e-mail est déjà utilisée par un autre compte. Contactez notre équipe.", { cause: error });
    }
    throw error;
  }
  await tx.userCredential.create({ data: { userId: user.id, passwordHash, passwordChangedAt: now } });
  await recordAudit(tx, {
    actorId: user.id,
    action: "identity.seller_account.created",
    entityType: "user",
    entityId: user.id,
    metadata: { sellerCompanyId: input.sellerCompanyId },
  });
  return { userId: user.id };
}
