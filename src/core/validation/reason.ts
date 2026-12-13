import { ValidationError } from "@/core/errors/app-error";

/** Longest reason kept with a sensitive change. */
export const REASON_MAX_LENGTH = 2000;

/**
 * The reason of a sensitive change (lot 23): written by its author, kept in
 * the audit log with the date and the author. Empty or too long is refused on
 * the given field.
 */
export function requiredReason(text: string | null | undefined, field = "reason"): string {
  const reason = (text ?? "").trim();
  if (!reason) throw new ValidationError(undefined, { [field]: ["Indiquez le motif."] });
  if (reason.length > REASON_MAX_LENGTH) throw new ValidationError(undefined, { [field]: [`Le texte ne peut pas dépasser ${REASON_MAX_LENGTH} caractères.`] });
  return reason;
}
