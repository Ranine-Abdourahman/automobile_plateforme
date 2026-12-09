import Link from "next/link";
import type { ReactNode } from "react";
import { pickLabel } from "@/app/_i18n/locale";
import type { Dictionary, Locale } from "@/app/_i18n/locale";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { Panel } from "@/app/_ui/account-shell";
import { BarChart } from "@/app/_ui/bar-chart";
import { formatPrice, formatSignedAmount } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { ValidationError } from "@/core/errors/app-error";
import { DISPLAY_TIME_ZONE, formatDateTime } from "@/core/time/display-time";
import type { Principal } from "@/modules/identity";
import {
  type CurrencyAmount,
  type FigureKey,
  ORDER_STATUSES,
  type Report,
  activityValue,
  describeFilters,
  describePeriod,
  describeScope,
  figureAmounts,
  figureCount,
  getReport,
  getReportFilterOptions,
  parsePeriod,
  parseReportFilters,
  reportFigures,
  reportWords,
} from "@/modules/reports";
import { PERIOD_KINDS, type PeriodParam, readReportParams } from "./report-params";

/** Lines shown per list on the page; the exports hold every line. */
const SHOWN = 100;

type Props = {
  principal: Principal;
  basePath: "/admin/rapports" | "/vendeur/rapports";
  params: Record<string, string | string[] | undefined>;
  locale: Locale;
  t: Dictionary;
};

function amounts(values: CurrencyAmount[], locale: Locale): string {
  return values.length ? values.map((value) => formatPrice(value, locale)).join(" · ") : "—";
}

