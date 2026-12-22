import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandler } from "@/core/events/outbox";
import type { MailTransport } from "@/core/mail/mail-transport";
import { administratorIds, announce } from "@/modules/notifications";

/** Events of the payments (lot 15). Each one leaves after the commit of its change. */
export const PAYMENT_EVENTS = {
  declared: "sales.payment.declared",
  confirmed: "sales.payment.confirmed",
  rejected: "sales.payment.rejected",
} as const;

/** Notification of the administrators: a payment waits for its reconciliation. */
export const NOTIFICATION_PAYMENT_DECLARED = "sales.payment.declared";
/** Notification of the seller: a sale is paid (lot 21). */
export const NOTIFICATION_SALE_PAID = "sales.sale.paid";

/** The e-mails of a payment, in the language of the account. No amount: the order page has them. */
export function paymentMessage(
  kind: "confirmed" | "rejected",
  person: { fullName: string; locale: string | null },
  details: { orderReference: string; link: string; reason?: string | null },
): { subject: string; text: string } {
  if (person.locale === "en") {
    const hello = `Hello ${person.fullName},\n\n`;
    return {
      confirmed: {
        subject: `Order ${details.orderReference}: payment received`,
        text: `${hello}Our team checked and confirmed your payment: your order ${details.orderReference} is confirmed.\n\n${details.link}`,
      },
      rejected: {
        subject: `Order ${details.orderReference}: payment not found`,
        text: `${hello}Our team could not confirm the payment you declared for order ${details.orderReference}.\n\nReason: ${details.reason ?? ""}\n\nYou can declare it again from your order:\n${details.link}`,
      },
    }[kind];
  }
  if (person.locale === "zh") {
    const hello = `${person.fullName}，您好：\n\n`;
    return {
      confirmed: {
        subject: `订单 ${details.orderReference}：付款已到账`,
        text: `${hello}我们的团队已核对并确认您的付款：您的订单 ${details.orderReference} 已确认。\n\n${details.link}`,
      },
      rejected: {
        subject: `订单 ${details.orderReference}：未找到该笔付款`,
        text: `${hello}我们的团队未能确认您为订单 ${details.orderReference} 申报的付款。\n\n原因：${details.reason ?? ""}\n\n您可以在订单页面重新申报：\n${details.link}`,
      },
    }[kind];
  }
  const bonjour = `Bonjour ${person.fullName},\n\n`;
  return {
    confirmed: {
      subject: `Commande ${details.orderReference} : paiement reçu`,
      text: `${bonjour}Notre équipe a vérifié et confirmé votre paiement : votre commande ${details.orderReference} est confirmée.\n\n${details.link}`,
    },
    rejected: {
      subject: `Commande ${details.orderReference} : paiement non retrouvé`,
      text: `${bonjour}Notre équipe n’a pas pu confirmer le paiement que vous avez déclaré pour la commande ${details.orderReference}.\n\nMotif : ${details.reason ?? ""}\n\nVous pouvez le déclarer de nouveau depuis votre commande :\n${details.link}`,
    },
  }[kind];
}

function field(event: OutboxEventEnvelope, name: string): string {
  const value = (event.payload as Record<string, unknown>)[name];
  if (typeof value !== "string") throw new Error(`Event ${event.id} carries no ${name}.`);
  return value;
}

export function paymentEventHandlers(dependencies: { mail: MailTransport; baseUrl?: string }): Record<string, OutboxHandler> {
  const load = (event: OutboxEventEnvelope) =>
    getDb().payment.findUniqueOrThrow({
      where: { id: field(event, "paymentId") },
      select: {
        id: true,
        reference: true,
        order: {
          select: {
            id: true,
            reference: true,
            customer: { select: { user: { select: { id: true, email: true, fullName: true, locale: true } } } },
            sellerCompany: { select: { members: { where: { status: "ACTIVE" }, select: { id: true } } } },
          },
        },
      },
    });
  const link = (reference: string) => new URL(`/compte/commandes/${reference}`, dependencies.baseUrl ?? "http://localhost:3000").toString();
  const params = (payment: Awaited<ReturnType<typeof load>>) => ({ paymentId: payment.id, reference: payment.reference, orderReference: payment.order.reference });

  return {
    async [PAYMENT_EVENTS.declared](event) {
      const payment = await load(event);
      await announce(dependencies.mail, event, { type: NOTIFICATION_PAYMENT_DECLARED, params: params(payment), users: await administratorIds(), notificationKey: payment.id });
    },
    async [PAYMENT_EVENTS.confirmed](event) {
      const payment = await load(event);
      const person = payment.order.customer.user;
      await announce(dependencies.mail, event, {
        type: PAYMENT_EVENTS.confirmed,
        params: params(payment),
        users: [person.id],
        mails: [
          {
            audience: "customer",
            to: { userId: person.id, email: person.email, locale: person.locale },
            message: paymentMessage("confirmed", person, { orderReference: payment.order.reference, link: link(payment.order.reference) }),
          },
        ],
      });
      // The seller learns of a paid sale in the notification centre; the sale page has the rest.
      await announce(dependencies.mail, event, {
        type: NOTIFICATION_SALE_PAID,
        params: params(payment),
        users: payment.order.sellerCompany.members.map((member) => member.id),
      });
    },
    async [PAYMENT_EVENTS.rejected](event) {
      const payment = await load(event);
      const transition = await getDb().statusTransition.findUniqueOrThrow({ where: { id: field(event, "transitionId") }, select: { reason: true } });
      const person = payment.order.customer.user;
      await announce(dependencies.mail, event, {
        type: PAYMENT_EVENTS.rejected,
        params: params(payment),
        users: [person.id],
        mails: [
          {
            audience: "customer",
            to: { userId: person.id, email: person.email, locale: person.locale },
            message: paymentMessage("rejected", person, { orderReference: payment.order.reference, link: link(payment.order.reference), reason: transition.reason }),
          },
        ],
      });
    },
  };
}
