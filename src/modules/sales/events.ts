import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandler } from "@/core/events/outbox";
import { languageOf, messageDateTime } from "@/core/i18n/language";
import type { MailTransport } from "@/core/mail/mail-transport";
import { administratorIds, announce } from "@/modules/notifications";

/** Events of the orders (lot 14). Each one leaves after the commit of its change. */
export const ORDER_EVENTS = {
  created: "sales.order.created",
  cancelled: "sales.order.cancelled",
  expired: "sales.order.expired",
} as const;

export const NOTIFICATION_ORDER_CREATED = "sales.order.created";
export const NOTIFICATION_ORDER_EXPIRED = "sales.order.expired";

/** The e-mails of an order, in the language of the account. No amount: the order page has them. */
export function orderMessage(
  kind: "created" | "cancelled" | "expired",
  person: { fullName: string; locale: string | null },
  details: { reference: string; link: string; holdUntil?: Date | null; reason?: string | null },
): { subject: string; text: string } {
  const locale = languageOf(person.locale);
  if (locale === "en") {
    const hello = `Hello ${person.fullName},\n\n`;
    return {
      created: {
        subject: `Order ${details.reference} recorded`,
        text: `${hello}You accepted the quote: your order ${details.reference} is recorded and waits for its payment. The vehicle is held for you until ${details.holdUntil ? messageDateTime(details.holdUntil, locale) : ""}.\n\nAccepting the quote is not a payment. Follow your order in your customer space:\n${details.link}`,
      },
      cancelled: {
        subject: `Order ${details.reference} cancelled`,
        text: `${hello}Your order ${details.reference} is cancelled.\n\nReason: ${details.reason ?? ""}\n\n${details.link}`,
      },
      expired: {
        subject: `Order ${details.reference} cancelled: no payment in time`,
        text: `${hello}No payment was declared for your order ${details.reference} before the end of the hold: it is cancelled and the vehicle is available again.\n\n${details.link}`,
      },
    }[kind];
  }
  if (locale === "zh") {
    const hello = `${person.fullName}，您好：\n\n`;
    return {
      created: {
        subject: `订单 ${details.reference} 已登记`,
        text: `${hello}您已接受报价：您的订单 ${details.reference} 已登记，等待付款。车辆为您预留至 ${details.holdUntil ? messageDateTime(details.holdUntil, locale) : ""}。\n\n接受报价并不等于付款。请在您的客户空间跟踪订单：\n${details.link}`,
      },
      cancelled: {
        subject: `订单 ${details.reference} 已取消`,
        text: `${hello}您的订单 ${details.reference} 已取消。\n\n原因：${details.reason ?? ""}\n\n${details.link}`,
      },
      expired: {
        subject: `订单 ${details.reference} 已取消：未按时付款`,
        text: `${hello}在预留期结束前，您的订单 ${details.reference} 未申报付款：订单已取消，车辆重新可售。\n\n${details.link}`,
      },
    }[kind];
  }
  const bonjour = `Bonjour ${person.fullName},\n\n`;
  return {
    created: {
      subject: `Commande ${details.reference} enregistrée`,
      text: `${bonjour}Vous avez accepté le devis : votre commande ${details.reference} est enregistrée et attend son paiement. Le véhicule vous est réservé jusqu’au ${details.holdUntil ? messageDateTime(details.holdUntil, locale) : ""}.\n\nAccepter le devis n’est pas un paiement. Suivez votre commande dans votre espace client :\n${details.link}`,
    },
    cancelled: {
      subject: `Commande ${details.reference} annulée`,
      text: `${bonjour}Votre commande ${details.reference} est annulée.\n\nMotif : ${details.reason ?? ""}\n\n${details.link}`,
    },
    expired: {
      subject: `Commande ${details.reference} annulée : pas de paiement à temps`,
      text: `${bonjour}Aucun paiement n’a été déclaré pour votre commande ${details.reference} avant la fin du blocage : elle est annulée et le véhicule est de nouveau disponible.\n\n${details.link}`,
    },
  }[kind];
}

function field(event: OutboxEventEnvelope, name: string): string {
  const value = (event.payload as Record<string, unknown>)[name];
  if (typeof value !== "string") throw new Error(`Event ${event.id} carries no ${name}.`);
  return value;
}

export function salesEventHandlers(dependencies: { mail: MailTransport; baseUrl?: string }): Record<string, OutboxHandler> {
  const load = async (event: OutboxEventEnvelope) =>
    getDb().order.findUniqueOrThrow({
      where: { id: field(event, "orderId") },
      select: {
        id: true,
        reference: true,
        reservation: { select: { expiresAt: true } },
        customer: { select: { user: { select: { id: true, email: true, fullName: true, locale: true } } } },
      },
    });
  type Order = Awaited<ReturnType<typeof load>>;
  const link = (reference: string) => new URL(`/compte/commandes/${reference}`, dependencies.baseUrl ?? "http://localhost:3000").toString();
  const toTeam = async (event: OutboxEventEnvelope, type: string, order: Order) =>
    announce(dependencies.mail, event, { type, params: { orderId: order.id, reference: order.reference }, users: await administratorIds(), notificationKey: order.id });
  const toCustomer = (event: OutboxEventEnvelope, type: string, order: Order, message: { subject: string; text: string }) => {
    const person = order.customer.user;
    return announce(dependencies.mail, event, {
      type,
      params: { orderId: order.id, reference: order.reference },
      users: [person.id],
      mails: [{ audience: "customer", to: { userId: person.id, email: person.email, locale: person.locale }, message }],
    });
  };

  return {
    async [ORDER_EVENTS.created](event) {
      const order = await load(event);
      await toTeam(event, NOTIFICATION_ORDER_CREATED, order);
      const person = order.customer.user;
      await toCustomer(event, ORDER_EVENTS.created, order, orderMessage("created", person, { reference: order.reference, link: link(order.reference), holdUntil: order.reservation?.expiresAt }));
    },
    async [ORDER_EVENTS.cancelled](event) {
      const order = await load(event);
      const transition = await getDb().statusTransition.findUniqueOrThrow({ where: { id: field(event, "transitionId") }, select: { reason: true } });
      const person = order.customer.user;
      await toCustomer(event, ORDER_EVENTS.cancelled, order, orderMessage("cancelled", person, { reference: order.reference, link: link(order.reference), reason: transition.reason }));
    },
    async [ORDER_EVENTS.expired](event) {
      const order = await load(event);
      await toTeam(event, NOTIFICATION_ORDER_EXPIRED, order);
      const person = order.customer.user;
      await toCustomer(event, ORDER_EVENTS.expired, order, orderMessage("expired", person, { reference: order.reference, link: link(order.reference) }));
    },
  };
}
