import { type XlsxCell, type XlsxSheet, writeXlsx } from "@/core/export/xlsx";
import { formatMoney, money, toDecimalString } from "@/core/money/money";
import { formatDate, formatDateTime, toDisplayDateTimeInput } from "@/core/time/display-time";
import { type DocumentBlock, type DocumentContent, renderDocument } from "@/modules/documents";
import type { CurrencyAmount, Report } from "./figures";
import { type FigureKey, type ReportLocale, type ReportWords, labelIn, reportLocale, reportWords } from "./words";

/**
 * The exports of a report (lot 22, RAP-06): an Excel workbook and a PDF file
 * that carry the period, the scope, the filters, the generation date, the
 * definitions and who may read them, then the same totals and the same lines
 * as the screen. Both are made from the report the screen shows, never from
 * another query, so the three always agree.
 */

/** The figures of each part of a report, in order, for its audience. */
export function reportFigures(report: Pick<Report, "audience" | "admissions">) {
  const admin = report.audience === "admin";
  const money: FigureKey[] = admin
    ? ["sales", "fees", "receipts", "refunds", "commissionsWithheld", "commissionsReturned", "commissionsNet", "refundShares", "adjustments", "sellerNet", "payoutsExecuted"]
    : ["sales", "commissionsWithheld", "refundShares", "adjustments", "sellerNet", "payoutsExecuted"];
  const now: FigureKey[] = ["eligibleNow", "sellerDebtsNow", "inPayoutNow", "notEligibleNow"];
  const activity: FigureKey[] = [
    ...(report.admissions ? (["applicationsReceived", "applicationsAccepted", "applicationsRejected", "applicationsPendingNow"] as const) : []),
    "listingsSubmitted",
    "listingsApproved",
    "listingsInReviewNow",
    "listingsPublishedNow",
    "unitsReservedNow",
    "unitsSoldNow",
    "deliveriesDelivered",
    "deliveryIncidents",
    "deliveriesOpenNow",
  ];
  return { money, now, activity };
}

type MoneyFigure = Exclude<FigureKey, `applications${string}` | `listings${string}` | `units${string}` | `deliver${string}`>;

/** The amounts of a money figure, by currency. */
export function figureAmounts(report: Report, key: FigureKey): CurrencyAmount[] {
  return report.totals[key as MoneyFigure] ?? [];
}

/** How many operations a money figure covers, when that number means something. */
export function figureCount(report: Report, key: FigureKey): number | null {
  switch (key) {
    case "sales":
    case "fees":
    case "commissionsWithheld":
      return report.counts.sales;
    case "receipts":
      return report.counts.receipts;
    case "refunds":
    case "commissionsReturned":
    case "refundShares":
      return report.counts.refunds;
    case "adjustments":
      return report.counts.adjustments;
    case "payoutsExecuted":
      return report.counts.payouts;
    default:
      return null;
  }
}

/** The number shown for an activity figure. */
export function activityValue(report: Report, key: FigureKey): number {
  const values: Partial<Record<FigureKey, number | undefined>> = {
    applicationsReceived: report.admissions?.received,
    applicationsAccepted: report.admissions?.accepted,
    applicationsRejected: report.admissions?.rejected,
    applicationsPendingNow: report.admissions?.pendingNow,
    listingsSubmitted: report.listings.submitted,
    listingsApproved: report.listings.approved,
    listingsInReviewNow: report.listings.inReviewNow,
    listingsPublishedNow: report.listings.publishedNow,
    unitsReservedNow: report.listings.reservedNow,
    unitsSoldNow: report.listings.soldNow,
    deliveriesDelivered: report.deliveries.delivered,
    deliveryIncidents: report.deliveries.incidents,
    deliveriesOpenNow: report.deliveries.openNow,
  };
  return values[key] ?? 0;
}

/** "Label : value" in French (with a non-breaking space), "Label: value" in English. */
export function pair(label: string, value: string, locale: ReportLocale): string {
  if (locale === "zh") return `${label}：${value}`;
  return locale === "fr" ? `${label}${String.fromCharCode(0xa0)}: ${value}` : `${label}: ${value}`;
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match);
}

