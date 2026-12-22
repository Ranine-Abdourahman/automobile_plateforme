import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandlers } from "@/core/events/outbox";
import type { MailMessage, MailTransport } from "@/core/mail/mail-transport";
import { administratorIds, announce } from "@/modules/notifications";

/** Business events of the catalogue (lot 11). Delivery is at least once: handlers can run again. */
export const LISTING_EVENTS = {
  /** A seller submitted a listing or a change (lot 21): the administrators have it to examine. */
  submitted: "catalog.listing.submitted",
  approved: "catalog.listing.approved",
  changesRequested: "catalog.listing.changes_requested",
  rejected: "catalog.listing.rejected",
} as const;

type Kind = "approved" | "changesRequested" | "rejected";

/** The e-mail to the seller after a decision, in the seller's language (French by default). */
export function listingDecisionMessage(kind: Kind, listing: { title: string; reference: string; locale: string | null }, reason: string): Omit<MailMessage, "to"> {
  if (listing.locale === "en") {
    const hello = `Hello,\n\nThis message concerns your listing ${listing.title} (${listing.reference}).\n\n`;
    return {
      approved: { subject: "Your listing is published", text: `${hello}Our team approved it: it is now visible in the catalogue.` },
      changesRequested: { subject: "Your listing: corrections needed", text: `${hello}Our team asks for the following corrections:\n\n${reason}\n\nSign in to correct it, then submit it again.` },
      rejected: { subject: "Your listing was not accepted", text: `${hello}Our team cannot accept it.\n\nReason: ${reason}` },
    }[kind];
  }
  if (listing.locale === "zh") {
    const hello = `您好：\n\n此邮件涉及您的车源 ${listing.title}（${listing.reference}）。\n\n`;
    return {
      approved: { subject: "您的车源已发布", text: `${hello}我们的团队已审核通过：现在可以在目录中看到。` },
      changesRequested: { subject: "您的车源：需要更正", text: `${hello}我们的团队要求以下更正：\n\n${reason}\n\n请登录更正后重新提交。` },
      rejected: { subject: "您的车源未通过", text: `${hello}我们的团队无法接受此车源。\n\n原因：${reason}` },
    }[kind];
  }
  const bonjour = `Bonjour,\n\nCe message concerne votre annonce ${listing.title} (${listing.reference}).\n\n`;
  return {
    approved: { subject: "Votre annonce est publiée", text: `${bonjour}Notre équipe l’a approuvée : elle est désormais visible dans le catalogue.` },
    changesRequested: {
      subject: "Votre annonce : corrections demandées",
      text: `${bonjour}Notre équipe demande les corrections suivantes :\n\n${reason}\n\nConnectez-vous pour la corriger, puis soumettez-la à nouveau.`,
    },
    rejected: { subject: "Votre annonce n’a pas été retenue", text: `${bonjour}Notre équipe ne peut pas la retenir.\n\nMotif : ${reason}` },
  }[kind];
}

export function catalogEventHandlers(dependencies: { mail: MailTransport }): OutboxHandlers {
  const revisionIdOf = (event: OutboxEventEnvelope): string => {
    const revisionId = (event.payload as { revisionId?: unknown } | null)?.revisionId;
    if (typeof revisionId !== "string") throw new Error(`Event ${event.id} carries no revision.`);
    return revisionId;
  };
  const load = (revisionId: string) =>
    getDb().listingRevision.findUniqueOrThrow({
      where: { id: revisionId },
      select: {
        id: true,
        brand: true,
        modelName: true,
        moderationDecision: { select: { reason: true } },
        vehicle: {
          select: {
            reference: true,
            sellerCompany: {
              select: {
                contactEmail: true,
                members: { where: { status: "ACTIVE" }, select: { id: true, locale: true }, orderBy: { createdAt: "asc" } },
                application: { select: { locale: true } },
              },
            },
          },
        },
      },
    });
  const titleOf = (revision: Awaited<ReturnType<typeof load>>) => [revision.brand, revision.modelName].filter(Boolean).join(" ") || revision.vehicle.reference;

  const decided = (type: string, kind: Kind) => async (event: OutboxEventEnvelope) => {
    const revision = await load(revisionIdOf(event));
    const company = revision.vehicle.sellerCompany;
    const title = titleOf(revision);
    const locale = company.members[0]?.locale ?? company.application.locale;
    await announce(dependencies.mail, event, {
      type,
      params: { reference: revision.vehicle.reference, title },
      users: company.members.map((member) => member.id),
      mails: [
        {
          audience: "seller",
          to: { email: company.contactEmail, locale },
          message: listingDecisionMessage(kind, { title, reference: revision.vehicle.reference, locale }, revision.moderationDecision?.reason ?? ""),
        },
      ],
    });
  };
  return {
    async [LISTING_EVENTS.submitted](event) {
      const revision = await load(revisionIdOf(event));
      await announce(dependencies.mail, event, {
        type: LISTING_EVENTS.submitted,
        params: { revisionId: revision.id, reference: revision.vehicle.reference, title: titleOf(revision) },
        users: await administratorIds(),
      });
    },
    [LISTING_EVENTS.approved]: decided(LISTING_EVENTS.approved, "approved"),
    [LISTING_EVENTS.changesRequested]: decided(LISTING_EVENTS.changesRequested, "changesRequested"),
    [LISTING_EVENTS.rejected]: decided(LISTING_EVENTS.rejected, "rejected"),
  };
}
