import { ServiceUnavailableError, ValidationError } from "@/core/errors/app-error";

/**
 * Private file storage (seller documents, private media, delivery proofs).
 * `put` never overwrites: replacing a stored document takes an explicit
 * `delete`, so it cannot happen silently.
 */
export type ObjectStorage = {
  readonly driver: "disabled" | "local" | "vercel-blob";
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
};

const MAX_KEY_LENGTH = 512;

/** Lower case only and no trailing dot: two valid keys never name the same file on any system. */
const SAFE_SEGMENT = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9_-])?$/;

/** Device names that Windows resolves instead of a file, with or without an extension. */
const WINDOWS_RESERVED_SEGMENT = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/;

function isSafeSegment(segment: string): boolean {
  return SAFE_SEGMENT.test(segment) && !segment.includes("..") && !WINDOWS_RESERVED_SEGMENT.test(segment);
}

/**
 * Rejects any key that could leave the storage root or behave differently
 * from one system or driver to another. Keys are built by the application,
 * never taken from a user's file name.
 */
export function assertStorageKey(key: string): void {
  const safe = key.length > 0 && key.length <= MAX_KEY_LENGTH && key.split("/").every(isSafeSegment);
  if (!safe) {
    throw new ValidationError("Nom de fichier interne invalide.");
  }
}

/** Storage used when nothing is configured: every call fails explicitly. */
export function createDisabledStorage(): ObjectStorage {
  const unavailable = async (): Promise<never> => {
    throw new ServiceUnavailableError("storage");
  };
  return { driver: "disabled", put: unavailable, get: unavailable, delete: unavailable };
}