/** "Mois : 1 décembre 2026 – 31 décembre 2026". */
export function describePeriod(report: Pick<Report, "period">, locale: ReportLocale): string {
  const words = reportWords(locale);
  const { period } = report;
  const first = formatDate(period.from, locale);
  const last = formatDate(new Date(period.to.getTime() - 1), locale);
  return pair(words.periodKinds[period.kind], period.firstDay === period.lastDay ? first : `${first} – ${last}`, locale);
}

export function describeScope(report: Pick<Report, "audience" | "scope">, locale: ReportLocale): string {
  const words = reportWords(locale);
  if (report.audience === "seller") return fill(words.scopeOwn, { name: report.scope.sellerName ?? "—" });
  return report.scope.sellerName ? fill(words.scopeSeller, { name: report.scope.sellerName }) : words.scopeAll;
}

export function describeFilters(report: Pick<Report, "filters" | "filterLabels">, locale: ReportLocale): string {
  const words = reportWords(locale);
  const parts: string[] = [];
  if (report.filterLabels.categoryLabels) parts.push(pair(words.category, labelIn(report.filterLabels.categoryLabels, locale), locale));
  if (report.filterLabels.methodLabels) parts.push(pair(words.method, labelIn(report.filterLabels.methodLabels, locale), locale));
  if (report.filters.orderStatus) parts.push(pair(words.orderStatus, words.orderStatuses[report.filters.orderStatus], locale));
  return parts.length ? parts.join(" · ") : words.noFilter;
}

/** The reference printed on the exports: the period and the minute of generation. */
export function reportReference(report: Pick<Report, "period" | "generatedAt">): string {
  const stamp = toDisplayDateTimeInput(report.generatedAt).replace(/[-:]/g, "").replace("T", "-");
  return `RAP-${report.period.firstDay.replace(/-/g, "")}-${report.period.lastDay.replace(/-/g, "")}-${stamp}`;
}

export function reportFileName(report: Pick<Report, "audience" | "period">, extension: "xlsx" | "pdf"): string {
  const name = report.audience === "seller" ? "tableau-de-bord" : "rapport";
  const span = report.period.firstDay === report.period.lastDay ? report.period.firstDay : `${report.period.firstDay}_${report.period.lastDay}`;
  return `${name}-${span}.${extension}`;
}

// ── Excel ───────────────────────────────────────────────────

function decimal(amount: bigint, currencyCode: string, digits: number): XlsxCell {
  return { number: toDecimalString(money(amount, currencyCode), { code: currencyCode, minorUnitDigits: digits }), decimals: digits };
}

function bold(text: string): XlsxCell {
  return { text, bold: true };
}

function totalsRows(words: ReportWords, report: Report, rows: { currencyCode: string }[], columns: number, sums: { column: number; amount: (row: never) => bigint | null }[]): XlsxCell[][] {
  const currencies = [...new Set(rows.map((row) => row.currencyCode))].sort();
  return currencies.map((code) => {
    const line: XlsxCell[] = Array.from({ length: columns }, () => null);
    line[0] = bold(`${words.columns.total} ${code}`);
    for (const sum of sums) {
      const total = rows.filter((row) => row.currencyCode === code).reduce((value, row) => value + (sum.amount(row as never) ?? 0n), 0n);
      line[sum.column] = { ...(decimal(total, code, report.currencies[code] ?? 0) as { number: string; decimals: number }), bold: true };
    }
    return line;
  });
}

