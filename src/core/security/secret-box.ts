import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encryption of a secret that must be read back later (the shared secret of an
 * authenticator app), with AES-256-GCM. The stored value is
 *
 *   v1.<iv>.<tag>.<ciphertext>     (each part in base64url)
 *
 * and cannot be read or altered without the server key. `boundTo` ties the
 * value to its owner (the account identifier): moved to another row, it no
 * longer decrypts.
 */
const VERSION = "v1";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

function readKey(keyBase64: string): Buffer {
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== KEY_BYTES) {
    throw new RangeError("The encryption key must be 32 bytes, written in base 64.");
  }
  return key;
}

export function encryptSecret(plain: string, keyBase64: string, boundTo = ""): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", readKey(keyBase64), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(boundTo, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

/** Throws when the key or the owner is not the right one, or when the value was altered. */
export function decryptSecret(boxed: string, keyBase64: string, boundTo = ""): string {
  const [version, iv, tag, ciphertext, ...rest] = boxed.split(".");
  if (version !== VERSION || !iv || !tag || !ciphertext || rest.length > 0) {
    throw new RangeError("The encrypted value is not in a known format.");
  }
  const tagBytes = Buffer.from(tag, "base64url");
  // A shortened tag would be easier to forge: only the full length is accepted.
  if (tagBytes.length !== TAG_BYTES) {
    throw new RangeError("The encrypted value is not in a known format.");
  }

  const decipher = createDecipheriv("aes-256-gcm", readKey(keyBase64), Buffer.from(iv, "base64url"), {
    authTagLength: TAG_BYTES,
  });
  decipher.setAAD(Buffer.from(boundTo, "utf8"));
  decipher.setAuthTag(tagBytes);
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}
