import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandler } from "@/core/events/outbox";
import type { MailTransport } from "@/core/mail/mail-transport";
import { administratorIds, announce } from "@/modules/notifications";
import { CLAIM_EVENTS, NOTIFICATION_CLAIM_ANSWERED, NOTIFICATION_CLAIM_OPENED } from "./claims";
import { NOTIFICATION_REFUND_AFTER_PAYOUT, REFUND_EVENTS } from "./refunds";

type Person = { fullName: string; locale: string | null };
type Kind = "claimOpened" | "teamMessage" | "claimResolved" | "claimClosed" | "sellerResolved" | "refundExecuted";

/**
 * The e-mails of claims and refunds (lot 19), in the language of each account.
 * No amount and no text of the other party: the pages have them.
 */
export function afterSalesMessage(kind: Kind, person: Person, details: { reference: string; orderReference: string; link: string; text?: string | null }): { subject: string; text: string } {
  const { reference, orderReference, link } = details;
  const extra = details.text ? `\n\n${details.text}` : "";
  if (person.locale === "en") {
    const hello = `Hello ${person.fullName},\n\n`;
    return {
      claimOpened: { subject: `Claim ${reference} received`, text: `${hello}Your claim ${reference} about order ${orderReference} is recorded. Our team examines it and answers you in your customer space.\n\n${link}` },
      teamMessage: { subject: `Claim ${reference}: a message from our team`, text: `${hello}Our team wrote to you about claim ${reference} (order ${orderReference}).${extra}\n\nAnswer from your space:\n${link}` },
      claimResolved: { subject: `Claim ${reference}: proposed resolution`, text: `${hello}Our team proposes a resolution for claim ${reference}.${extra}\n\nIf it does not suit you, answer from your space:\n${link}` },
      claimClosed: { subject: `Claim ${reference} closed`, text: `${hello}Claim ${reference} about order ${orderReference} is closed.${extra}\n\n${link}` },
      sellerResolved: { subject: `Claim ${reference} on sale ${orderReference}: resolution`, text: `${hello}Our team proposed a resolution for claim ${reference} on your sale ${orderReference}.\n\n${link}` },
      refundExecuted: { subject: `Order ${orderReference}: refund sent`, text: `${hello}Our team sent refund ${reference} for your order ${orderReference}. Its amount and reference are on your order page.\n\n${link}` },
    }[kind];
  }
  if (person.locale === "zh") {
    const hello = `${person.fullName}，您好：\n\n`;
    return {
      claimOpened: { subject: `投诉 ${reference} 已收到`, text: `${hello}您就订单 ${orderReference} 提交的投诉 ${reference} 已登记。我们的团队会处理，并在您的客户空间答复。\n\n${link}` },
      teamMessage: { subject: `投诉 ${reference}：我们的团队给您留言`, text: `${hello}我们的团队就投诉 ${reference}（订单 ${orderReference}）给您留言。${extra}\n\n请在您的空间答复：\n${link}` },
      claimResolved: { subject: `投诉 ${reference}：建议的解决方案`, text: `${hello}我们的团队就投诉 ${reference} 提出了解决方案。${extra}\n\n如果您不满意，请在您的空间答复：\n${link}` },
      claimClosed: { subject: `投诉 ${reference} 已关闭`, text: `${hello}订单 ${orderReference} 的投诉 ${reference} 已关闭。${extra}\n\n${link}` },
      sellerResolved: { subject: `销售 ${orderReference} 的投诉 ${reference}：解决方案`, text: `${hello}我们的团队就您的销售 ${orderReference} 的投诉 ${reference} 提出了解决方案。\n\n${link}` },
      refundExecuted: { subject: `订单 ${orderReference}：退款已汇出`, text: `${hello}我们的团队已汇出订单 ${orderReference} 的退款 ${reference}。金额和编号见您的订单页面。\n\n${link}` },
    }[kind];
  }
  const bonjour = `Bonjour ${person.fullName},\n\n`;
  return {
    claimOpened: {
      subject: `Réclamation ${reference} reçue`,
      text: `${bonjour}Votre réclamation ${reference} sur la commande ${orderReference} est enregistrée. Notre équipe l’examine et vous répond dans votre espace client.\n\n${link}`,
    },
    teamMessage: {
      subject: `Réclamation ${reference} : un message de notre équipe`,
      text: `${bonjour}Notre équipe vous a écrit au sujet de la réclamation ${reference} (commande ${orderReference}).${extra}\n\nRépondez depuis votre espace :\n${link}`,
    },
    claimResolved: {
      subject: `Réclamation ${reference} : résolution proposée`,
      text: `${bonjour}Notre équipe propose une résolution pour la réclamation ${reference}.${extra}\n\nSi elle ne vous convient pas, répondez depuis votre espace :\n${link}`,
    },
    claimClosed: { subject: `Réclamation ${reference} close`, text: `${bonjour}La réclamation ${reference} sur la commande ${orderReference} est close.${extra}\n\n${link}` },
    sellerResolved: {
      subject: `Réclamation ${reference} sur la vente ${orderReference} : résolution`,
      text: `${bonjour}Notre équipe a proposé une résolution pour la réclamation ${reference} sur votre vente ${orderReference}.\n\n${link}`,
    },
    refundExecuted: {
      subject: `Commande ${orderReference} : remboursement envoyé`,
      text: `${bonjour}Notre équipe a envoyé le remboursement ${reference} de votre commande ${orderReference}. Son montant et sa référence figurent sur la page de votre commande.\n\n${link}`,
    },
  }[kind];
}

