import type { OrderStatus } from "@/generated/prisma/client";

/**
 * The wording of the reports (lot 22) in the two languages of the platform:
 * the name and the definition of each figure, with its reference date. The
 * screens and the exports read the same definitions, so a figure means the
 * same thing wherever it is shown.
 */
export type ReportLocale = "fr" | "en";

export type FigureKey =
  | "sales"
  | "fees"
  | "receipts"
  | "refunds"
  | "commissionsWithheld"
  | "commissionsReturned"
  | "commissionsNet"
  | "refundShares"
  | "adjustments"
  | "sellerNet"
  | "payoutsExecuted"
  | "eligibleNow"
  | "sellerDebtsNow"
  | "inPayoutNow"
  | "notEligibleNow"
  | "applicationsReceived"
  | "applicationsAccepted"
  | "applicationsRejected"
  | "applicationsPendingNow"
  | "listingsSubmitted"
  | "listingsApproved"
  | "listingsInReviewNow"
  | "listingsPublishedNow"
  | "unitsReservedNow"
  | "unitsSoldNow"
  | "deliveriesDelivered"
  | "deliveryIncidents"
  | "deliveriesOpenNow";

type Figure = { label: string; definition: string };

const fr = {
  titles: { admin: "Rapport d’activité", seller: "Tableau de bord vendeur" },
  period: "Période",
  periodKinds: { day: "Jour", range: "Intervalle", month: "Mois", year: "Année" },
  timeZone: "Dates en heure de Djibouti.",
  scope: "Portée",
  scopeAll: "Tous les vendeurs",
  scopeSeller: "Vendeur : {name}",
  scopeOwn: "Votre société seulement : {name}",
  filters: "Filtres",
  noFilter: "Aucun",
  category: "Catégorie",
  method: "Moyen de paiement",
  orderStatus: "État de la commande",
  generatedAt: "Généré le",
  rights: "Droits",
  rightsAdmin: "Réservé à l’équipe de la plateforme (administrateurs ayant passé la double authentification).",
  rightsSeller: "Réservé au vendeur concerné : ne contient que les données de sa société, quelle que soit l’adresse demandée.",
  currencyNote: "Les montants de devises différentes ne sont jamais additionnés : aucune conversion n’est validée.",
  notice: "Rapport établi à partir des opérations enregistrées sur la plateforme. Ce n’est pas un document comptable.",
  labels: { page: "Page", of: "sur", version: "version", reference: "Référence du rapport" },
  sheets: { summary: "Synthèse", sales: "Ventes", receipts: "Encaissements", refunds: "Remboursements", adjustments: "Corrections", payouts: "Versements", balances: "Soldes vendeurs", definitions: "Définitions" },
  sections: { money: "Montants de la période", now: "Situation à la date de génération", activity: "Activité de la période", definitions: "Définitions", series: "Par jour ou par mois" },
  columns: {
    figure: "Indicateur",
    currency: "Devise",
    amount: "Montant",
    count: "Nombre",
    definition: "Définition",
    date: "Date",
    order: "Commande",
    seller: "Vendeur",
    category: "Catégorie",
    status: "État de la commande",
    sale: "Vente",
    fees: "Frais",
    commission: "Commission",
    rate: "Taux (%)",
    payment: "Paiement",
    method: "Moyen",
    refund: "Remboursement",
    refunded: "Remboursé",
    commissionReturned: "Commission rendue",
    sellerShare: "Imputé au vendeur",
    description: "Motif",
    payout: "Reversement",
    paid: "Versé",
    notEligible: "En attente",
    eligible: "Éligible net",
    inPayout: "En cours de versement",
    paidTotal: "Déjà versé",
    bucket: "Jour ou mois",
    receipts: "Encaissements",
    sales: "Ventes",
    total: "Total",
  },
  none: "Aucune opération sur la période.",
  orderStatuses: {
    AWAITING_CONFIRMATION: "À confirmer",
    AWAITING_PAYMENT: "En attente de paiement",
    CONFIRMED: "Confirmée",
    PREPARING: "En préparation",
    IN_DELIVERY: "En livraison",
    DELIVERED: "Livrée",
    CANCELLED: "Annulée",
  } satisfies Record<OrderStatus, string>,
  figures: {
    sales: { label: "Ventes (volume)", definition: "Commandes dont le paiement est confirmé : prix du véhicule après remise, frais exclus. Date de référence : confirmation du paiement." },
    fees: { label: "Frais des devis", definition: "Frais du devis de ces mêmes ventes, conservés par la plateforme. Date de référence : confirmation du paiement." },
    receipts: { label: "Encaissements", definition: "Paiements des clients confirmés par l’équipe. Date de référence : confirmation du paiement." },
    refunds: { label: "Remboursements", definition: "Sommes rendues aux clients, remboursements exécutés seulement. Date de référence : exécution." },
    commissionsWithheld: { label: "Commissions retenues", definition: "Commission figée sur chaque vente au taux en vigueur ce jour-là. Date de référence : confirmation du paiement." },
    commissionsReturned: { label: "Commissions rendues", definition: "Part de la commission rendue avec un remboursement, au prorata de la somme remboursée. Date de référence : exécution du remboursement." },
    commissionsNet: { label: "Commissions nettes", definition: "Commissions retenues moins commissions rendues, sur la période." },
    refundShares: { label: "Remboursements imputés aux vendeurs", definition: "Part de la vente reprise au vendeur, nette de la commission rendue (montant négatif). Date de référence : exécution du remboursement." },
    adjustments: { label: "Corrections", definition: "Lignes de correction des comptes vendeurs, positives en faveur du vendeur. Date de référence : enregistrement." },
    sellerNet: { label: "Net acquis par les vendeurs", definition: "Ventes − commissions retenues + remboursements imputés + corrections, sur la période." },
    payoutsExecuted: { label: "Net versé", definition: "Reversements exécutés : montant viré au vendeur. Date de référence : exécution du virement." },
    eligibleNow: { label: "Net éligible", definition: "Sommes payables aux vendeurs, nettes de ce qu’ils doivent, pas encore dans un reversement. État à la date de génération." },
    sellerDebtsNow: { label: "Dettes des vendeurs", definition: "Sommes dues par les vendeurs à la plateforme, déduites des reversements suivants. État à la date de génération." },
    inPayoutNow: { label: "En cours de versement", definition: "Sommes d’un reversement préparé, approuvé ou en cours, pas encore exécuté. État à la date de génération." },
    notEligibleNow: { label: "En attente d’éligibilité", definition: "Sommes qui attendent la livraison, la fin d’une réclamation ou d’un remboursement. État à la date de génération." },
    applicationsReceived: { label: "Candidatures reçues", definition: "Candidatures vendeur déposées. Date de référence : dépôt." },
    applicationsAccepted: { label: "Candidatures acceptées", definition: "Candidatures acceptées. Date de référence : décision." },
    applicationsRejected: { label: "Candidatures refusées", definition: "Candidatures refusées. Date de référence : décision." },
    applicationsPendingNow: { label: "Candidatures à traiter", definition: "Candidatures reçues, en examen ou en attente d’informations. État à la date de génération." },
    listingsSubmitted: { label: "Annonces soumises", definition: "Annonces et modifications soumises à l’examen. Date de référence : soumission." },
    listingsApproved: { label: "Annonces approuvées", definition: "Décisions d’approbation. Date de référence : décision." },
    listingsInReviewNow: { label: "Annonces à examiner", definition: "Annonces et modifications en attente d’examen. État à la date de génération." },
    listingsPublishedNow: { label: "Unités publiées", definition: "Véhicules dont une version est publiée. État à la date de génération." },
    unitsReservedNow: { label: "Unités réservées", definition: "Véhicules bloqués par une commande. État à la date de génération." },
    unitsSoldNow: { label: "Unités vendues", definition: "Véhicules vendus. État à la date de génération." },
    deliveriesDelivered: { label: "Livraisons remises", definition: "Véhicules remis au client. Date de référence : remise." },
    deliveryIncidents: { label: "Incidents de livraison", definition: "Incidents enregistrés. Date de référence : date de l’incident." },
    deliveriesOpenNow: { label: "Livraisons en cours", definition: "Livraisons pas encore remises, commandes non annulées. État à la date de génération." },
  } satisfies Record<FigureKey, Figure>,
};

