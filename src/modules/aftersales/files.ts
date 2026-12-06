import { randomUUID } from "node:crypto";
import { getEnv } from "@/core/config/env";
import type { DbTransaction } from "@/core/db/transaction";
import { NotFoundError, ValidationError } from "@/core/errors/app-error";
import { PUBLIC_REFERENCE_PATTERN } from "@/core/references/public-reference";
import { createObjectStorage } from "@/core/storage";
import { type ProofFormat, checkProofFile, cleanOriginalName } from "@/core/storage/proof-file";

export type Upload = { originalName: string; data: Buffer } | null;
export type Errors = Record<string, string[]>;

export const TEXT_MAX = 4000;

export function validReference(reference: string): void {
  if (!PUBLIC_REFERENCE_PATTERN.test(reference)) throw new NotFoundError();
}

export function throwIfAny(errors: Errors): void {
  if (Object.keys(errors).length > 0) throw new ValidationError(undefined, errors);
}

/** A trimmed text, null when empty; too long is an error of its field. */
export function optionalText(value: string | undefined, max: number, field: string, errors: Errors): string | null {
  const text = (value ?? "").trim();
  if (text.length > max) errors[field] = [`Le texte ne peut pas dépasser ${max} caractères.`];
  return text || null;
}

export function requiredText(value: string | undefined, max: number, field: string, missing: string, errors: Errors): string {
  const text = optionalText(value, max, field, errors);
  if (!text && !errors[field]) errors[field] = [missing];
  return text ?? "";
}

/** The format of an uploaded file (PDF, JPEG, PNG, 10 MB), or an error of its field. */
export function checkUpload(upload: Upload, field: string, errors: Errors): ProofFormat | null {
  if (!upload || upload.data.length === 0) return null;
  const checked = checkProofFile(upload.data);
  if ("error" in checked) {
    errors[field] = [checked.error];
    return null;
  }
  return checked.format;
}

/** Stores an uploaded file before the transaction; `discard` deletes it if the transaction fails. */
export async function storeUpload(prefix: string, owner: string, upload: Upload, format: ProofFormat | null) {
  if (!upload || !format) return null;
  const storage = createObjectStorage(getEnv());
  const storageKey = `${prefix}/${owner.toLowerCase()}/${randomUUID()}.${format.extension}`;
  await storage.put(storageKey, upload.data);
  return { storage, storageKey, format, upload };
}

export type Stored = Awaited<ReturnType<typeof storeUpload>>;

export async function discard(stored: Stored): Promise<void> {
  if (stored) await stored.storage.delete(stored.storageKey).catch(() => undefined);
}

/** The row of a stored file, inside the transaction that uses it. */
export async function fileRow(tx: DbTransaction, stored: Stored, uploadedById: string): Promise<string | null> {
  if (!stored) return null;
  const file = await tx.storedFile.create({
    data: {
      storageKey: stored.storageKey,
      contentType: stored.format.contentType,
      byteSize: BigInt(stored.upload.data.length),
      originalName: cleanOriginalName(stored.upload.originalName),
      uploadedById,
    },
    select: { id: true },
  });
  return file.id;
}