function Table({ head, rows, caption }: { head: { label: string; right?: boolean }[]; rows: ReactNode[][]; caption: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line">
            {head.map((cell) => (
              <th key={cell.label} scope="col" className={`py-2 pr-4 font-semibold ${cell.right ? "text-right" : ""}`}>
                {cell.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, index) => (
            <tr key={index} className="border-b border-line align-top">
              {cells.map((cell, position) => (
                <td key={position} className={`py-2 pr-4 ${head[position]?.right ? "text-right tabular-nums" : ""}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The dashboard of the team or of a seller (lot 22): period and filters,
 * the figures with their definitions, the chart and its table, the lines
 * behind each total, and the exports of exactly this view.
 */
export async function ReportView({ principal, basePath, params, locale, t }: Props) {
  const words = t.reports;
  const figureWords = reportWords(locale);
  const read = readReportParams(params);
  const options = await getReportFilterOptions(principal);
  const admin = principal.kind === "admin";

  let report: Report | null = null;
  let errors: string[] = [];
  try {
    const period = parsePeriod(read.period);
    const filters = await parseReportFilters(principal, read.filters);
    report = await getReport(principal, period, filters);
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    errors = [translateServerMessage(error.message, locale)];
  }

  const exportHref = (format: "xlsx" | "pdf") => {
    const query = new URLSearchParams(read.query);
    query.set("format", format);
    return `${basePath}/export?${query.toString()}`;
  };

  const filtersForm = (
    <Panel id="filtres" title={words.filtersTitle}>
      <form method="get" action={basePath} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="periode" className="field-label">
              {words.periodKind}
            </label>
            <select id="periode" name="periode" defaultValue={read.kindParam} className="field-input">
              {(Object.keys(PERIOD_KINDS) as PeriodParam[]).map((kind) => (
                <option key={kind} value={kind}>
                  {words.kinds[kind]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="mois" className="field-label">
              {words.month}
            </label>
            <input id="mois" name="mois" type="month" defaultValue={read.value("mois")} className="field-input" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="annee" className="field-label">
              {words.year}
            </label>
            <input id="annee" name="annee" type="number" inputMode="numeric" min={2000} max={2100} defaultValue={read.value("annee")} className="field-input" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="jour" className="field-label">
              {words.day}
            </label>
            <input id="jour" name="jour" type="date" defaultValue={read.value("jour")} className="field-input" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="du" className="field-label">
              {words.from}
            </label>
            <input id="du" name="du" type="date" defaultValue={read.value("du")} className="field-input" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="au" className="field-label">
              {words.to}
            </label>
            <input id="au" name="au" type="date" defaultValue={read.value("au")} className="field-input" />
          </div>
          {admin && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="vendeur" className="field-label">
                {words.seller}
              </label>
              <select id="vendeur" name="vendeur" defaultValue={read.value("vendeur")} className="field-input">
                <option value="">{words.all}</option>
                {options.sellers.map((seller) => (
                  <option key={seller.id} value={seller.id}>
                    {seller.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="categorie" className="field-label">
              {words.category}
            </label>
            <select id="categorie" name="categorie" defaultValue={read.value("categorie")} className="field-input">
              <option value="">{words.allCategories}</option>
              {options.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {pickLabel(category.labels, locale, "—")}
                </option>
              ))}
            </select>
          </div>
          {admin && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="moyen" className="field-label">
                {words.method}
              </label>
              <select id="moyen" name="moyen" defaultValue={read.value("moyen")} className="field-input">
                <option value="">{words.all}</option>
                {options.methods.map((method) => (
                  <option key={method.code} value={method.code}>
                    {pickLabel(method.labels, locale, method.code)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="etat" className="field-label">
              {words.status}
            </label>
            <select id="etat" name="etat" defaultValue={read.value("etat")} className="field-input">
              <option value="">{words.all}</option>
              {ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {figureWords.orderStatuses[status]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="text-xs text-ink-soft">{words.periodHint}</p>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="btn btn-primary">
            <Icon name="search" className="size-4" />
            {words.apply}
          </button>
          <Link href={basePath} className="btn btn-secondary">
            {words.reset}
          </Link>
        </div>
      </form>
    </Panel>
  );

  if (!report) {
    return (
      <>
        <div role="alert" className="rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-4 text-sm">
          <p className="font-bold">{words.invalid}</p>
          <ul className="list-disc pl-5">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
        {filtersForm}
      </>
    );
  }

  const figures = reportFigures(report);
  const when = (instant: Date) => formatDateTime(instant, locale);
  const money = (value: bigint | null, code: string) => (value === null ? "—" : formatPrice({ amountMinor: value, currencyCode: code, minorUnitDigits: report.currencies[code] ?? 0 }, locale));
  const signed = (value: bigint, code: string) => formatSignedAmount(value, code, report.currencies[code] ?? 0, locale);
  const bucketLabel = (key: string, from: Date) =>
    new Intl.DateTimeFormat(locale, report.period.granularity === "day" ? { timeZone: DISPLAY_TIME_ZONE, day: "numeric", month: "short" } : { timeZone: DISPLAY_TIME_ZONE, month: "short", year: "numeric" }).format(from) || key;
  const cols = figureWords.columns;
  const listNote = (total: number) => (total > SHOWN ? <p className="text-xs text-ink-soft">{words.firstRows.replace("{shown}", String(SHOWN)).replace("{total}", String(total))}</p> : null);
  const figureRows = (keys: FigureKey[], withCount: boolean) =>
    keys.map((key) => {
      const count = withCount ? figureCount(report, key) : null;
      return [
        <span key="label" className="font-semibold">
          {figureWords.figures[key].label}
          <span className="mt-0.5 block text-xs font-normal text-ink-soft">{figureWords.figures[key].definition}</span>
        </span>,
        amounts(figureAmounts(report, key), locale),
        count === null ? "" : String(count),
      ];
    });

  return (
    <>
      <section aria-label={figureWords.period} className="card flex flex-col gap-2 p-5 text-sm">
        <p>
          <span className="font-semibold">{figureWords.period} : </span>
          {describePeriod(report, locale)}
        </p>
        <p>
          <span className="font-semibold">{figureWords.scope} : </span>
          {describeScope(report, locale)}
        </p>
        <p>
          <span className="font-semibold">{figureWords.filters} : </span>
          {describeFilters(report, locale)}
        </p>
        <p>
          <span className="font-semibold">{figureWords.generatedAt} : </span>
          {when(report.generatedAt)}
        </p>
        <p className="text-xs text-ink-soft">
          {figureWords.timeZone} {figureWords.currencyNote}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="font-semibold">{words.exportTitle}</span>
          <a href={exportHref("xlsx")} className="btn btn-secondary" download>
            <Icon name="file" className="size-4" />
            {words.exportExcel}
          </a>
          <a href={exportHref("pdf")} className="btn btn-secondary" download>
            <Icon name="file" className="size-4" />
            {words.exportPdf}
          </a>
        </div>
        <p className="text-xs text-ink-soft">{words.exportNote}</p>
      </section>

      {filtersForm}

      <Panel id="montants" title={figureWords.sections.money}>
        <Table caption={figureWords.sections.money} head={[{ label: cols.figure }, { label: cols.amount, right: true }, { label: cols.count, right: true }]} rows={figureRows(figures.money, true)} />
      </Panel>

      <Panel id="situation" title={`${figureWords.sections.now} — ${when(report.generatedAt)}`}>
        <Table caption={figureWords.sections.now} head={[{ label: cols.figure }, { label: cols.amount, right: true }, { label: "" }]} rows={figureRows(figures.now, false)} />
      </Panel>

      <Panel id="activite" title={figureWords.sections.activity}>
        <Table
          caption={figureWords.sections.activity}
          head={[{ label: cols.figure }, { label: cols.count, right: true }]}
          rows={figures.activity.map((key) => [
            <span key="label" className="font-semibold">
              {figureWords.figures[key].label}
              <span className="mt-0.5 block text-xs font-normal text-ink-soft">{figureWords.figures[key].definition}</span>
            </span>,
            String(activityValue(report, key)),
          ])}
        />
      </Panel>

      <Panel id="graphique" title={words.chartTitle}>
        {report.series.length === 0 ? (
          <p className="text-sm text-ink-soft">{words.noChart}</p>
        ) : (
          report.series.map((series) => (
            <BarChart
              key={series.currencyCode}
              caption={words.chartCaption.replace("{currency}", series.currencyCode).replace("{granularity}", report.period.granularity === "day" ? words.byDay : words.byMonth)}
              series={admin ? [{ label: cols.receipts, tone: "blue" }, { label: cols.sales, tone: "orange" }] : [{ label: cols.sales, tone: "orange" }]}
              points={series.points.map((point, index) => {
                const values = admin ? [point.receiptsMinor, point.salesMinor] : [point.salesMinor];
                return {
                  label: bucketLabel(point.key, report.period.buckets[index]?.from ?? report.period.from),
                  values: values.map((value) => Number(value)),
                  texts: values.map((value) => money(value, series.currencyCode)),
                };
              })}
              tableLabel={words.chartTable}
              columnLabel={cols.bucket}
            />
          ))
        )}
      </Panel>

      <Panel id="ventes" title={`${figureWords.sheets.sales} (${report.sales.length})`}>
        {report.sales.length === 0 ? (
          <p className="text-sm text-ink-soft">{words.noLines}</p>
        ) : (
          <>
            <Table
              caption={figureWords.sheets.sales}
              head={[
                { label: cols.date },
                { label: cols.order },
                ...(admin ? [{ label: cols.seller }] : []),
                { label: cols.status },
                { label: cols.sale, right: true },
                ...(admin ? [{ label: cols.fees, right: true }] : []),
                { label: cols.commission, right: true },
              ]}
              rows={report.sales.slice(0, SHOWN).map((row) => [
                when(row.confirmedAt),
                row.orderReference,
                ...(admin ? [row.sellerName] : []),
                figureWords.orderStatuses[row.orderStatus],
                money(row.saleMinor, row.currencyCode),
                ...(admin ? [money(row.feesMinor, row.currencyCode)] : []),
                money(row.commissionMinor, row.currencyCode),
              ])}
            />
            {listNote(report.sales.length)}
          </>
        )}
      </Panel>

      {admin && (
        <Panel id="encaissements" title={`${figureWords.sheets.receipts} (${report.receipts.length})`}>
          {report.receipts.length === 0 ? (
            <p className="text-sm text-ink-soft">{words.noLines}</p>
          ) : (
            <>
              <Table
                caption={figureWords.sheets.receipts}
                head={[{ label: cols.date }, { label: cols.payment }, { label: cols.order }, { label: cols.seller }, { label: cols.method }, { label: cols.amount, right: true }]}
                rows={report.receipts.slice(0, SHOWN).map((row) => [
                  when(row.confirmedAt),
                  row.paymentReference,
                  row.orderReference,
                  row.sellerName,
                  pickLabel(row.methodLabels, locale, "—"),
                  money(row.amountMinor, row.currencyCode),
                ])}
              />
              {listNote(report.receipts.length)}
            </>
          )}
        </Panel>
      )}

      <Panel id="remboursements" title={`${figureWords.sheets.refunds} (${report.refunds.length})`}>
        {report.refunds.length === 0 ? (
          <p className="text-sm text-ink-soft">{words.noLines}</p>
        ) : (
          <>
            <Table
              caption={figureWords.sheets.refunds}
              head={[
                { label: cols.date },
                { label: cols.refund },
                { label: cols.order },
                ...(admin ? [{ label: cols.refunded, right: true }, { label: cols.commissionReturned, right: true }] : []),
                { label: cols.sellerShare, right: true },
              ]}
              rows={report.refunds.slice(0, SHOWN).map((row) => [
                when(row.executedAt),
                row.refundReference,
                row.orderReference,
                ...(admin ? [money(row.amountMinor, row.currencyCode), money(row.commissionReturnedMinor, row.currencyCode)] : []),
                signed(row.sellerShareMinor, row.currencyCode),
              ])}
            />
            {listNote(report.refunds.length)}
          </>
        )}
      </Panel>

      <Panel id="corrections" title={`${figureWords.sheets.adjustments} (${report.adjustments.length})`}>
        {report.adjustments.length === 0 ? (
          <p className="text-sm text-ink-soft">{words.noLines}</p>
        ) : (
          <>
            <Table
              caption={figureWords.sheets.adjustments}
              head={[{ label: cols.date }, ...(admin ? [{ label: cols.seller }] : []), { label: cols.description }, { label: cols.amount, right: true }]}
              rows={report.adjustments.slice(0, SHOWN).map((row) => [when(row.createdAt), ...(admin ? [row.sellerName] : []), row.description ?? "", signed(row.amountMinor, row.currencyCode)])}
            />
            {listNote(report.adjustments.length)}
          </>
        )}
      </Panel>

      <Panel id="versements" title={`${figureWords.sheets.payouts} (${report.payouts.length})`}>
        {report.payouts.length === 0 ? (
          <p className="text-sm text-ink-soft">{words.noLines}</p>
        ) : (
          <>
            <Table
              caption={figureWords.sheets.payouts}
              head={[{ label: cols.date }, { label: cols.payout }, ...(admin ? [{ label: cols.seller }] : []), { label: cols.paid, right: true }]}
              rows={report.payouts.slice(0, SHOWN).map((row) => [when(row.executedAt), row.reference, ...(admin ? [row.sellerName] : []), money(row.amountMinor, row.currencyCode)])}
            />
            {listNote(report.payouts.length)}
          </>
        )}
      </Panel>

      <Panel id="soldes" title={`${figureWords.sheets.balances} — ${when(report.generatedAt)}`}>
        {report.balances.length === 0 ? (
          <p className="text-sm text-ink-soft">{words.noLines}</p>
        ) : (
          <Table
            caption={figureWords.sheets.balances}
            head={[
              ...(admin ? [{ label: cols.seller }] : []),
              { label: cols.notEligible, right: true },
              { label: cols.eligible, right: true },
              { label: cols.inPayout, right: true },
              { label: cols.paidTotal, right: true },
            ]}
            rows={report.balances.map((row) => [
              ...(admin ? [row.sellerName] : []),
              money(row.notEligibleMinor, row.currencyCode),
              signed(row.eligibleMinor, row.currencyCode),
              money(row.inPayoutMinor, row.currencyCode),
              money(row.paidMinor, row.currencyCode),
            ])}
          />
        )}
      </Panel>
    </>
  );
}
