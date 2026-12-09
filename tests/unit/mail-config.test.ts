import { describe, expect, it } from "vitest";
import { parseEnv } from "@/core/config/env";
import { ServiceUnavailableError } from "@/core/errors/app-error";
import { describeMailFailure, mailKey } from "@/core/mail/deliveries";
import { MailDeliveryError } from "@/core/mail/mail-transport";
import { describeConfiguredServices } from "@/core/services/service-status";

const DATABASE_URL = "postgresql://app:app@localhost:5434/marketplace_dev";
const SMTP = { DATABASE_URL, MAIL_TRANSPORT: "smtp", SMTP_HOST: "smtp.example.test", SMTP_PORT: "587", MAIL_FROM: "Plateforme <ne-pas-repondre@example.test>" };

describe("the SMTP settings (lot 21)", () => {
  it("needs a host, a port and a sender, and names what is missing without any value", () => {
    expect(() => parseEnv({ DATABASE_URL, MAIL_TRANSPORT: "smtp", SMTP_PASSWORD: "secret-value" })).toThrow(/SMTP_HOST[\s\S]*SMTP_PORT[\s\S]*MAIL_FROM/);
    expect(() => parseEnv({ DATABASE_URL, MAIL_TRANSPORT: "smtp", SMTP_PASSWORD: "secret-value" })).not.toThrow(/secret-value/);
  });

  it("takes the user and the password together, or neither", () => {
    expect(() => parseEnv({ ...SMTP, SMTP_USER: "plateforme" })).toThrow(/SMTP_PASSWORD/);
    expect(parseEnv({ ...SMTP, SMTP_USER: "plateforme", SMTP_PASSWORD: "x" }).SMTP_USER).toBe("plateforme");
  });

  it("requires encryption by default and refuses a clear connection in production", () => {
    expect(parseEnv(SMTP).SMTP_TLS).toBe("starttls");
    expect(parseEnv({ ...SMTP, SMTP_TLS: "none" }).SMTP_TLS).toBe("none");
    expect(() => parseEnv({ ...SMTP, SMTP_TLS: "none", NODE_ENV: "production", AUTH_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"), APP_URL: "https://example.test", TRUSTED_PROXY_HOPS: "1" })).toThrow(
      /SMTP_TLS ne peut pas valoir none en production/,
    );
  });

  it("reports the mail service as configured with SMTP, and not without", () => {
    expect(describeConfiguredServices(parseEnv(SMTP)).find((status) => status.service === "mail")?.state).toBe("ok");
    expect(describeConfiguredServices(parseEnv({ DATABASE_URL })).find((status) => status.service === "mail")?.state).toBe("not_configured");
  });
});

describe("the delivery log helpers (lot 21)", () => {
  it("keys an e-mail by its event, its reason and its address, whatever the case of the address", () => {
    expect(mailKey("e1", "sales.order.created.customer", " Client@Example.TEST ")).toBe("e1:sales.order.created.customer:client@example.test");
  });

  it("describes a failure without the message", () => {
    expect(describeMailFailure(new ServiceUnavailableError("mail"))).toBe("No e-mail service is configured (MAIL_TRANSPORT=disabled).");
    expect(describeMailFailure(new MailDeliveryError('EENVELOPE answer 550 "Mailbox unavailable"'))).toBe('EENVELOPE answer 550 "Mailbox unavailable"');
    expect(describeMailFailure(new Error("x".repeat(900)))).toHaveLength(500);
  });
});