export type ReportWords = typeof fr;

const en: ReportWords = {
  titles: { admin: "Activity report", seller: "Seller dashboard" },
  period: "Period",
  periodKinds: { day: "Day", range: "Interval", month: "Month", year: "Year" },
  timeZone: "Dates in Djibouti time.",
  scope: "Scope",
  scopeAll: "All sellers",
  scopeSeller: "Seller: {name}",
  scopeOwn: "Your company only: {name}",
  filters: "Filters",
  noFilter: "None",
  category: "Category",
  method: "Payment method",
  orderStatus: "Order status",
  generatedAt: "Generated on",
  rights: "Rights",
  rightsAdmin: "For the platform team only (administrators who passed two-factor authentication).",
  rightsSeller: "For the seller concerned only: it holds the data of their company only, whatever address is requested.",
  currencyNote: "Amounts in different currencies are never added: no conversion is validated.",
  notice: "Report drawn from the operations recorded on the platform. It is not an accounting document.",
  labels: { page: "Page", of: "of", version: "version", reference: "Report reference" },
  sheets: { summary: "Summary", sales: "Sales", receipts: "Receipts", refunds: "Refunds", adjustments: "Corrections", payouts: "Payouts", balances: "Seller balances", definitions: "Definitions" },
  sections: { money: "Amounts of the period", now: "Position at generation time", activity: "Activity of the period", definitions: "Definitions", series: "By day or month" },
  columns: {
    figure: "Figure",
    currency: "Currency",
    amount: "Amount",
    count: "Count",
    definition: "Definition",
    date: "Date",
    order: "Order",
    seller: "Seller",
    category: "Category",
    status: "Order status",
    sale: "Sale",
    fees: "Fees",
    commission: "Commission",
    rate: "Rate (%)",
    payment: "Payment",
    method: "Method",
    refund: "Refund",
    refunded: "Refunded",
    commissionReturned: "Commission returned",
    sellerShare: "Charged to the seller",
    description: "Reason",
    payout: "Payout",
    paid: "Paid",
    notEligible: "Waiting",
    eligible: "Net eligible",
    inPayout: "In a payout",
    paidTotal: "Already paid",
    bucket: "Day or month",
    receipts: "Receipts",
    sales: "Sales",
    total: "Total",
  },
  none: "No operation in the period.",
  orderStatuses: {
    AWAITING_CONFIRMATION: "To confirm",
    AWAITING_PAYMENT: "Awaiting payment",
    CONFIRMED: "Confirmed",
    PREPARING: "Being prepared",
    IN_DELIVERY: "Out for delivery",
    DELIVERED: "Delivered",
    CANCELLED: "Cancelled",
  },
  figures: {
    sales: { label: "Sales (volume)", definition: "Orders whose payment is confirmed: vehicle price after discount, fees excluded. Reference date: payment confirmation." },
    fees: { label: "Quote fees", definition: "Fees of the quotes of those same sales, kept by the platform. Reference date: payment confirmation." },
    receipts: { label: "Receipts", definition: "Customer payments confirmed by the team. Reference date: payment confirmation." },
    refunds: { label: "Refunds", definition: "Money returned to customers, executed refunds only. Reference date: execution." },
    commissionsWithheld: { label: "Commissions withheld", definition: "Commission frozen on each sale at the rate in force that day. Reference date: payment confirmation." },
    commissionsReturned: { label: "Commissions returned", definition: "Part of the commission returned with a refund, in proportion to the amount refunded. Reference date: refund execution." },
    commissionsNet: { label: "Net commissions", definition: "Commissions withheld minus commissions returned, in the period." },
    refundShares: { label: "Refunds charged to sellers", definition: "Share of the sale taken back from the seller, net of the commission returned (negative). Reference date: refund execution." },
    adjustments: { label: "Corrections", definition: "Correction lines of the seller accounts, positive in the seller’s favour. Reference date: recording." },
    sellerNet: { label: "Net earned by sellers", definition: "Sales − commissions withheld + refunds charged + corrections, in the period." },
    payoutsExecuted: { label: "Net paid", definition: "Executed payouts: amount transferred to the seller. Reference date: transfer execution." },
    eligibleNow: { label: "Net eligible", definition: "Sums payable to sellers, net of what they owe, not yet in a payout. Position at generation time." },
    sellerDebtsNow: { label: "Seller debts", definition: "Sums sellers owe the platform, deducted from their next payouts. Position at generation time." },
    inPayoutNow: { label: "In a payout", definition: "Sums of a payout prepared, approved or in progress, not yet executed. Position at generation time." },
    notEligibleNow: { label: "Not yet eligible", definition: "Sums waiting for the delivery, the end of a claim or of a refund. Position at generation time." },
    applicationsReceived: { label: "Applications received", definition: "Seller applications submitted. Reference date: submission." },
    applicationsAccepted: { label: "Applications accepted", definition: "Applications accepted. Reference date: decision." },
    applicationsRejected: { label: "Applications rejected", definition: "Applications rejected. Reference date: decision." },
    applicationsPendingNow: { label: "Applications to process", definition: "Applications received, under review or awaiting information. Position at generation time." },
    listingsSubmitted: { label: "Listings submitted", definition: "Listings and changes submitted for review. Reference date: submission." },
    listingsApproved: { label: "Listings approved", definition: "Approval decisions. Reference date: decision." },
    listingsInReviewNow: { label: "Listings to review", definition: "Listings and changes awaiting review. Position at generation time." },
    listingsPublishedNow: { label: "Units published", definition: "Vehicles with a published version. Position at generation time." },
    unitsReservedNow: { label: "Units reserved", definition: "Vehicles held by an order. Position at generation time." },
    unitsSoldNow: { label: "Units sold", definition: "Vehicles sold. Position at generation time." },
    deliveriesDelivered: { label: "Deliveries handed over", definition: "Vehicles handed over to the customer. Reference date: hand-over." },
    deliveryIncidents: { label: "Delivery incidents", definition: "Incidents recorded. Reference date: date of the incident." },
    deliveriesOpenNow: { label: "Deliveries in progress", definition: "Deliveries not yet handed over, orders not cancelled. Position at generation time." },
  },
};

export function reportWords(locale: string | null | undefined): ReportWords {
  return locale === "en" ? en : fr;
}

export function reportLocale(locale: string | null | undefined): ReportLocale {
  return locale === "en" ? "en" : "fr";
}

/** A label of the reference tables (`{ "fr": "…", "en": "…" }`) in the language of the report. */
export function labelIn(labels: unknown, locale: ReportLocale, fallback = "—"): string {
  if (labels && typeof labels === "object" && !Array.isArray(labels)) {
    const values = labels as Record<string, unknown>;
    const text = values[locale] ?? values.fr ?? Object.values(values)[0];
    if (typeof text === "string" && text.trim()) return text;
  }
  return fallback;
}
