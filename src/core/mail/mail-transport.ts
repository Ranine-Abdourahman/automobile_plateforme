import { createTransport } from "nodemailer";
import type { Env } from "@/core/config/env";
import { ServiceUnavailableError } from "@/core/errors/app-error";

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export type MailReceipt = {
  /** Identifier returned by the provider, kept in the delivery log. */
  messageId: string;
};

export type MailTransport = {
  readonly name: Env["MAIL_TRANSPORT"];
  /** False when no provider is set up: callers that must not reveal anything check it first. */
  readonly configured: boolean;
  send(message: MailMessage): Promise<MailReceipt>;
};

/**
 * A refusal of the provider, described without the message: the error of a
 * transport is stored in the delivery log and must never carry a code or a link.
 */
export class MailDeliveryError extends Error {
  constructor(description: string) {
    super(description);
    this.name = "MailDeliveryError";
  }
}

type SmtpFailure = { code?: unknown; responseCode?: unknown; command?: unknown; response?: unknown };

/** What the SMTP server answered, at most 200 characters of it, and nothing of what was sent. */
function describeSmtpFailure(error: unknown): string {
  const failure = (typeof error === "object" && error !== null ? error : {}) as SmtpFailure;
  const parts = [
    typeof failure.code === "string" ? failure.code : "SMTP",
    typeof failure.command === "string" ? `during ${failure.command}` : null,
    typeof failure.responseCode === "number" ? `answer ${failure.responseCode}` : null,
    typeof failure.response === "string" ? `"${failure.response.replace(/\s+/g, " ").slice(0, 200)}"` : null,
  ];
  return parts.filter(Boolean).join(" ");
}

/** Seconds a provider has to answer before the attempt counts as failed and is retried later. */
const SMTP_TIMEOUTS = { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 30_000 };

type SmtpEnv = Pick<Env, "MAIL_TRANSPORT" | "SMTP_HOST" | "SMTP_PORT" | "SMTP_TLS" | "SMTP_USER" | "SMTP_PASSWORD" | "MAIL_FROM">;

/**
 * Builds the transport selected by the environment (CT-03): any SMTP service,
 * or none. Without one, every message is refused with an explicit error, never
 * a pretended success. The SMTP settings are checked by `parseEnv`.
 */
export function createMailTransport(env: Pick<Env, "MAIL_TRANSPORT"> & Partial<SmtpEnv>): MailTransport {
  if (env.MAIL_TRANSPORT !== "smtp") {
    return {
      name: env.MAIL_TRANSPORT,
      configured: false,
      async send() {
        throw new ServiceUnavailableError("mail");
      },
    };
  }

  const transporter = createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_TLS === "implicit",
    requireTLS: env.SMTP_TLS === "starttls",
    ignoreTLS: env.SMTP_TLS === "none",
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? "" } : undefined,
    ...SMTP_TIMEOUTS,
    // Nothing of the conversation goes to the logs: it holds the messages, codes included.
    logger: false,
    debug: false,
  });

  return {
    name: "smtp",
    configured: true,
    async send(message) {
      try {
        const info = await transporter.sendMail({ from: env.MAIL_FROM, to: message.to, subject: message.subject, text: message.text, html: message.html });
        return { messageId: String(info.messageId ?? "") };
      } catch (error) {
        throw new MailDeliveryError(describeSmtpFailure(error));
      }
    },
  };
}
