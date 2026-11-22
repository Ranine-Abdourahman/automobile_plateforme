import { createHealthProbe } from "@/core/services/health-probe";

const probe = createHealthProbe();

/** Liveness probe for hosting and monitoring: 200 when the database answers, 503 otherwise. */
export async function GET(): Promise<Response> {
  return probe();
}
