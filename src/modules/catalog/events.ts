import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandlers } from "@/core/events/outbox";
import type { MailMessage, MailTransport } from "@/core/mail/mail-transport";

/** Business events of the catalogue (lot 11). Delivery is at least once: handlers can run again. */
export const LISTING_EVENTS = {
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
  const send = (kind: Kind) => async (event: OutboxEventEnvelope) => {
    const revisionId = (event.payload as { revisionId?: unknown } | null)?.revisionId;
    if (typeof revisionId !== "string") throw new Error(`Event ${event.id} carries no revision.`);
    const revision = await getDb().listingRevision.findUniqueOrThrow({
      where: { id: revisionId },
      select: {
        brand: true,
        modelName: true,
        moderationDecision: { select: { reason: true } },
        vehicle: { select: { reference: true, sellerCompany: { select: { contactEmail: true, members: { select: { locale: true }, take: 1 }, application: { select: { locale: true } } } } } },
      },
    });
    const company = revision.vehicle.sellerCompany;
    const title = [revision.brand, revision.modelName].filter(Boolean).join(" ") || revision.vehicle.reference;
    await dependencies.mail.send({
      to: company.contactEmail,
      ...listingDecisionMessage(kind, { title, reference: revision.vehicle.reference, locale: company.members[0]?.locale ?? company.application.locale }, revision.moderationDecision?.reason ?? ""),
    });
  };
  return {
    [LISTING_EVENTS.approved]: send("approved"),
    [LISTING_EVENTS.changesRequested]: send("changesRequested"),
    [LISTING_EVENTS.rejected]: send("rejected"),
  };
}
