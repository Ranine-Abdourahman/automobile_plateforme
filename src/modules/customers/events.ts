import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandler } from "@/core/events/outbox";
import type { MailTransport } from "@/core/mail/mail-transport";
import { ServiceUnavailableError } from "@/core/errors/app-error";
import { decryptSecret } from "@/core/security/secret-box";

/** Events of the customer space (lot 13). Each one leaves after the commit of its change. */
export const CUSTOMER_EVENTS = {
  codeRequested: "customers.email_code.requested",
  requestReceived: "customers.request.received",
  requestAnswered: "customers.request.answered",
  quoteSent: "customers.quote.sent",
  changeRequested: "customers.quote.change_requested",
  customerMessage: "customers.request.customer_message",
} as const;

/** Notifications of the administrators; the notification centre is lot 21. */
export const NOTIFICATION_REQUEST_RECEIVED = "customers.request.received";
export const NOTIFICATION_QUOTE_CHANGE_REQUESTED = "customers.quote.change_requested";
export const NOTIFICATION_CUSTOMER_MESSAGE = "customers.request.customer_message";

type Locale = "fr" | "en";
const localeOf = (value: string | null | undefined): Locale => (value === "en" ? "en" : "fr");

function dateText(instant: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Djibouti" }).format(instant);
}

/**
 * The e-mails of the customer space, in the language of the account. A body
 * carries no amount and no private detail: the customer reads them in the
 * customer space, after signing in.
 */
export function customerMessage(
  kind: "code" | "received" | "answered" | "quote",
  person: { fullName: string; locale: string | null },
  details: { code?: string; validUntil?: Date; reference?: string; link?: string } = {},
): { subject: string; text: string } {
  const locale = localeOf(person.locale);
  const link = details.link ?? "";
  if (locale === "en") {
    const hello = `Hello ${person.fullName},\n\n`;
    const messages = {
      code: {
        subject: "Your verification code",
        text: `${hello}Your code is ${details.code}. It works until ${details.validUntil ? dateText(details.validUntil, locale) : ""}.\n\nIf you did not create an account, ignore this message.`,
      },
      received: { subject: `Request ${details.reference} received`, text: `${hello}We received your request ${details.reference}. Our team will answer you in your customer space:\n${link}` },
      answered: { subject: `Request ${details.reference}: new answer`, text: `${hello}Our team answered your request ${details.reference}. Read it in your customer space:\n${link}` },
      quote: { subject: `Request ${details.reference}: your quote`, text: `${hello}A quote is ready for your request ${details.reference}. Read it, accept it or ask for a change in your customer space:\n${link}` },
    };
    return messages[kind];
  }
  const bonjour = `Bonjour ${person.fullName},\n\n`;
  const messages = {
    code: {
      subject: "Votre code de vérification",
      text: `${bonjour}Votre code est ${details.code}. Il est valable jusqu’au ${details.validUntil ? dateText(details.validUntil, locale) : ""}.\n\nSi vous n’avez pas créé de compte, ignorez ce message.`,
    },
    received: { subject: `Demande ${details.reference} reçue`, text: `${bonjour}Nous avons reçu votre demande ${details.reference}. Notre équipe vous répondra dans votre espace client :\n${link}` },
    answered: { subject: `Demande ${details.reference} : nouvelle réponse`, text: `${bonjour}Notre équipe a répondu à votre demande ${details.reference}. Consultez-la dans votre espace client :\n${link}` },
    quote: { subject: `Demande ${details.reference} : votre devis`, text: `${bonjour}Un devis est prêt pour votre demande ${details.reference}. Consultez-le, acceptez-le ou demandez une modification dans votre espace client :\n${link}` },
  };
  return messages[kind];
}

function field(event: OutboxEventEnvelope, name: string): string {
  const value = (event.payload as Record<string, unknown>)[name];
  if (typeof value !== "string") throw new Error(`Event ${event.id} carries no ${name}.`);
  return value;
}

async function notifyAdministrators(type: string, params: Record<string, string>, dedupe: string): Promise<void> {
  const admins = await getDb().user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  await getDb().notification.createMany({
    data: admins.map((admin) => ({ recipientId: admin.id, type, params, dedupeKey: `${type}:${dedupe}` })),
    skipDuplicates: true,
  });
}

export function customerEventHandlers(dependencies: { mail: MailTransport; baseUrl?: string }): Record<string, OutboxHandler> {
  const requestLink = (reference: string) => new URL(`/compte/demandes/${reference}`, dependencies.baseUrl ?? "http://localhost:3000").toString();
  const loadRequest = async (event: OutboxEventEnvelope) =>
    getDb().customerRequest.findUniqueOrThrow({
      where: { id: field(event, "requestId") },
      select: { id: true, reference: true, customer: { select: { user: { select: { email: true, fullName: true, locale: true } } } } },
    });
  const mailAbout = (kind: "received" | "answered" | "quote") => async (event: OutboxEventEnvelope) => {
    const request = await loadRequest(event);
    const person = request.customer.user;
    await dependencies.mail.send({ to: person.email, ...customerMessage(kind, person, { reference: request.reference, link: requestLink(request.reference) }) });
  };

  return {
    async [CUSTOMER_EVENTS.codeRequested](event) {
      const challengeId = field(event, "challengeId");
      const challenge = await getDb().otpChallenge.findUniqueOrThrow({
        where: { id: challengeId },
        select: { email: true, expiresAt: true, consumedAt: true, invalidatedAt: true, user: { select: { fullName: true, locale: true } } },
      });
      // A code already replaced or used is not worth sending.
      if (challenge.consumedAt || challenge.invalidatedAt || !challenge.user) return;
      const key = getEnv().AUTH_ENCRYPTION_KEY;
      if (!key) throw new ServiceUnavailableError("encryption");
      const code = decryptSecret(field(event, "sealedCode"), key, challengeId);
      await dependencies.mail.send({ to: challenge.email, ...customerMessage("code", challenge.user, { code, validUntil: challenge.expiresAt }) });
    },

    async [CUSTOMER_EVENTS.requestReceived](event) {
      const request = await loadRequest(event);
      // The administrators first: a second delivery finds the same key and adds nothing.
      await notifyAdministrators(NOTIFICATION_REQUEST_RECEIVED, { requestId: request.id, reference: request.reference }, request.id);
      await mailAbout("received")(event);
    },
    [CUSTOMER_EVENTS.requestAnswered]: mailAbout("answered"),
    [CUSTOMER_EVENTS.quoteSent]: mailAbout("quote"),

    async [CUSTOMER_EVENTS.changeRequested](event) {
      const request = await loadRequest(event);
      await notifyAdministrators(NOTIFICATION_QUOTE_CHANGE_REQUESTED, { requestId: request.id, reference: request.reference }, event.id);
    },
    async [CUSTOMER_EVENTS.customerMessage](event) {
      const request = await loadRequest(event);
      await notifyAdministrators(NOTIFICATION_CUSTOMER_MESSAGE, { requestId: request.id, reference: request.reference }, event.id);
    },
  };
}