/** The report as an Excel workbook: a summary with the definitions, then one sheet per list. */
export function exportReportXlsx(report: Report, localeName: string): Buffer {
  const locale = reportLocale(localeName);
  const words = reportWords(locale);
  const admin = report.audience === "admin";
  const figures = reportFigures(report);
  const digits = (code: string) => report.currencies[code] ?? 0;
  const when = (instant: Date) => formatDateTime(instant, locale);

  const summary: XlsxCell[][] = [
    [bold(`${report.brandName} — ${words.titles[report.audience]}`)],
    [words.period, describePeriod(report, locale)],
    [words.scope, describeScope(report, locale)],
    [words.filters, describeFilters(report, locale)],
    [words.generatedAt, when(report.generatedAt)],
    [words.labels.reference, reportReference(report)],
    [words.rights, admin ? words.rightsAdmin : words.rightsSeller],
    [words.timeZone],
    [words.currencyNote],
    [],
    [bold(words.sections.money)],
    [bold(words.columns.figure), bold(words.columns.currency), bold(words.columns.amount), bold(words.columns.count), bold(words.columns.definition)],
  ];
  const moneyRows = (keys: FigureKey[], withCount: boolean) => {
    for (const key of keys) {
      const figure = words.figures[key];
      const amounts = figureAmounts(report, key);
      const count = withCount ? figureCount(report, key) : null;
      const countCell: XlsxCell = count === null ? null : { number: String(count), decimals: 0 };
      if (amounts.length === 0) summary.push([figure.label, "—", null, countCell, figure.definition]);
      for (const amount of amounts) summary.push([figure.label, amount.currencyCode, decimal(amount.amountMinor, amount.currencyCode, amount.minorUnitDigits), countCell, figure.definition]);
    }
  };
  moneyRows(figures.money, true);
  summary.push([], [bold(words.sections.now)], [bold(words.columns.figure), bold(words.columns.currency), bold(words.columns.amount), null, bold(words.columns.definition)]);
  moneyRows(figures.now, false);
  summary.push([], [bold(words.sections.activity)], [bold(words.columns.figure), null, null, bold(words.columns.count), bold(words.columns.definition)]);
  for (const key of figures.activity) summary.push([words.figures[key].label, null, null, { number: String(activityValue(report, key)), decimals: 0 }, words.figures[key].definition]);

  const sheets: XlsxSheet[] = [{ name: words.sheets.summary, rows: summary, columnWidths: [34, 10, 18, 10, 90] }];

  const salesHeader = [words.columns.date, words.columns.order, words.columns.seller, words.columns.category, words.columns.status, words.columns.currency, words.columns.sale, ...(admin ? [words.columns.fees] : []), words.columns.commission, words.columns.rate];
  const salesRows: XlsxCell[][] = report.sales.map((row) => [
    when(row.confirmedAt),
    row.orderReference,
    row.sellerName,
    labelIn(row.categoryLabels, locale),
    words.orderStatuses[row.orderStatus],
    row.currencyCode,
    decimal(row.saleMinor, row.currencyCode, digits(row.currencyCode)),
    ...(admin ? [decimal(row.feesMinor ?? 0n, row.currencyCode, digits(row.currencyCode))] : []),
    decimal(row.commissionMinor, row.currencyCode, digits(row.currencyCode)),
    row.ratePercent ? { number: row.ratePercent, decimals: 4 } : null,
  ]);
  const saleSums = [
    { column: 6, amount: (row: (typeof report.sales)[number]) => row.saleMinor },
    ...(admin ? [{ column: 7, amount: (row: (typeof report.sales)[number]) => row.feesMinor }] : []),
    { column: admin ? 8 : 7, amount: (row: (typeof report.sales)[number]) => row.commissionMinor },
  ];
  sheets.push({
    name: words.sheets.sales,
    rows: [salesHeader.map(bold), ...salesRows, ...totalsRows(words, report, report.sales, salesHeader.length, saleSums as never)],
    columnWidths: [22, 18, 26, 18, 22, 8, 16, ...(admin ? [14] : []), 14, 10],
  });

  if (admin) {
    const header = [words.columns.date, words.columns.payment, words.columns.order, words.columns.seller, words.columns.method, words.columns.currency, words.columns.amount];
    sheets.push({
      name: words.sheets.receipts,
      rows: [
        header.map(bold),
        ...report.receipts.map((row): XlsxCell[] => [when(row.confirmedAt), row.paymentReference, row.orderReference, row.sellerName, labelIn(row.methodLabels, locale), row.currencyCode, decimal(row.amountMinor, row.currencyCode, digits(row.currencyCode))]),
        ...totalsRows(words, report, report.receipts, header.length, [{ column: 6, amount: (row: (typeof report.receipts)[number]) => row.amountMinor }] as never),
      ],
      columnWidths: [22, 18, 18, 26, 18, 8, 16],
    });
  }

  const refundHeader = [words.columns.date, words.columns.refund, words.columns.order, words.columns.seller, words.columns.currency, ...(admin ? [words.columns.refunded, words.columns.commissionReturned] : []), words.columns.sellerShare];
  type RefundLine = (typeof report.refunds)[number];
  sheets.push({
    name: words.sheets.refunds,
    rows: [
      refundHeader.map(bold),
      ...report.refunds.map((row): XlsxCell[] => [
        when(row.executedAt),
        row.refundReference,
        row.orderReference,
        row.sellerName,
        row.currencyCode,
        ...(admin ? [decimal(row.amountMinor ?? 0n, row.currencyCode, digits(row.currencyCode)), decimal(row.commissionReturnedMinor ?? 0n, row.currencyCode, digits(row.currencyCode))] : []),
        decimal(row.sellerShareMinor, row.currencyCode, digits(row.currencyCode)),
      ]),
      ...totalsRows(
        words,
        report,
        report.refunds,
        refundHeader.length,
        (admin
          ? [
              { column: 5, amount: (row: RefundLine) => row.amountMinor },
              { column: 6, amount: (row: RefundLine) => row.commissionReturnedMinor },
              { column: 7, amount: (row: RefundLine) => row.sellerShareMinor },
            ]
          : [{ column: 5, amount: (row: RefundLine) => row.sellerShareMinor }]) as never,
      ),
    ],
    columnWidths: [22, 18, 18, 26, 8, ...(admin ? [16, 16] : []), 16],
  });

  const adjustmentHeader = [words.columns.date, words.columns.seller, words.columns.order, words.columns.description, words.columns.currency, words.columns.amount];
  sheets.push({
    name: words.sheets.adjustments,
    rows: [
      adjustmentHeader.map(bold),
      ...report.adjustments.map((row): XlsxCell[] => [when(row.createdAt), row.sellerName, row.orderReference ?? "—", row.description ?? "", row.currencyCode, decimal(row.amountMinor, row.currencyCode, digits(row.currencyCode))]),
      ...totalsRows(words, report, report.adjustments, adjustmentHeader.length, [{ column: 5, amount: (row: (typeof report.adjustments)[number]) => row.amountMinor }] as never),
    ],
    columnWidths: [22, 26, 18, 50, 8, 16],
  });

  const payoutHeader = [words.columns.date, words.columns.payout, words.columns.seller, words.columns.currency, words.columns.paid];
  sheets.push({
    name: words.sheets.payouts,
    rows: [
      payoutHeader.map(bold),
      ...report.payouts.map((row): XlsxCell[] => [when(row.executedAt), row.reference, row.sellerName, row.currencyCode, decimal(row.amountMinor, row.currencyCode, digits(row.currencyCode))]),
      ...totalsRows(words, report, report.payouts, payoutHeader.length, [{ column: 4, amount: (row: (typeof report.payouts)[number]) => row.amountMinor }] as never),
    ],
    columnWidths: [22, 18, 26, 8, 16],
  });

  const balanceHeader = [words.columns.seller, words.columns.currency, words.columns.notEligible, words.columns.eligible, words.columns.inPayout, words.columns.paidTotal];
  sheets.push({
    name: words.sheets.balances,
    rows: [
      [bold(`${words.sections.now} — ${when(report.generatedAt)}`)],
      balanceHeader.map(bold),
      ...report.balances.map((row): XlsxCell[] => [
        row.sellerName,
        row.currencyCode,
        decimal(row.notEligibleMinor, row.currencyCode, row.minorUnitDigits),
        decimal(row.eligibleMinor, row.currencyCode, row.minorUnitDigits),
        decimal(row.inPayoutMinor, row.currencyCode, row.minorUnitDigits),
        decimal(row.paidMinor, row.currencyCode, row.minorUnitDigits),
      ]),
    ],
    columnWidths: [30, 8, 16, 16, 18, 16],
  });

  const seriesHeader = [words.columns.bucket, words.columns.currency, ...(admin ? [words.columns.receipts] : []), words.columns.sales];
  sheets.push({
    name: words.sections.series,
    rows: [
      seriesHeader.map(bold),
      ...report.series.flatMap((series) =>
        series.points.map((point): XlsxCell[] => [
          point.key,
          series.currencyCode,
          ...(admin ? [decimal(point.receiptsMinor, series.currencyCode, series.minorUnitDigits)] : []),
          decimal(point.salesMinor, series.currencyCode, series.minorUnitDigits),
        ]),
      ),
    ],
    columnWidths: [14, 8, 18, 18],
  });

  return writeXlsx(sheets);
}

