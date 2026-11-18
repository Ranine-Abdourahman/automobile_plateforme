import { PrismaPg } from "@prisma/adapter-pg";
import { getEnv } from "@/core/config/env";
import { PrismaClient } from "@/generated/prisma/client";

export type { Prisma } from "@/generated/prisma/client";

declare global {
  // One client per process, reused across hot reloads in development.
  var __prismaClient: PrismaClient | undefined;
}

/**
 * Database client, created on first use. Importing this module reads no
 * configuration, so a build or a type generation needs no database settings.
 */
export function getDb(): PrismaClient {
  globalThis.__prismaClient ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: getEnv().DATABASE_URL }),
  });
  return globalThis.__prismaClient;
}
