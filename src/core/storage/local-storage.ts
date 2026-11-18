import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { ConflictError } from "@/core/errors/app-error";
import { type ObjectStorage, assertStorageKey } from "./object-storage";

function hasErrorCode(error: unknown, ...codes: string[]): boolean {
  return error instanceof Error && "code" in error && typeof error.code === "string" && codes.includes(error.code);
}

/**
 * Stores objects in a private folder on disk. For development and tests only:
 * a write interrupted by a crash can leave a truncated file behind.
 */
export function createLocalStorage(rootDir: string): ObjectStorage {
  const root = path.resolve(rootDir);

  const resolveKey = (key: string): string => {
    assertStorageKey(key);
    return path.join(root, ...key.split("/"));
  };

  return {
    driver: "local",

    async put(key, data) {
      const filePath = resolveKey(key);
      try {
        await mkdir(path.dirname(filePath), { recursive: true });
        // "wx" fails when the file exists: a stored object is never overwritten.
        await writeFile(filePath, data, { flag: "wx" });
      } catch (error) {
        // EEXIST: the object exists. ENOTDIR: a parent of the key is itself an object.
        if (hasErrorCode(error, "EEXIST", "ENOTDIR")) {
          throw new ConflictError("Un fichier existe déjà sous ce nom interne.", { cause: error });
        }
        throw error;
      }
    },

    async get(key) {
      try {
        return await readFile(resolveKey(key));
      } catch (error) {
        if (hasErrorCode(error, "ENOENT", "ENOTDIR")) return null;
        throw error;
      }
    },

    async delete(key) {
      await rm(resolveKey(key), { force: true });
    },
  };
}