// ── PDF ─────────────────────────────────────────────────────

function amountsText(amounts: CurrencyAmount[], locale: ReportLocale): string {
  if (amounts.length === 0) return "—";
  return amounts.map((amount) => formatMoney(money(amount.amountMinor, amount.currencyCode), { code: amount.currencyCode, minorUnitDigits: amount.minorUnitDigits }, locale)).join(" · ");
}

/** The report as a PDF file: the same totals and lines as the screen and the workbook. */
export function exportReportPdf(report: Report, localeName: string): Promise<Buffer> {
  const locale = reportLocale(localeName);
  const words = reportWords(locale);
  const admin = report.audience === "admin";
  const figures = reportFigures(report);
  const when = (instant: Date) => formatDateTime(instant, locale);
  const amount = (value: bigint | null, code: string) =>
    value === null ? "—" : formatMoney(money(value, code), { code, minorUnitDigits: report.currencies[code] ?? 0 }, locale);
  const totals = <T extends { currencyCode: string }>(rows: T[], value: (row: T) => bigint | null): [string, string][] =>
    [...new Set(rows.map((row) => row.currencyCode))].sort().map((code) => [
      `${words.columns.total} ${code}`,
      amount(
        rows.filter((row) => row.currencyCode === code).reduce((sum, row) => sum + (value(row) ?? 0n), 0n),
        code,
      ),
    ]);
  const withCount = (key: FigureKey) => {
    const count = figureCount(report, key);
    return count === null ? words.figures[key].label : `${words.figures[key].label} (${count})`;
  };

  const blocks: DocumentBlock[] = [
    { kind: "rows", title: words.sections.money, rows: figures.money.map((key): [string, string] => [withCount(key), amountsText(figureAmounts(report, key), locale)]) },
    { kind: "rows", title: words.sections.now, rows: figures.now.map((key): [string, string] => [words.figures[key].label, amountsText(figureAmounts(report, key), locale)]) },
    { kind: "rows", title: words.sections.activity, rows: figures.activity.map((key): [string, string] => [words.figures[key].label, String(activityValue(report, key))]) },
  ];
  if (report.sales.length > 0) {
    blocks.push({
      kind: "table",
      title: words.sheets.sales,
      columns: [
        { label: words.columns.date, width: 3 },
        { label: words.columns.order, width: 3 },
        { label: words.columns.seller, width: 3 },
        { label: words.columns.sale, width: 3, align: "right" },
        ...(admin ? [{ label: words.columns.fees, width: 2.5, align: "right" as const }] : []),
        { label: words.columns.commission, width: 3, align: "right" },
      ],
      rows: report.sales.map((row) => [
        when(row.confirmedAt),
        row.orderReference,
        row.sellerName,
        amount(row.saleMinor, row.currencyCode),
        ...(admin ? [amount(row.feesMinor, row.currencyCode)] : []),
        amount(row.commissionMinor, row.currencyCode),
      ]),
      totals: totals(report.sales, (row) => row.saleMinor),
    });
  }
  if (admin && report.receipts.length > 0) {
    blocks.push({
      kind: "table",
      title: words.sheets.receipts,
      columns: [
        { label: words.columns.date, width: 3 },
        { label: words.columns.payment, width: 3 },
        { label: words.columns.order, width: 3 },
        { label: words.columns.method, width: 2.5 },
        { label: words.columns.amount, width: 3, align: "right" },
      ],
      rows: report.receipts.map((row) => [when(row.confirmedAt), row.paymentReference, row.orderReference, labelIn(row.methodLabels, locale), amount(row.amountMinor, row.currencyCode)]),
      totals: totals(report.receipts, (row) => row.amountMinor),
    });
  }
  if (report.refunds.length > 0) {
    blocks.push({
      kind: "table",
      title: words.sheets.refunds,
      columns: [
        { label: words.columns.date, width: 3 },
        { label: words.columns.refund, width: 3 },
        { label: words.columns.order, width: 3 },
        ...(admin
          ? [
              { label: words.columns.refunded, width: 2.5, align: "right" as const },
              { label: words.columns.commissionReturned, width: 2.5, align: "right" as const },
            ]
          : []),
        { label: words.columns.sellerShare, width: 3, align: "right" },
      ],
      rows: report.refunds.map((row) => [
        when(row.executedAt),
        row.refundReference,
        row.orderReference,
        ...(admin ? [amount(row.amountMinor, row.currencyCode), amount(row.commissionReturnedMinor, row.currencyCode)] : []),
        amount(row.sellerShareMinor, row.currencyCode),
      ]),
      totals: admin ? totals(report.refunds, (row) => row.amountMinor) : totals(report.refunds, (row) => row.sellerShareMinor),
    });
  }
  if (report.adjustments.length > 0) {
    blocks.push({
      kind: "table",
      title: words.sheets.adjustments,
      columns: [
        { label: words.columns.date, width: 3 },
        { label: words.columns.seller, width: 3 },
        { label: words.columns.description, width: 5 },
        { label: words.columns.amount, width: 3, align: "right" },
      ],
      rows: report.adjustments.map((row) => [when(row.createdAt), row.sellerName, row.description ?? "", amount(row.amountMinor, row.currencyCode)]),
      totals: totals(report.adjustments, (row) => row.amountMinor),
    });
  }
  if (report.payouts.length > 0) {
    blocks.push({
      kind: "table",
      title: words.sheets.payouts,
      columns: [
        { label: words.columns.date, width: 3 },
        { label: words.columns.payout, width: 3 },
        { label: words.columns.seller, width: 4 },
        { label: words.columns.paid, width: 3, align: "right" },
      ],
      rows: report.payouts.map((row) => [when(row.executedAt), row.reference, row.sellerName, amount(row.amountMinor, row.currencyCode)]),
      totals: totals(report.payouts, (row) => row.amountMinor),
    });
  }
  if (report.balances.length > 0) {
    blocks.push({
      kind: "table",
      title: `${words.sheets.balances} — ${when(report.generatedAt)}`,
      columns: [
        { label: words.columns.seller, width: 4 },
        { label: words.columns.notEligible, width: 3, align: "right" },
        { label: words.columns.eligible, width: 3, align: "right" },
        { label: words.columns.inPayout, width: 3, align: "right" },
        { label: words.columns.paidTotal, width: 3, align: "right" },
      ],
      rows: report.balances.map((row) => [
        row.sellerName,
        amount(row.notEligibleMinor, row.currencyCode),
        amount(row.eligibleMinor, row.currencyCode),
        amount(row.inPayoutMinor, row.currencyCode),
        amount(row.paidMinor, row.currencyCode),
      ]),
    });
  }
  const keys = [...figures.money, ...figures.now, ...figures.activity];
  blocks.push({
    kind: "text",
    title: words.sections.definitions,
    text: [...keys.map((key) => pair(words.figures[key].label, words.figures[key].definition, locale)), words.timeZone, words.currencyNote].join("\n"),
  });

  const content: DocumentContent = {
    brand: report.brandName,
    title: words.titles[report.audience],
    issuedAtIso: report.generatedAt.toISOString(),
    meta: [
      [words.period, describePeriod(report, locale)],
      [words.scope, describeScope(report, locale)],
      [words.filters, describeFilters(report, locale)],
      [words.generatedAt, when(report.generatedAt)],
      [words.rights, admin ? words.rightsAdmin : words.rightsSeller],
    ],
    parties: [],
    blocks,
    notice: words.notice,
    labels: words.labels,
  };
  return renderDocument(content, { reference: reportReference(report) });
}
