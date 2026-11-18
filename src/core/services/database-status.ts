import { getDb } from "@/core/db/client";
import { logger } from "@/core/logging/logger";
import type { ServiceStatus } from "./service-status";

async function pingDatabase(): Promise<void> {
  await getDb().$queryRaw`SELECT 1`;
}

/**
 * Checks that the database answers. The driver error is logged but never
 * returned: it can contain a host name or a user name.
 */
export async function checkDatabase(ping: () => Promise<void> = pingDatabase): Promise<ServiceStatus> {
  try {
    await ping();
    return { service: "database", state: "ok", detail: "PostgreSQL answers." };
  } catch (error) {
    logger.error({ err: error }, "database is unreachable");
    return { service: "database", state: "unreachable", detail: "PostgreSQL does not answer." };
  }
}

/**
 * Public liveness answer. The body stays minimal on purpose: it must not
 * describe the configuration, and it must never be served from a cache.
 */
export function toHealthResponse(database: ServiceStatus): Response {
  const healthy = database.state === "ok";
  return Response.json(
    { status: healthy ? "ok" : "unavailable" },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
