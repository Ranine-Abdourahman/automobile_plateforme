/**
 * Runs once when a server instance starts. Validating the environment here
 * reports a misconfigured deployment in the start-up logs. Next.js then answers
 * 500 to every request instead of serving a half-configured application.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getEnv } = await import("@/core/config/env");
    getEnv();
  }
}
