import type { Prisma } from "@/core/db/client";
import type { DbTransaction } from "@/core/db/transaction";

export type AuditEntry = {
  /** The account that acted. Absent for the platform itself (a script, a task). */
  actorId: string | null;
  /** What happened, as `domain.object.verb`: `identity.password.changed`. */
  action: string;
  entityType: string;
  entityId: string;
  reason?: string;
  /** Context that helps an investigation. Never a secret, a password, a token or a code. */
  metadata?: Prisma.InputJsonObject;
};

/**
 * Writes the trace of a sensitive action in the same transaction as the action
 * itself: either both exist, or neither. Audit rows are permanent.
 */
export async function recordAudit(tx: DbTransaction, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      reason: entry.reason,
      metadata: entry.metadata ?? {},
    },
  });
}
