import { type Language, languageOf, storedLabel } from "@/core/i18n/language";
import type { OrderStatus } from "@/generated/prisma/client";

/**
 * The wording of the reports (lot 22) in the languages of the platform:
 * the name and the definition of each figure, with its reference date. The
 * screens and the exports read the same definitions, so a figure means the
 * same thing wherever it is shown.
 */
export type ReportLocale = Language;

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

const zh: ReportWords = {
  titles: { admin: "业务报表", seller: "卖家数据概览" },
  period: "时间段",
  periodKinds: { day: "日", range: "日期区间", month: "月", year: "年" },
  timeZone: "日期按吉布提时间。",
  scope: "范围",
  scopeAll: "全部卖家",
  scopeSeller: "卖家：{name}",
  scopeOwn: "仅限您的公司：{name}",
  filters: "筛选",
  noFilter: "无",
  category: "类别",
  method: "付款方式",
  orderStatus: "订单状态",
  generatedAt: "生成时间",
  rights: "访问权限",
  rightsAdmin: "仅限平台团队（已通过双重验证的管理员）。",
  rightsSeller: "仅限相关卖家：无论请求哪个地址，只包含其公司的数据。",
  currencyNote: "不同货币的金额从不相加：未批准任何汇率换算。",
  notice: "本报表根据平台记录的业务生成，不是会计凭证。",
  labels: { page: "页码", of: "/", version: "版本", reference: "报表编号" },
  sheets: { summary: "汇总", sales: "销售", receipts: "收款", refunds: "退款", adjustments: "调整", payouts: "结算", balances: "卖家余额", definitions: "定义" },
  sections: { money: "该时间段的金额", now: "生成时的状况", activity: "该时间段的业务", definitions: "定义", series: "按日或按月" },
  columns: {
    figure: "指标",
    currency: "货币",
    amount: "金额",
    count: "数量",
    definition: "定义",
    date: "日期",
    order: "订单",
    seller: "卖家",
    category: "类别",
    status: "订单状态",
    sale: "销售",
    fees: "费用",
    commission: "佣金",
    rate: "比例（%）",
    payment: "付款",
    method: "方式",
    refund: "退款",
    refunded: "已退款",
    commissionReturned: "退回的佣金",
    sellerShare: "由卖家承担",
    description: "原因",
    payout: "结算单",
    paid: "已付",
    notEligible: "等待中",
    eligible: "可结算净额",
    inPayout: "结算中",
    paidTotal: "累计已付",
    bucket: "日或月",
    receipts: "收款",
    sales: "销售",
    total: "合计",
  },
  none: "该时间段内没有业务。",
  orderStatuses: {
    AWAITING_CONFIRMATION: "待确认",
    AWAITING_PAYMENT: "待付款",
    CONFIRMED: "已确认",
    PREPARING: "准备中",
    IN_DELIVERY: "交付中",
    DELIVERED: "已交付",
    CANCELLED: "已取消",
  },
  figures: {
    sales: { label: "销售额", definition: "已确认付款的订单：车辆折后价，不含费用。依据日期：付款确认日。" },
    fees: { label: "报价单费用", definition: "上述销售的报价单费用，由平台保留。依据日期：付款确认日。" },
    receipts: { label: "收款", definition: "经团队确认的客户付款。依据日期：付款确认日。" },
    refunds: { label: "退款", definition: "退还给客户的款项，仅含已汇出的退款。依据日期：汇出日。" },
    commissionsWithheld: { label: "已扣佣金", definition: "每笔销售按当日有效比例固定的佣金。依据日期：付款确认日。" },
    commissionsReturned: { label: "退回的佣金", definition: "随退款按退款金额比例退回的佣金。依据日期：退款汇出日。" },
    commissionsNet: { label: "净佣金", definition: "该时间段内已扣佣金减去退回的佣金。" },
    refundShares: { label: "由卖家承担的退款", definition: "从卖家收回的销售款部分，已减去退回的佣金（负数）。依据日期：退款汇出日。" },
    adjustments: { label: "调整", definition: "卖家账户的调整账目，正数表示付给卖家。依据日期：记录日。" },
    sellerNet: { label: "卖家净收入", definition: "该时间段内：销售额 − 已扣佣金 + 承担的退款 + 调整。" },
    payoutsExecuted: { label: "已付净额", definition: "已完成的结算：转给卖家的金额。依据日期：转账日。" },
    eligibleNow: { label: "可结算净额", definition: "应付给卖家的款项，已减去其欠款，尚未列入结算单。截至生成时间。" },
    sellerDebtsNow: { label: "卖家欠款", definition: "卖家欠平台的款项，从后续结算中扣除。截至生成时间。" },
    inPayoutNow: { label: "结算中", definition: "已编制、已批准或进行中但尚未完成的结算款项。截至生成时间。" },
    notEligibleNow: { label: "尚不可结算", definition: "等待交付、投诉结束或退款完成的款项。截至生成时间。" },
    applicationsReceived: { label: "收到的申请", definition: "提交的卖家入驻申请。依据日期：提交日。" },
    applicationsAccepted: { label: "接受的申请", definition: "已接受的申请。依据日期：决定日。" },
    applicationsRejected: { label: "拒绝的申请", definition: "已拒绝的申请。依据日期：决定日。" },
    applicationsPendingNow: { label: "待处理的申请", definition: "已收到、审核中或等待补充信息的申请。截至生成时间。" },
    listingsSubmitted: { label: "提交的车源", definition: "提交检查的车源和修改。依据日期：提交日。" },
    listingsApproved: { label: "通过的车源", definition: "通过的决定。依据日期：决定日。" },
    listingsInReviewNow: { label: "待检查的车源", definition: "等待检查的车源和修改。截至生成时间。" },
    listingsPublishedNow: { label: "已发布的车辆", definition: "有已发布版本的车辆。截至生成时间。" },
    unitsReservedNow: { label: "已预留的车辆", definition: "被订单预留的车辆。截至生成时间。" },
    unitsSoldNow: { label: "已售出的车辆", definition: "已售出的车辆。截至生成时间。" },
    deliveriesDelivered: { label: "已完成的交付", definition: "已交给客户的车辆。依据日期：交车日。" },
    deliveryIncidents: { label: "交付异常", definition: "已记录的异常。依据日期：异常发生日。" },
    deliveriesOpenNow: { label: "进行中的交付", definition: "尚未交车且订单未取消的交付。截至生成时间。" },
  },
};

const WORDS: Record<ReportLocale, ReportWords> = { fr, en, zh };

export function reportWords(locale: string | null | undefined): ReportWords {
  return WORDS[languageOf(locale)];
}

export const reportLocale: (locale: string | null | undefined) => ReportLocale = languageOf;

/** A label of the reference tables (`{ "fr": "…", "en": "…", "zh": "…" }`) in the language of the report. */
export function labelIn(labels: unknown, locale: ReportLocale, fallback = "—"): string {
  return storedLabel(labels, locale) ?? fallback;
}
