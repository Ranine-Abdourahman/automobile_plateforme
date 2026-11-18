import { checkDatabase, toHealthResponse } from "@/core/services/database-status";

/** Liveness probe for hosting and monitoring: 200 when the database answers, 503 otherwise. */
export async function GET(): Promise<Response> {
  return toHealthResponse(await checkDatabase());
}
