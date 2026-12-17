import { after } from "next/server";
import { getEnv } from "@/core/config/env";
import { logger } from "@/core/logging/logger";
import { runBackgroundPass } from "@/modules/background-pass";

const BUDGET_MS = 20_000;
const MIN_INTERVAL_MS = 5_000;
let running = false;
let startedAt = 0;

/**
 * With BACKGROUND_ON_REQUEST=on, a private page starts a short background pass
 * once its response is sent (lot 25). It is for a host whose schedule runs too
 * rarely to deliver documents and end order holds in time (Vercel Hobby: once
 * a day). One pass at a time per instance, at most every few seconds; the
 * visitor never waits for it. Off by default: a server with `pnpm worker`
 * does not need it.
 */
export function startBackgroundPassAfterResponse(): void {
  if (getEnv().BACKGROUND_ON_REQUEST !== "on") return;
  after(async () => {
    if (running || Date.now() - startedAt < MIN_INTERVAL_MS) return;
    running = true;
    startedAt = Date.now();
    try {
      await runBackgroundPass({ budgetMs: BUDGET_MS });
    } catch (error) {
      logger.error({ err: error }, "background pass after a page failed");
    } finally {
      running = false;
    }
  });
}
