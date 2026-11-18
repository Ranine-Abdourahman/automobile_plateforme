import { describe, expect, it } from "vitest";
import { parseEnv } from "@/core/config/env";
import { ServiceUnavailableError } from "@/core/errors/app-error";
import { retryDelaySeconds } from "@/core/events/retry-delay";
import { createMailTransport } from "@/core/mail/mail-transport";
import { describeConfiguredServices } from "@/core/services/service-status";

const DATABASE_URL = "postgresql://app:app@localhost:5434/marketplace_dev";

describe("mail transport", () => {
  it("fails explicitly while no provider is configured", async () => {
    const transport = createMailTransport(parseEnv({ DATABASE_URL }));

    await expect(
      transport.send({ to: "candidate@example.com", subject: "Invitation", text: "Bonjour" }),
    ).rejects.toBeInstanceOf(ServiceUnavailableError);
  });
});

describe("describeConfiguredServices", () => {
  it("reports mail and storage as not configured by default", () => {
    const statuses = describeConfiguredServices(parseEnv({ DATABASE_URL }));

    expect(statuses.map((status) => [status.service, status.state])).toEqual([
      ["mail", "not_configured"],
      ["storage", "not_configured"],
    ]);
  });

  it("reports local storage as available for development", () => {
    const statuses = describeConfiguredServices(parseEnv({ DATABASE_URL, STORAGE_DRIVER: "local" }));

    expect(statuses.find((status) => status.service === "storage")?.state).toBe("ok");
  });
});

describe("retryDelaySeconds", () => {
  const options = { baseSeconds: 30, maxSeconds: 3600 };

  it("waits the base delay after the first failure", () => {
    expect(retryDelaySeconds(1, options)).toBe(30);
  });

  it("doubles the delay after each further failure", () => {
    expect(retryDelaySeconds(2, options)).toBe(60);
    expect(retryDelaySeconds(4, options)).toBe(240);
  });

  it("never exceeds the maximum delay", () => {
    expect(retryDelaySeconds(30, options)).toBe(3600);
  });
});
