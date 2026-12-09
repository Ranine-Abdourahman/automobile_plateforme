import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandler } from "@/core/events/outbox";
import type { MailTransport } from "@/core/mail/mail-transport";
import { announce } from "@/modules/notifications";
import type { DeliveryIncidentType, DeliveryStatus } from "@/generated/prisma/client";
import { DELIVERY_EVENTS } from "./deliveries";

type Locale = "fr" | "en";
type Person = { fullName: string; locale: string | null };

const STEPS: Record<Locale, Record<DeliveryStatus, string>> = {
  fr: {
    TO_COLLECT: "à enlever",
    COLLECTED: "pris en charge",
    IN_TRANSIT: "en transit",
    ARRIVED: "arrivé",
    DELIVERY_SCHEDULED: "livraison planifiée",
    DELIVERED: "livré",
    INCIDENT: "incident",
  },
  en: {
    TO_COLLECT: "to be collected",
    COLLECTED: "collected",
    IN_TRANSIT: "in transit",
    ARRIVED: "arrived",
    DELIVERY_SCHEDULED: "delivery scheduled",
    DELIVERED: "delivered",
    INCIDENT: "incident",
  },
};

const INCIDENTS: Record<Locale, Record<DeliveryIncidentType, string>> = {
  fr: {
    CUSTOMER_ABSENT: "absence du destinataire",
    DELAY: "retard",
    TRANSPORT_INTERRUPTED: "transport interrompu",
    DAMAGE: "dommage",
    NON_CONFORMING_VEHICLE: "véhicule non conforme",
    DELIVERY_REFUSED: "livraison refusée",
  },
  en: {
    CUSTOMER_ABSENT: "recipient absent",
    DELAY: "delay",
    TRANSPORT_INTERRUPTED: "transport interrupted",
    DAMAGE: "damage",
    NON_CONFORMING_VEHICLE: "vehicle not as agreed",
    DELIVERY_REFUSED: "delivery refused",
  },
};

function localeOf(person: Person): Locale {
  return person.locale === "en" ? "en" : "fr";
}

function dateText(instant: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Djibouti" }).format(instant);
}

/**
 * The e-mails of a delivery, in the language of each account. An estimate is
 * always written as an estimate (LIV-06); an appointment as an appointment.
 */
export function deliveryMessage(
  kind: "openedCustomer" | "openedSeller" | "updated" | "deliveredCustomer" | "deliveredSeller",
  person: Person,
  details: {
    reference: string;
    link: string;
    status?: DeliveryStatus;
    incidentType?: DeliveryIncidentType | null;
    estimate?: Date | null;
    note?: string | null;
  },
): { subject: string; text: string } {
  const locale = localeOf(person);
  const { reference, link } = details;
  if (locale === "en") {
    const hello = `Hello ${person.fullName},\n\n`;
    const step = details.status ? STEPS.en[details.status] : "";
    const what = details.status === "INCIDENT" && details.incidentType ? `incident: ${INCIDENTS.en[details.incidentType]}` : step;
    const date = details.estimate
      ? details.status === "DELIVERY_SCHEDULED"
        ? `\nDelivery appointment: ${dateText(details.estimate, locale)}.`
        : `\nEstimated delivery (an estimate, not a promise): ${dateText(details.estimate, locale)}.`
      : "";
    const note = details.note ? `\n\n${details.note}` : "";
    return {
      openedCustomer: { subject: `Order ${reference}: delivery in preparation`, text: `${hello}Our team is preparing the delivery of your order ${reference}. You will be told of each step.\n\n${link}` },
      openedSeller: {
        subject: `Sale ${reference}: confirm the vehicle is available`,
        text: `${hello}The payment of order ${reference} is confirmed and our team is preparing its collection. Please confirm the vehicle is available and say where and whom to collect it from.\n\n${link}`,
      },
      updated: { subject: `Order ${reference}: ${what}`, text: `${hello}Delivery of your order ${reference}: ${what}.${date}${note}\n\n${link}` },
      deliveredCustomer: { subject: `Order ${reference}: vehicle handed over`, text: `${hello}The hand-over of your order ${reference} is recorded. Its details and proof are on your order page.\n\n${link}` },
      deliveredSeller: { subject: `Sale ${reference}: vehicle delivered`, text: `${hello}Our team handed over the vehicle of sale ${reference} to the customer.\n\n${link}` },
    }[kind];
  }
  const bonjour = `Bonjour ${person.fullName},\n\n`;
  const step = details.status ? STEPS.fr[details.status] : "";
  const what = details.status === "INCIDENT" && details.incidentType ? `incident : ${INCIDENTS.fr[details.incidentType]}` : step;
  const date = details.estimate
    ? details.status === "DELIVERY_SCHEDULED"
      ? `\nRendez-vous de livraison : ${dateText(details.estimate, locale)}.`
      : `\nLivraison estimée (une estimation, pas un engagement) : ${dateText(details.estimate, locale)}.`
    : "";
  const note = details.note ? `\n\n${details.note}` : "";
  return {
    openedCustomer: {
      subject: `Commande ${reference} : livraison en préparation`,
      text: `${bonjour}Notre équipe prépare la livraison de votre commande ${reference}. Vous serez informé de chaque étape.\n\n${link}`,
    },
    openedSeller: {
      subject: `Vente ${reference} : confirmez la disponibilité du véhicule`,
      text: `${bonjour}Le paiement de la commande ${reference} est confirmé et notre équipe prépare l’enlèvement. Confirmez que le véhicule est disponible et indiquez où et auprès de qui l’enlever.\n\n${link}`,
    },
    updated: { subject: `Commande ${reference} : ${what}`, text: `${bonjour}Livraison de votre commande ${reference} : ${what}.${date}${note}\n\n${link}` },
    deliveredCustomer: {
      subject: `Commande ${reference} : véhicule remis`,
      text: `${bonjour}La remise de votre commande ${reference} est enregistrée. Son détail et sa preuve figurent sur la page de votre commande.\n\n${link}`,
    },
    deliveredSeller: { subject: `Vente ${reference} : véhicule livré`, text: `${bonjour}Notre équipe a remis au client le véhicule de la vente ${reference}.\n\n${link}` },
  }[kind];
}

