import Link from "next/link";
import { type Dictionary, type Locale, fill } from "@/app/_i18n/locale";
import { formatPrice, formatRate, formatSignedAmount } from "@/app/_ui/format";
import { formatDateTime } from "@/core/time/display-time";

type Totals = {
  currencyCode: string;
  minorUnitDigits: number;
  saleMinor: bigint;
  commissionMinor: bigint;
  refundMinor: bigint;
  adjustmentMinor: bigint;
  netMinor: bigint;
};

type Line = {
  id: string;
  entryType: "SALE" | "COMMISSION" | "REFUND" | "ADJUSTMENT";
  amountMinor: bigint;
  currencyCode: string;
  description: string | null;
  createdAt: Date;
  orderReference: string | null;
  rate: bigint | null;
  baseMinor: bigint | null;
  author: string | null;
};

/**
 * A seller's account by currency (lot 16): sales, commissions, refunds,
 * corrections and the net. Each currency stands alone: nothing is converted.
 */
export function LedgerTotals({ totals, locale, t, netLabel }: { totals: Totals[]; locale: Locale; t: Dictionary; netLabel?: string }) {
  const words = t.sales.totals;
  if (totals.length === 0) return <p className="text-sm">{t.admin.commissionsAdmin.noLines}</p>;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {totals.map((row) => {
        const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: row.currencyCode, minorUnitDigits: row.minorUnitDigits }, locale);
        return (
          <dl key={row.currencyCode} className="grid gap-x-6 gap-y-1 rounded-2xl border border-line p-4 text-sm sm:grid-cols-[1fr_auto]">
            <dt className="font-bold">{row.currencyCode}</dt>
            <dd />
            <dt>{words.sales}</dt>
            <dd className="text-right tabular-nums">{money(row.saleMinor)}</dd>
            <dt>{words.commission}</dt>
            <dd className="text-right tabular-nums">{money(-row.commissionMinor)}</dd>
            {row.refundMinor !== 0n && (
              <>
                <dt>{words.refunds}</dt>
                <dd className="text-right tabular-nums">{money(-row.refundMinor)}</dd>
              </>
            )}
            <dt>{words.adjustments}</dt>
            <dd className="text-right tabular-nums">{money(row.adjustmentMinor)}</dd>
            <dt className="border-t border-line pt-1 font-bold">{netLabel ?? words.net}</dt>
            <dd className="border-t border-line pt-1 text-right font-bold tabular-nums">{money(row.netMinor)}</dd>
          </dl>
        );
      })}
    </div>
  );
}

/** The lines of an account, newest first, with their sign, sale and reason. */
export function LedgerLines({
  lines,
  minorUnitDigits,
  locale,
  t,
  orderHref,
  showAuthor = false,
}: {
  lines: Line[];
  minorUnitDigits: Record<string, number>;
  locale: Locale;
  t: Dictionary;
  orderHref: (reference: string) => string;
  showAuthor?: boolean;
}) {
  const words = t.sales;
  if (lines.length === 0) return <p className="text-sm">{t.admin.commissionsAdmin.noLines}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
            <th scope="col" className="py-2 pr-4 font-semibold">{words.linesColumns.date}</th>
            <th scope="col" className="py-2 pr-4 font-semibold">{words.linesColumns.type}</th>
            <th scope="col" className="py-2 pr-4 font-semibold">{words.linesColumns.order}</th>
            <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.linesColumns.amount}</th>
            <th scope="col" className="py-2 font-semibold">{words.linesColumns.note}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} className="border-b border-line align-top last:border-b-0">
              <td className="whitespace-nowrap py-3 pr-4 text-ink-soft">{formatDateTime(line.createdAt, locale)}</td>
              <th scope="row" className="py-3 pr-4 font-semibold">{words.entryTypes[line.entryType]}</th>
              <td className="py-3 pr-4">
                {line.orderReference ? (
                  <Link href={orderHref(line.orderReference)} className="text-link font-mono">
                    {line.orderReference}
                  </Link>
                ) : (
                  "—"
                )}
              </td>
              <td className="whitespace-nowrap py-3 pr-4 text-right font-semibold tabular-nums">
                {formatSignedAmount(line.amountMinor, line.currencyCode, minorUnitDigits[line.currencyCode] ?? 0, locale)}
              </td>
              <td className="py-3">
                {line.rate !== null && line.baseMinor !== null && (
                  <span className="block">
                    {formatRate(line.rate, locale)} % × {formatPrice({ amountMinor: line.baseMinor, currencyCode: line.currencyCode, minorUnitDigits: minorUnitDigits[line.currencyCode] ?? 0 }, locale)}
                  </span>
                )}
                {line.description && <span className="block whitespace-pre-line">{line.description}</span>}
                {showAuthor && line.author && <span className="block text-ink-soft">{fill(t.admin.commissionsAdmin.by, { author: line.author })}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
