import type { AddressInfo } from "node:net";
import { SMTPServer } from "smtp-server";
import { afterEach, describe, expect, it } from "vitest";
import { parseEnv } from "@/core/config/env";
import { deliverMail } from "@/core/mail/deliveries";
import { MailDeliveryError, createMailTransport } from "@/core/mail/mail-transport";
import { createCustomer } from "../fixtures";
import { getDb } from "@/core/db/client";

/**
 * The SMTP transport (CT-03, 9 December 2026) against a local SMTP server
 * started by the test: nothing leaves the machine. The local server speaks
 * without TLS, which only "none" allows, and never in production.
 */

type Received = { from: string; to: string[]; raw: string };

let server: SMTPServer | null = null;

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = null;
});

async function startServer(options: { refuse?: string } = {}): Promise<{ port: number; received: Received[] }> {
  const received: Received[] = [];
  server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["STARTTLS", "AUTH"],
    logger: false,
    onRcptTo(address, _session, callback) {
      if (address.address === options.refuse) {
        const refusal = Object.assign(new Error("Mailbox unavailable"), { responseCode: 550 });
        callback(refusal);
        return;
      }
      callback();
    },
    onData(stream, session, callback) {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", () => {
        received.push({
          from: session.envelope.mailFrom ? session.envelope.mailFrom.address : "",
          to: session.envelope.rcptTo.map((recipient) => recipient.address),
          raw: Buffer.concat(chunks).toString("utf8"),
        });
        callback();
      });
    },
  });
  const listening = server;
  await new Promise<void>((resolve) => listening.listen(0, "127.0.0.1", () => resolve()));
  return { port: (listening.server.address() as AddressInfo).port, received };
}

function smtpTransport(port: number) {
  return createMailTransport(
    parseEnv({
      DATABASE_URL: "postgresql://app:app@localhost:5434/marketplace_test",
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(port),
      SMTP_TLS: "none",
      MAIL_FROM: "Plateforme <ne-pas-repondre@example.test>",
    }),
  );
}

describe("the SMTP transport (lot 21)", () => {
  it("hands the message to the SMTP service with the configured sender, and returns its identifier", async () => {
    const { port, received } = await startServer();
    const transport = smtpTransport(port);

    const receipt = await transport.send({ to: "client@example.test", subject: "Commande enregistrée", text: "Bonjour Zoë, votre commande est enregistrée." });

    expect(transport.configured).toBe(true);
    expect(receipt.messageId).toMatch(/^<.+@.+>$/);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ from: "ne-pas-repondre@example.test", to: ["client@example.test"] });
    expect(received[0].raw).toContain("Subject: =?UTF-8?");
  });

  it("describes a refusal by what the server answered, never by what was sent", async () => {
    const { port } = await startServer({ refuse: "absent@example.test" });
    const transport = smtpTransport(port);

    const failure = await transport.send({ to: "absent@example.test", subject: "Votre code", text: "Votre code est 482913." }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(MailDeliveryError);
    expect((failure as Error).message).toContain("550");
    expect((failure as Error).message).not.toContain("482913");
  });

  it("fails as a provider outage when the service does not answer, and the log keeps the reason only", async () => {
    const { port } = await startServer();
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = null;
    const customer = await createCustomer();

    const attempt = deliverMail(smtpTransport(port), {
      key: "test:outage",
      category: "SECURITY",
      template: "test.outage",
      recipientId: customer.id,
      message: { to: customer.user.email, subject: "Votre code", text: "Votre code est 482913." },
    });

    await expect(attempt).rejects.toBeInstanceOf(MailDeliveryError);
    const line = await getDb().emailDelivery.findUniqueOrThrow({ where: { dedupeKey: "test:outage" } });
    expect(line).toMatchObject({ status: "FAILED", attempts: 1, category: "SECURITY" });
    expect(line.lastError).toMatch(/ECONNREFUSED|ECONNECTION|ESOCKET/);
    expect(JSON.stringify(line)).not.toContain("482913");
  });
});
