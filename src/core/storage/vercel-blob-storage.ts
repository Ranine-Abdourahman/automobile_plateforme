import { BlobNotFoundError, del, get, head, put } from "@vercel/blob";
import { ConflictError } from "@/core/errors/app-error";
import { type ObjectStorage, assertStorageKey } from "./object-storage";

/** The calls of the Vercel Blob SDK this driver uses, so that tests can stand in for the service. */
export type VercelBlobClient = {
  put: typeof put;
  get: typeof get;
  head: typeof head;
  del: typeof del;
};

const SDK: VercelBlobClient = { put, get, head, del };

async function exists(client: VercelBlobClient, key: string): Promise<boolean> {
  try {
    await client.head(key);
    return true;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return false;
    throw error;
  }
}

/**
 * Stores objects in a Vercel Blob store, in PRIVATE mode: a blob has no public
 * address and is read back only by the server, which serves it through
 * `/api/files/[id]` after its own access check (lot 25, demo on Vercel).
 *
 * Authentication comes from the environment, as the SDK reads it: the token
 * of the store connected to the project (`BLOB_READ_WRITE_TOKEN`, or the
 * project's OIDC token with `BLOB_STORE_ID`). Nothing is passed by hand.
 *
 * As with the local folder, a stored object is never overwritten: `put` on a
 * key that exists is a conflict.
 */
export function createVercelBlobStorage(client: VercelBlobClient = SDK): ObjectStorage {
  return {
    driver: "vercel-blob",

    async put(key, data) {
      assertStorageKey(key);
      if (await exists(client, key)) {
        throw new ConflictError("Un fichier existe déjà sous ce nom interne.");
      }
      // The pathname is the key itself: no random suffix, so the database keeps the only reference.
      await client.put(key, data, { access: "private", addRandomSuffix: false, allowOverwrite: false });
    },

    async get(key) {
      assertStorageKey(key);
      // From the origin, not a cache: a file is read right after it is written (documents, proofs).
      const result = await client.get(key, { access: "private", useCache: false });
      if (result === null || result.statusCode !== 200) return null;
      return Buffer.from(await new Response(result.stream).arrayBuffer());
    },

    async delete(key) {
      assertStorageKey(key);
      await client.del(key);
    },
  };
}
