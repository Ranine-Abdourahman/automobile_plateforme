import type { Env } from "@/core/config/env";
import { createLocalStorage } from "./local-storage";
import { type ObjectStorage, createDisabledStorage } from "./object-storage";
import { createVercelBlobStorage } from "./vercel-blob-storage";

export type { ObjectStorage } from "./object-storage";

type StorageEnv = Pick<Env, "STORAGE_DRIVER" | "STORAGE_LOCAL_DIR">;

/** Builds the storage selected by the environment. */
export function createObjectStorage(env: StorageEnv): ObjectStorage {
  switch (env.STORAGE_DRIVER) {
    case "local":
      return createLocalStorage(env.STORAGE_LOCAL_DIR);
    case "vercel-blob":
      return createVercelBlobStorage();
    default:
      return createDisabledStorage();
  }
}
