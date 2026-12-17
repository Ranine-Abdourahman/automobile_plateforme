import { getEnv } from "@/core/config/env";
import { logger } from "@/core/logging/logger";
import { isAuthorizedScheduledCall } from "@/core/security/cron-auth";
import { runBackgroundPass } from "@/modules/background-pass";

/** Seconds the host may give this call; the pass stops itself earlier (BUDGET_MS). */
export const maxDuration = 60;
const BUDGET_MS = 50_000;

/**
 * The scheduled call that replaces the worker on a host without a permanent
 * process (lot 25, demo on Vercel; `vercel.json`). It runs one background
 * pass: end of order holds, report of expired invitations, due events and the
 * documents and e-mails they produce. Only the host, which holds CRON_SECRET,
 * may call it; any other caller gets 401 and nothing runs.
 */
export async function GET(request: Request): Promise<Response> {
  const noStore = { "Cache-Control": "no-store" };
  if (!isAuthorizedScheduledCall(request.headers.get("authorization"), getEnv().CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  }
  try {
    const report = await runBackgroundPass({ budgetMs: BUDGET_MS });
    if (report.delivered + report.retried + report.failed > 0) logger.info(report, "scheduled background pass");
    return Response.json(report, { status: 200, headers: noStore });
  } catch (error) {
    // The database or a handler failed: said as such, never reported as a success.
    logger.error({ err: error }, "scheduled background pass failed");
    return Response.json({ error: "background_pass_failed" }, { status: 500, headers: noStore });
  }
}
