import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandler } from "@/core/events/outbox";
import type { MailTransport } from "@/core/mail/mail-transport";
import { announce } from "@/modules/notifications";
import { PAYOUT_EVENTS } from "./payouts";

/** The e-mails of a payout to the seller's members, in the language of each account. No amount: the payout page has it. */
export function payoutMessage(kind: "executed" | "failed", person: { fullName: string; locale: string | null }, details: { reference: string; link: string }) {
  if (person.locale === "en") {
    const hello = `Hello ${person.fullName},\n\n`;
    return {
      executed: {
        subject: `Payout ${details.reference}: transfer made`,
        text: `${hello}Our team made the transfer of payout ${details.reference}. Its reference and proof are on your statement.\n\n${details.link}`,
      },
      failed: {
        subject: `Payout ${details.reference}: transfer failed`,
        text: `${hello}The transfer of payout ${details.reference} failed. The sums it covered stay due to you and will go to a new payout.\n\n${details.link}`,
      },
    }[kind];
  }
  if (person.locale === "zh") {
    const hello = `${person.fullName}，您好：\n\n`;
    return {
      executed: {
        subject: `结算单 ${details.reference}：已转账`,
        text: `${hello}我们的团队已完成结算单 ${details.reference} 的转账。转账编号和凭证见您的对账单。\n\n${details.link}`,
      },
      failed: {
        subject: `结算单 ${details.reference}：转账失败`,
        text: `${hello}结算单 ${details.reference} 的转账失败。其中的款项仍应付给您，将列入新的结算单。\n\n${details.link}`,
      },
    }[kind];
  }
  const bonjour = `Bonjour ${person.fullName},\n\n`;
  return {
    executed: {
      subject: `Reversement ${details.reference} : virement effectué`,
      text: `${bonjour}Notre équipe a effectué le virement du reversement ${details.reference}. Sa référence et sa preuve figurent sur votre relevé.\n\n${details.link}`,
    },
    failed: {
      subject: `Reversement ${details.reference} : virement en échec`,
      text: `${bonjour}Le virement du reversement ${details.reference} a échoué. Les sommes qu’il couvrait vous restent dues et iront dans un nouveau reversement.\n\n${details.link}`,
    },
  }[kind];
}

export function payoutEventHandlers(dependencies: { mail: MailTransport; baseUrl?: string }): Record<string, OutboxHandler> {
  const send = async (event: OutboxEventEnvelope, type: string, kind: "executed" | "failed") => {
    const payoutId = (event.payload as Record<string, unknown>).payoutId;
    if (typeof payoutId !== "string") throw new Error(`Event ${event.id} carries no payoutId.`);
    const payout = await getDb().payout.findUniqueOrThrow({
      where: { id: payoutId },
      select: { reference: true, sellerCompany: { select: { members: { where: { status: "ACTIVE" }, select: { id: true, email: true, fullName: true, locale: true } } } } },
    });
    const link = new URL(`/vendeur/reversements/${payout.reference}`, dependencies.baseUrl ?? "http://localhost:3000").toString();
    const members = payout.sellerCompany.members;
    await announce(dependencies.mail, event, {
      type,
      params: { reference: payout.reference },
      users: members.map((member) => member.id),
      mails: members.map((member) => ({
        audience: "seller",
        to: { userId: member.id, email: member.email, locale: member.locale },
        message: payoutMessage(kind, member, { reference: payout.reference, link }),
      })),
    });
  };
  return {
    [PAYOUT_EVENTS.executed]: (event) => send(event, PAYOUT_EVENTS.executed, "executed"),
    [PAYOUT_EVENTS.failed]: (event) => send(event, PAYOUT_EVENTS.failed, "failed"),
  };
}
