import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createLogger } from "@/core/logging/logger";

const logLine = z.record(z.string(), z.unknown());

function captureLogger() {
  const lines: string[] = [];
  const logger = createLogger({ level: "info", destination: { write: (line: string) => lines.push(line) } });
  return { logger, read: () => logLine.parse(JSON.parse(lines[lines.length - 1] ?? "{}")) };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("createLogger", () => {
  it("redacts one-time codes and passwords at the top level", () => {
    const { logger, read } = captureLogger();

    logger.info({ otp: "482913", password: "hunter2", applicationId: "app_1" }, "otp sent");

    expect(read()).toMatchObject({ otp: "[redacted]", password: "[redacted]", applicationId: "app_1" });
  });

  it("redacts secrets nested one level down", () => {
    const { logger, read } = captureLogger();

    logger.info({ request: { token: "tok_live_123", accessToken: "at_456" } }, "request");

    expect(read().request).toEqual({ token: "[redacted]", accessToken: "[redacted]" });
  });

  it("redacts the credentials carried by request headers", () => {
    const { logger, read } = captureLogger();

    logger.info({ req: { headers: { authorization: "Bearer abc", cookie: "session=xyz", accept: "text/html" } } });

    expect(read().req).toEqual({
      headers: { authorization: "[redacted]", cookie: "[redacted]", accept: "text/html" },
    });
  });

  it("keeps the message and ordinary fields readable", () => {
    const { logger, read } = captureLogger();

    logger.info({ sellerId: "s_42" }, "seller activated");

    expect(read()).toMatchObject({ msg: "seller activated", sellerId: "s_42" });
  });
});

describe("default logger", () => {
  it("still starts when LOG_LEVEL holds an unknown value", async () => {
    vi.stubEnv("LOG_LEVEL", "verbose");
    vi.resetModules();

    await expect(import("@/core/logging/logger")).resolves.toHaveProperty("logger");
  });
});