function field(event: OutboxEventEnvelope, name: string): string {
  const value = (event.payload as Record<string, unknown>)[name];
  if (typeof value !== "string") throw new Error(`Event ${event.id} carries no ${name}.`);
  return value;
}

/** Notifications of the parties of a claim (lot 21); those of the team are in `claims.ts` and `refunds.ts`. */
export const PARTY_NOTIFICATIONS = {
  teamMessage: "aftersales.claim.team_message",
  resolved: "aftersales.claim.resolved",
  closed: "aftersales.claim.closed",
  refundExecuted: "aftersales.refund.executed",
} as const;

export function afterSalesEventHandlers(dependencies: { mail: MailTransport; baseUrl?: string }): Record<string, OutboxHandler> {
  const url = (path: string) => new URL(path, dependencies.baseUrl ?? "http://localhost:3000").toString();
  const loadClaim = (claimId: string) =>
    getDb().claim.findUniqueOrThrow({
      where: { id: claimId },
      select: {
        id: true,
        reference: true,
        resolution: true,
        closureReason: true,
        order: {
          select: {
            reference: true,
            customer: { select: { user: { select: { id: true, email: true, fullName: true, locale: true } } } },
            sellerCompany: { select: { members: { where: { status: "ACTIVE" }, select: { id: true, email: true, fullName: true, locale: true } } } },
          },
        },
      },
    });
  type Claim = Awaited<ReturnType<typeof loadClaim>>;
  const params = (claim: Claim) => ({ claimReference: claim.reference, orderReference: claim.order.reference });
  const toCustomer = (event: OutboxEventEnvelope, type: string, claim: Claim, kind: Kind, text?: string | null) => {
    const person = claim.order.customer.user;
    const details = { reference: claim.reference, orderReference: claim.order.reference, link: url(`/compte/reclamations/${claim.reference}`), text };
    return announce(dependencies.mail, event, {
      type,
      params: params(claim),
      users: [person.id],
      mails: [{ audience: "customer", to: { userId: person.id, email: person.email, locale: person.locale }, message: afterSalesMessage(kind, person, details) }],
    });
  };
  const toSeller = (event: OutboxEventEnvelope, type: string, claim: Claim, kind: Kind, text?: string | null) => {
    const members = claim.order.sellerCompany.members;
    const details = { reference: claim.reference, orderReference: claim.order.reference, link: url(`/vendeur/reclamations/${claim.reference}`), text };
    return announce(dependencies.mail, event, {
      type,
      params: params(claim),
      users: members.map((member) => member.id),
      mails: members.map((member) => ({ audience: "seller", to: { userId: member.id, email: member.email, locale: member.locale }, message: afterSalesMessage(kind, member, details) })),
    });
  };
  const toTeam = async (event: OutboxEventEnvelope, type: string, params: Record<string, string>, key: string) =>
    announce(dependencies.mail, event, { type, params, users: await administratorIds(), notificationKey: key });

  return {
    async [CLAIM_EVENTS.opened](event) {
      const claim = await loadClaim(field(event, "claimId"));
      await toTeam(event, NOTIFICATION_CLAIM_OPENED, params(claim), claim.id);
      await toCustomer(event, CLAIM_EVENTS.opened, claim, "claimOpened");
    },
    async [CLAIM_EVENTS.message](event) {
      const message = await getDb().claimMessage.findUniqueOrThrow({
        where: { id: field(event, "messageId") },
        select: { id: true, claimId: true, channel: true, body: true, author: { select: { role: true } } },
      });
      const claim = await loadClaim(message.claimId);
      if (message.author.role !== "ADMIN") {
        await toTeam(event, NOTIFICATION_CLAIM_ANSWERED, { claimReference: claim.reference, channel: message.channel }, message.id);
        return;
      }
      // A note of the team to a party: that party is told, with the text.
      if (message.channel === "CUSTOMER") await toCustomer(event, PARTY_NOTIFICATIONS.teamMessage, claim, "teamMessage", message.body);
      if (message.channel === "SELLER") await toSeller(event, PARTY_NOTIFICATIONS.teamMessage, claim, "teamMessage", message.body);
    },
    async [CLAIM_EVENTS.updated](event) {
      const transition = await getDb().statusTransition.findUniqueOrThrow({ where: { id: field(event, "transitionId") }, select: { toStatus: true } });
      const claim = await loadClaim(field(event, "claimId"));
      if (transition.toStatus === "RESOLVED") {
        await toCustomer(event, PARTY_NOTIFICATIONS.resolved, claim, "claimResolved", claim.resolution);
        await toSeller(event, PARTY_NOTIFICATIONS.resolved, claim, "sellerResolved");
      }
      if (transition.toStatus === "CLOSED") await toCustomer(event, PARTY_NOTIFICATIONS.closed, claim, "claimClosed", claim.closureReason);
    },
    async [REFUND_EVENTS.executed](event) {
      const refund = await getDb().refund.findUniqueOrThrow({
        where: { id: field(event, "refundId") },
        select: { id: true, reference: true, payment: { select: { order: { select: { reference: true, customer: { select: { user: { select: { id: true, email: true, fullName: true, locale: true } } } } } } } } },
      });
      const order = refund.payment.order;
      const person = order.customer.user;
      const details = { reference: refund.reference, orderReference: order.reference, link: url(`/compte/commandes/${order.reference}`) };
      // The sale was already paid to the seller: the team has a sum to recover from the next payouts (BD-06).
      if ((event.payload as Record<string, unknown>).sellerPaidOut === true && field(event, "sellerShareMinor") !== "0") {
        await toTeam(
          event,
          NOTIFICATION_REFUND_AFTER_PAYOUT,
          { refundReference: refund.reference, orderReference: order.reference, sellerShareMinor: field(event, "sellerShareMinor") },
          refund.id,
        );
      }
      await announce(dependencies.mail, event, {
        type: PARTY_NOTIFICATIONS.refundExecuted,
        params: { refundReference: refund.reference, orderReference: order.reference },
        users: [person.id],
        mails: [{ audience: "customer", to: { userId: person.id, email: person.email, locale: person.locale }, message: afterSalesMessage("refundExecuted", person, details) }],
      });
    },
  };
}
