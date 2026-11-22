import { checkDatabase, toHealthResponse } from "./database-status";
import type { ServiceStatus } from "./service-status";

export type HealthProbe = () => Promise<Response>;

export type HealthProbeOptions = {
  check?: () => Promise<ServiceStatus>;
  now?: () => number;
};

/** How long one answer of the database is reused. */
const FRESH_FOR_MS = 2_000;

/**
 * Liveness probe for hosting and monitoring: 200 when the database answers,
 * 503 otherwise.
 *
 * The route is public, so anyone can call it in a loop. Rather than counting
 * callers and turning some away, which would sooner or later turn the
 * monitoring itself away, one answer of the database serves every caller for
 * two seconds: a server process asks the database at most once in that time,
 * whatever the number of requests, and the probe always gets a real answer.
 */
export function createHealthProbe(options: HealthProbeOptions = {}): HealthProbe {
  const check = options.check ?? checkDatabase;
  const now = options.now ?? Date.now;
  let last: { at: number; status: Promise<ServiceStatus> } | undefined;

  return async () => {
    const at = now();
    // The promise is kept, not its result: callers that arrive during a check wait for that same check.
    if (!last || at - last.at >= FRESH_FOR_MS) last = { at, status: check() };
    return toHealthResponse(await last.status);
  };
}
