import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandler } from "@/core/events/outbox";
import { type Language, languageOf, messageDateTime } from "@/core/i18n/language";
import type { MailTransport } from "@/core/mail/mail-transport";
import { announce } from "@/modules/notifications";
import type { DeliveryIncidentType, DeliveryStatus } from "@/generated/prisma/client";
import { DELIVERY_EVENTS } from "./deliveries";

type Person = { fullName: string; locale: string | null };

const STEPS: Record<Language, Record<DeliveryStatus, string>> = {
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
  zh: {
    TO_COLLECT: "待提车",
    COLLECTED: "已提车",
    IN_TRANSIT: "运输中",
    ARRIVED: "已到达",
    DELIVERY_SCHEDULED: "已约定交车",
    DELIVERED: "已交付",
    INCIDENT: "异常",
  },
};

const INCIDENTS: Record<Language, Record<DeliveryIncidentType, string>> = {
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
  zh: {
    CUSTOMER_ABSENT: "收车人不在",
    DELAY: "延误",
    TRANSPORT_INTERRUPTED: "运输中断",
    DAMAGE: "损坏",
    NON_CONFORMING_VEHICLE: "车辆与约定不符",
    DELIVERY_REFUSED: "拒收",
  },
};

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
  const locale = languageOf(person.locale);
  const { reference, link } = details;
  if (locale === "en") {
    const hello = `Hello ${person.fullName},\n\n`;
    const step = details.status ? STEPS.en[details.status] : "";
    const what = details.status === "INCIDENT" && details.incidentType ? `incident: ${INCIDENTS.en[details.incidentType]}` : step;
    const date = details.estimate
      ? details.status === "DELIVERY_SCHEDULED"
        ? `\nDelivery appointment: ${messageDateTime(details.estimate, locale)}.`
        : `\nEstimated delivery (an estimate, not a promise): ${messageDateTime(details.estimate, locale)}.`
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
  if (locale === "zh") {
    const hello = `${person.fullName}，您好：\n\n`;
    const step = details.status ? STEPS.zh[details.status] : "";
    const what = details.status === "INCIDENT" && details.incidentType ? `异常：${INCIDENTS.zh[details.incidentType]}` : step;
    const date = details.estimate
      ? details.status === "DELIVERY_SCHEDULED"
        ? `\n交车预约：${messageDateTime(details.estimate, locale)}。`
        : `\n预计交付（仅为预计，并非承诺）：${messageDateTime(details.estimate, locale)}。`
      : "";
    const note = details.note ? `\n\n${details.note}` : "";
    return {
      openedCustomer: { subject: `订单 ${reference}：正在准备交付`, text: `${hello}我们的团队正在准备您的订单 ${reference} 的交付。每一步都会通知您。\n\n${link}` },
      openedSeller: {
        subject: `销售 ${reference}：请确认车辆可提取`,
        text: `${hello}订单 ${reference} 的付款已确认，我们的团队正在准备提车。请确认车辆可以提取，并说明提车地点和联系人。\n\n${link}`,
      },
      updated: { subject: `订单 ${reference}：${what}`, text: `${hello}您的订单 ${reference} 的交付进展：${what}。${date}${note}\n\n${link}` },
      deliveredCustomer: { subject: `订单 ${reference}：车辆已交付`, text: `${hello}您的订单 ${reference} 的交车已登记。详情和凭证见您的订单页面。\n\n${link}` },
      deliveredSeller: { subject: `销售 ${reference}：车辆已交付`, text: `${hello}我们的团队已将销售 ${reference} 的车辆交给客户。\n\n${link}` },
    }[kind];
  }
  const bonjour = `Bonjour ${person.fullName},\n\n`;
  const step = details.status ? STEPS.fr[details.status] : "";
  const what = details.status === "INCIDENT" && details.incidentType ? `incident : ${INCIDENTS.fr[details.incidentType]}` : step;
  const date = details.estimate
    ? details.status === "DELIVERY_SCHEDULED"
      ? `\nRendez-vous de livraison : ${messageDateTime(details.estimate, locale)}.`
      : `\nLivraison estimée (une estimation, pas un engagement) : ${messageDateTime(details.estimate, locale)}.`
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
