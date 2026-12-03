import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandler } from "@/core/events/outbox";
import type { MailTransport } from "@/core/mail/mail-transport";

/** Events of the payments (lot 15). Each one leaves after the commit of its change. */
export const PAYMENT_EVENTS = {
  declared: "sales.payment.declared",
  confirmed: "sales.payment.confirmed",
  rejected: "sales.payment.rejected",
} as const;

/** Notification of the administrators: a payment waits for its reconciliation. */
export const NOTIFICATION_PAYMENT_DECLARED = "sales.payment.declared";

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
      select: { id: true, reference: true, order: { select: { reference: true, customer: { select: { user: { select: { email: true, fullName: true, locale: true } } } } } } },
    });
  const link = (reference: string) => new URL(`/compte/commandes/${reference}`, dependencies.baseUrl ?? "http://localhost:3000").toString();

  return {
    async [PAYMENT_EVENTS.declared](event) {
      const payment = await load(event);
      const admins = await getDb().user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
      await getDb().notification.createMany({
        data: admins.map((admin) => ({
          recipientId: admin.id,
          type: NOTIFICATION_PAYMENT_DECLARED,
          params: { paymentId: payment.id, reference: payment.reference, orderReference: payment.order.reference },
          dedupeKey: `${NOTIFICATION_PAYMENT_DECLARED}:${payment.id}`,
        })),
        skipDuplicates: true,
      });
    },
    async [PAYMENT_EVENTS.confirmed](event) {
      const payment = await load(event);
      const person = payment.order.customer.user;
      await dependencies.mail.send({ to: person.email, ...paymentMessage("confirmed", person, { orderReference: payment.order.reference, link: link(payment.order.reference) }) });
    },
    async [PAYMENT_EVENTS.rejected](event) {
      const payment = await load(event);
      const transition = await getDb().statusTransition.findUniqueOrThrow({ where: { id: field(event, "transitionId") }, select: { reason: true } });
      const person = payment.order.customer.user;
      await dependencies.mail.send({
        to: person.email,
        ...paymentMessage("rejected", person, { orderReference: payment.order.reference, link: link(payment.order.reference), reason: transition.reason }),
      });
    },
  };
}
