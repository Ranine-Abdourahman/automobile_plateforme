import { type Dictionary, fill } from "@/app/_i18n/locale";
import type { Space } from "./account-shell";

type Params = Record<string, string>;
type LinkOf = (params: Params) => string | null;

const part = (value: string | undefined) => (value ? encodeURIComponent(value) : null);
const under = (base: string, value: string | undefined) => {
  const segment = part(value);
  return segment ? `${base}/${segment}` : null;
};

/**
 * Where each notification leads, by space and type. Built here from the
 * stored identifiers, never taken from the notification itself: a link can
 * only point inside the reader's own space.
 */
const LINKS: Record<Space, Record<string, LinkOf>> = {
  admin: {
    "admissions.application.received": (p) => under("/admin/candidatures", p.applicationId),
    "admissions.invitation.expired": (p) => under("/admin/candidatures", p.applicationId),
    "admissions.dossier.submitted": (p) => under("/admin/vendeurs", p.sellerCompanyId),
    "admissions.payout_details.change_requested": (p) => under("/admin/vendeurs", p.sellerCompanyId),
    "catalog.listing.submitted": (p) => under("/admin/annonces", p.revisionId),
    "customers.request.received": (p) => under("/admin/demandes", p.reference),
    "customers.quote.change_requested": (p) => under("/admin/demandes", p.reference),
    "customers.request.customer_message": (p) => under("/admin/demandes", p.reference),
    "sales.order.created": (p) => under("/admin/commandes", p.reference),
    "sales.order.expired": (p) => under("/admin/commandes", p.reference),
    "sales.payment.declared": (p) => under("/admin/commandes", p.orderReference),
    "aftersales.claim.opened": (p) => under("/admin/reclamations", p.claimReference),
    "aftersales.claim.answered": (p) => under("/admin/reclamations", p.claimReference),
    "aftersales.refund.after_payout": (p) => under("/admin/remboursements", p.refundReference),
  },
  customer: {
    "customers.request.received": (p) => under("/compte/demandes", p.reference),
    "customers.request.answered": (p) => under("/compte/demandes", p.reference),
    "customers.quote.sent": (p) => under("/compte/demandes", p.reference),
    "sales.order.created": (p) => under("/compte/commandes", p.reference),
    "sales.order.cancelled": (p) => under("/compte/commandes", p.reference),
    "sales.order.expired": (p) => under("/compte/commandes", p.reference),
    "sales.payment.confirmed": (p) => under("/compte/commandes", p.orderReference),
    "sales.payment.rejected": (p) => under("/compte/commandes", p.orderReference),
    "sales.delivery.opened": (p) => under("/compte/commandes", p.reference),
    "sales.delivery.updated": (p) => under("/compte/commandes", p.reference),
    "sales.delivery.delivered": (p) => under("/compte/commandes", p.reference),
    "aftersales.claim.opened": (p) => under("/compte/reclamations", p.claimReference),
    "aftersales.claim.team_message": (p) => under("/compte/reclamations", p.claimReference),
    "aftersales.claim.resolved": (p) => under("/compte/reclamations", p.claimReference),
    "aftersales.claim.closed": (p) => under("/compte/reclamations", p.claimReference),
    "aftersales.refund.executed": (p) => under("/compte/commandes", p.orderReference),
  },
  seller: {
    "admissions.dossier.submitted": () => "/vendeur/dossier",
    "admissions.dossier.activated": () => "/vendeur",
    "admissions.dossier.changes_requested": () => "/vendeur/dossier",
    "admissions.dossier.rejected": () => "/vendeur/dossier",
    "admissions.seller.suspended": () => "/vendeur",
    "admissions.seller.reactivated": () => "/vendeur",
    "admissions.payout_details.validated": () => "/vendeur/reversements#coordonnees",
    "admissions.payout_details.rejected": () => "/vendeur/reversements#coordonnees",
    "catalog.listing.approved": (p) => under("/vendeur/annonces", p.reference),
    "catalog.listing.changes_requested": (p) => under("/vendeur/annonces", p.reference),
    "catalog.listing.rejected": (p) => under("/vendeur/annonces", p.reference),
    "sales.sale.paid": (p) => under("/vendeur/ventes", p.orderReference),
    "sales.delivery.opened": (p) => under("/vendeur/ventes", p.reference),
    "sales.delivery.delivered": (p) => under("/vendeur/ventes", p.reference),
    "aftersales.claim.team_message": (p) => under("/vendeur/reclamations", p.claimReference),
    "aftersales.claim.resolved": (p) => under("/vendeur/reclamations", p.claimReference),
    "finance.payout.executed": (p) => under("/vendeur/reversements", p.reference),
    "finance.payout.failed": (p) => under("/vendeur/reversements", p.reference),
  },
};

/** The sentence of a notification in the reader's language, and the page it leads to (none for an unknown type). */
export function describeNotification(space: Space, notification: { type: string; params: Params }, t: Dictionary): { text: string; href: string | null } {
  const texts = t.notifications.texts[space] as Record<string, string>;
  const template = texts[notification.type];
  const link = LINKS[space][notification.type];
  return {
    text: template ? fill(template, notification.params) : t.notifications.fallback,
    href: template && link ? link(notification.params) : null,
  };
}

/** The notification centre of each space. */
export const NOTIFICATIONS_PATH: Record<Space, string> = {
  customer: "/compte/notifications",
  seller: "/vendeur/notifications",
  admin: "/admin/notifications",
};
