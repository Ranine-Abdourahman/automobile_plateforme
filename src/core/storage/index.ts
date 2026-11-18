import type { Env } from "@/core/config/env";
import { createLocalStorage } from "./local-storage";
import { type ObjectStorage, createDisabledStorage } from "./object-storage";

export type { ObjectStorage } from "./object-storage";

type StorageEnv = Pick<Env, "STORAGE_DRIVER" | "STORAGE_LOCAL_DIR">;

/** Builds the storage selected by the environment. */
export function createObjectStorage(env: StorageEnv): ObjectStorage {
  return env.STORAGE_DRIVER === "local" ? createLocalStorage(env.STORAGE_LOCAL_DIR) : createDisabledStorage();
}
