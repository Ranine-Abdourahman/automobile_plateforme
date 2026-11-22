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
 * Builds the transport selected by the environment. No provider is chosen yet
 * (CT-03), so the only transport refuses every message with an explicit error.
 */
export function createMailTransport(env: Pick<Env, "MAIL_TRANSPORT">): MailTransport {
  return {
    name: env.MAIL_TRANSPORT,
    configured: false,
    async send() {
      throw new ServiceUnavailableError("mail");
    },
  };
}