function field(event: OutboxEventEnvelope, name: string): string {
  const value = (event.payload as Record<string, unknown>)[name];
  if (typeof value !== "string") throw new Error(`Event ${event.id} carries no ${name}.`);
  return value;
}

export function deliveryEventHandlers(dependencies: { mail: MailTransport; baseUrl?: string }): Record<string, OutboxHandler> {
  const url = (path: string) => new URL(path, dependencies.baseUrl ?? "http://localhost:3000").toString();
  const load = (deliveryId: string) =>
    getDb().delivery.findUniqueOrThrow({
      where: { id: deliveryId },
      select: {
        order: {
          select: {
            reference: true,
            customer: { select: { user: { select: { id: true, email: true, fullName: true, locale: true } } } },
            sellerCompany: { select: { members: { where: { status: "ACTIVE" }, select: { id: true, email: true, fullName: true, locale: true } } } },
          },
        },
      },
    });
  type Order = Awaited<ReturnType<typeof load>>["order"];
  type Message = (person: Person, link: string) => { subject: string; text: string };
  const toCustomer = (event: OutboxEventEnvelope, type: string, order: Order, message: Message, params: Record<string, string> = {}) => {
    const person = order.customer.user;
    return announce(dependencies.mail, event, {
      type,
      params: { reference: order.reference, ...params },
      users: [person.id],
      mails: [{ audience: "customer", to: { userId: person.id, email: person.email, locale: person.locale }, message: message(person, url(`/compte/commandes/${order.reference}`)) }],
    });
  };
  const toSeller = (event: OutboxEventEnvelope, type: string, order: Order, message: Message) => {
    const members = order.sellerCompany.members;
    return announce(dependencies.mail, event, {
      type,
      params: { reference: order.reference },
      users: members.map((member) => member.id),
      mails: members.map((member) => ({
        audience: "seller",
        to: { userId: member.id, email: member.email, locale: member.locale },
        message: message(member, url(`/vendeur/ventes/${order.reference}`)),
      })),
    });
  };

  return {
    async [DELIVERY_EVENTS.opened](event) {
      const { order } = await load(field(event, "deliveryId"));
      await toCustomer(event, DELIVERY_EVENTS.opened, order, (person, link) => deliveryMessage("openedCustomer", person, { reference: order.reference, link }));
      await toSeller(event, DELIVERY_EVENTS.opened, order, (person, link) => deliveryMessage("openedSeller", person, { reference: order.reference, link }));
    },
    async [DELIVERY_EVENTS.updated](event) {
      const step = await getDb().deliveryEvent.findUniqueOrThrow({
        where: { id: field(event, "deliveryEventId") },
        select: { deliveryId: true, status: true, incidentType: true, estimatedDeliveryAt: true, note: true },
      });
      const { order } = await load(step.deliveryId);
      await toCustomer(
        event,
        DELIVERY_EVENTS.updated,
        order,
        (person, link) =>
          deliveryMessage("updated", person, { reference: order.reference, link, status: step.status, incidentType: step.incidentType, estimate: step.estimatedDeliveryAt, note: step.note }),
        { status: step.status },
      );
    },
    async [DELIVERY_EVENTS.delivered](event) {
      const { order } = await load(field(event, "deliveryId"));
      await toCustomer(event, DELIVERY_EVENTS.delivered, order, (person, link) => deliveryMessage("deliveredCustomer", person, { reference: order.reference, link }));
      await toSeller(event, DELIVERY_EVENTS.delivered, order, (person, link) => deliveryMessage("deliveredSeller", person, { reference: order.reference, link }));
    },
  };
}
