/**
 * Helpers of the identity tests: accounts that have a password, a mail
 * transport that records what it is asked to send, and a server key.
 */
import { getDb } from "@/core/db/client";
import type { MailMessage, MailTransport } from "@/core/mail/mail-transport";
import { hashPassword } from "@/core/security/password-hash";
import type { User } from "@/generated/prisma/client";

const db = getDb();

export const PASSWORD = "mot-de-passe-de-test-1";
export const ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");

// Hashing is slow on purpose: one hash serves every test account.
let passwordHash: Promise<string> | undefined;

export async function givePassword(user: User): Promise<User> {
  passwordHash ??= hashPassword(PASSWORD);
  await db.userCredential.create({ data: { userId: user.id, passwordHash: await passwordHash } });
  return user;
}

export type RecordingMail = MailTransport & { sent: MailMessage[] };

/** A mail transport for tests: it accepts every message and keeps it. */
export function recordingMail(): RecordingMail {
  const sent: MailMessage[] = [];
  return {
    // The only value the configuration knows today; what matters here is `send`.
    name: "disabled",
    configured: true,
    sent,
    async send(message) {
      sent.push(message);
      return { messageId: `test-${sent.length}` };
    },
  };
}

/** The token carried by the link of a recorded recovery e-mail. */
export function tokenInMail(message: MailMessage | undefined): string {
  const match = /\/reinitialisation\/([A-Za-z0-9_-]{43})/.exec(message?.text ?? "");
  if (!match?.[1]) throw new Error("The recorded e-mail carries no recovery link.");
  return match[1];
}
