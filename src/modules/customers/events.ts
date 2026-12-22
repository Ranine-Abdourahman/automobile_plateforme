import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandler } from "@/core/events/outbox";
import { languageOf, messageDateTime } from "@/core/i18n/language";
import type { MailTransport } from "@/core/mail/mail-transport";
import { ServiceUnavailableError } from "@/core/errors/app-error";
import { decryptSecret } from "@/core/security/secret-box";
import { administratorIds, announce } from "@/modules/notifications";

/** Events of the customer space (lot 13). Each one leaves after the commit of its change. */
export const CUSTOMER_EVENTS = {
  codeRequested: "customers.email_code.requested",
  requestReceived: "customers.request.received",
  requestAnswered: "customers.request.answered",
  quoteSent: "customers.quote.sent",
  changeRequested: "customers.quote.change_requested",
  customerMessage: "customers.request.customer_message",
} as const;

/** Notifications of the administrators. */
export const NOTIFICATION_REQUEST_RECEIVED = "customers.request.received";
export const NOTIFICATION_QUOTE_CHANGE_REQUESTED = "customers.quote.change_requested";
export const NOTIFICATION_CUSTOMER_MESSAGE = "customers.request.customer_message";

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
  const locale = languageOf(person.locale);
  const link = details.link ?? "";
  if (locale === "en") {
    const hello = `Hello ${person.fullName},\n\n`;
    const messages = {
      code: {
        subject: "Your verification code",
        text: `${hello}Your code is ${details.code}. It works until ${details.validUntil ? messageDateTime(details.validUntil, locale) : ""}.\n\nIf you did not create an account, ignore this message.`,
      },
      received: { subject: `Request ${details.reference} received`, text: `${hello}We received your request ${details.reference}. Our team will answer you in your customer space:\n${link}` },
      answered: { subject: `Request ${details.reference}: new answer`, text: `${hello}Our team answered your request ${details.reference}. Read it in your customer space:\n${link}` },
      quote: { subject: `Request ${details.reference}: your quote`, text: `${hello}A quote is ready for your request ${details.reference}. Read it, accept it or ask for a change in your customer space:\n${link}` },
    };
    return messages[kind];
  }
  if (locale === "zh") {
    const hello = `${person.fullName}，您好：\n\n`;
    const messages = {
      code: {
        subject: "您的验证码",
        text: `${hello}您的验证码是 ${details.code}，有效期至 ${details.validUntil ? messageDateTime(details.validUntil, locale) : ""}。\n\n如果您没有创建账户，请忽略此邮件。`,
      },
      received: { subject: `请求 ${details.reference} 已收到`, text: `${hello}我们已收到您的请求 ${details.reference}。我们的团队会在您的客户空间答复：\n${link}` },
      answered: { subject: `请求 ${details.reference}：新的答复`, text: `${hello}我们的团队已答复您的请求 ${details.reference}。请在您的客户空间查看：\n${link}` },
      quote: { subject: `请求 ${details.reference}：您的报价`, text: `${hello}您的请求 ${details.reference} 的报价已准备好。请在您的客户空间查看、接受或要求修改：\n${link}` },
    };
    return messages[kind];
  }
  const bonjour = `Bonjour ${person.fullName},\n\n`;
  const messages = {
    code: {
      subject: "Votre code de vérification",
      text: `${bonjour}Votre code est ${details.code}. Il est valable jusqu’au ${details.validUntil ? messageDateTime(details.validUntil, locale) : ""}.\n\nSi vous n’avez pas créé de compte, ignorez ce message.`,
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

/**
 * Handlers of the customer events (lot 21: through `announce`). The code that
 * confirms an address is a security message: never in the notification centre.
 */
export function customerEventHandlers(dependencies: { mail: MailTransport; baseUrl?: string }): Record<string, OutboxHandler> {
  const requestLink = (reference: string) => new URL(`/compte/demandes/${reference}`, dependencies.baseUrl ?? "http://localhost:3000").toString();
  const loadRequest = async (event: OutboxEventEnvelope) =>
    getDb().customerRequest.findUniqueOrThrow({
      where: { id: field(event, "requestId") },
      select: { id: true, reference: true, customer: { select: { user: { select: { id: true, email: true, fullName: true, locale: true } } } } },
    });
  type Request = Awaited<ReturnType<typeof loadRequest>>;
  /** The customer's notification and e-mail about a request. */
  const toCustomer = (event: OutboxEventEnvelope, request: Request, type: string, kind: "received" | "answered" | "quote") => {
    const person = request.customer.user;
    return announce(dependencies.mail, event, {
      type,
      params: { requestId: request.id, reference: request.reference },
      users: [person.id],
      mails: [{ audience: "customer", to: { userId: person.id, email: person.email, locale: person.locale }, message: customerMessage(kind, person, { reference: request.reference, link: requestLink(request.reference) }) }],
    });
  };
  const toTeam = async (event: OutboxEventEnvelope, request: Request, type: string, key: string) =>
    announce(dependencies.mail, event, { type, params: { requestId: request.id, reference: request.reference }, users: await administratorIds(), notificationKey: key });

  return {
    async [CUSTOMER_EVENTS.codeRequested](event) {
      const challengeId = field(event, "challengeId");
      const challenge = await getDb().otpChallenge.findUniqueOrThrow({
        where: { id: challengeId },
        select: { email: true, expiresAt: true, consumedAt: true, invalidatedAt: true, user: { select: { id: true, fullName: true, locale: true } } },
      });
      // A code already replaced or used is not worth sending.
      if (challenge.consumedAt || challenge.invalidatedAt || !challenge.user) return;
      const key = getEnv().AUTH_ENCRYPTION_KEY;
      if (!key) throw new ServiceUnavailableError("encryption");
      const code = decryptSecret(field(event, "sealedCode"), key, challengeId);
      await announce(dependencies.mail, event, {
        type: CUSTOMER_EVENTS.codeRequested,
        category: "SECURITY",
        params: {},
        mails: [
          {
            audience: "customer",
            to: { userId: challenge.user.id, email: challenge.email, locale: challenge.user.locale },
            message: customerMessage("code", challenge.user, { code, validUntil: challenge.expiresAt }),
          },
        ],
      });
    },

    async [CUSTOMER_EVENTS.requestReceived](event) {
      const request = await loadRequest(event);
      // The administrators first: a second delivery finds the same key and adds nothing.
      await toTeam(event, request, NOTIFICATION_REQUEST_RECEIVED, request.id);
      await toCustomer(event, request, CUSTOMER_EVENTS.requestReceived, "received");
    },
    async [CUSTOMER_EVENTS.requestAnswered](event) {
      await toCustomer(event, await loadRequest(event), CUSTOMER_EVENTS.requestAnswered, "answered");
    },
    async [CUSTOMER_EVENTS.quoteSent](event) {
      await toCustomer(event, await loadRequest(event), CUSTOMER_EVENTS.quoteSent, "quote");
    },
    async [CUSTOMER_EVENTS.changeRequested](event) {
      await toTeam(event, await loadRequest(event), NOTIFICATION_QUOTE_CHANGE_REQUESTED, event.id);
    },
    async [CUSTOMER_EVENTS.customerMessage](event) {
      await toTeam(event, await loadRequest(event), NOTIFICATION_CUSTOMER_MESSAGE, event.id);
    },
  };
}
