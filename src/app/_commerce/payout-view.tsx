import Link from "next/link";
import type { Dictionary, Locale } from "@/app/_i18n/locale";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { formatPrice, formatSignedAmount } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import type { PayoutStatus } from "@/generated/prisma/client";

type EntryType = "SALE" | "COMMISSION" | "REFUND" | "ADJUSTMENT";

const TONES: Record<PayoutStatus, "neutral" | "blue" | "orange" | "navy"> = {
  NOT_ELIGIBLE: "neutral",
  ELIGIBLE: "blue",
  HELD_FOR_REVIEW: "orange",
  APPROVED: "blue",
  IN_PROGRESS: "blue",
  EXECUTED: "navy",
  FAILED: "orange",
};

export function PayoutStatusBadge({ status, t }: { status: PayoutStatus; t: Dictionary }) {
  return <Badge tone={TONES[status]}>{t.payouts.statuses[status]}</Badge>;
}

type Listed = {
  reference: string;
  status: PayoutStatus;
  currencyCode: string;
  createdAt: Date;
  executedAmountMinor: bigint | null;
  amountMinor: bigint;
  lineCount: number;
  currency: { minorUnitDigits: number };
  sellerCompany: { legalName: string; tradeName: string | null };
};

/** The payouts in a table (lot 17): reference, seller, amount, state. */
export function PayoutTable({
  payouts,
  locale,
  t,
  hrefOf,
  showSeller = false,
}: {
  payouts: Listed[];
  locale: Locale;
  t: Dictionary;
  hrefOf: (reference: string) => string;
  showSeller?: boolean;
}) {
  const words = t.payouts.columns;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
            <th scope="col" className="py-2 pr-4 font-semibold">{words.payout}</th>
            {showSeller && <th scope="col" className="py-2 pr-4 font-semibold">{words.seller}</th>}
            <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.amount}</th>
            <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.lines}</th>
            <th scope="col" className="py-2 font-semibold">{words.status}</th>
          </tr>
        </thead>
        <tbody>
          {payouts.map((payout) => (
            <tr key={payout.reference} className="border-b border-line align-top last:border-b-0">
              <th scope="row" className="py-3 pr-4 font-normal">
                <Link href={hrefOf(payout.reference)} className="text-link block font-mono font-bold">
                  {payout.reference}
                </Link>
                <span className="block text-ink-soft">{formatDateTime(payout.createdAt, locale)}</span>
              </th>
              {showSeller && <td className="py-3 pr-4">{payout.sellerCompany.tradeName || payout.sellerCompany.legalName}</td>}
              <td className="whitespace-nowrap py-3 pr-4 text-right font-semibold tabular-nums">
                {formatPrice({ amountMinor: payout.executedAmountMinor ?? payout.amountMinor, currencyCode: payout.currencyCode, minorUnitDigits: payout.currency.minorUnitDigits }, locale)}
              </td>
              <td className="py-3 pr-4 text-right tabular-nums">{payout.lineCount}</td>
              <td className="py-3">
                <PayoutStatusBadge status={payout.status} t={t} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Statement = { currencyCode: string; minorUnitDigits: number; notEligibleMinor: bigint; eligibleMinor: bigint; inPayoutMinor: bigint; paidMinor: bigint };

/** Where a seller's sums stand, by currency: waiting, payable, in a payout, paid. */
export function PayoutStatement({ statement, locale, t }: { statement: Statement[]; locale: Locale; t: Dictionary }) {
  const words = t.payouts.statement;
  if (statement.length === 0) return <p className="text-sm">{t.payouts.statementEmpty}</p>;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {statement.map((row) => {
        const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: row.currencyCode, minorUnitDigits: row.minorUnitDigits }, locale);
        return (
          <dl key={row.currencyCode} className="grid gap-x-6 gap-y-1 rounded-2xl border border-line p-4 text-sm sm:grid-cols-[1fr_auto]">
            <dt className="font-bold">{row.currencyCode}</dt>
            <dd />
            <dt>{words.notEligible}</dt>
            <dd className="text-right tabular-nums">{money(row.notEligibleMinor)}</dd>
            <dt>{words.eligible}</dt>
            <dd className="text-right tabular-nums">{money(row.eligibleMinor)}</dd>
            <dt>{words.inPayout}</dt>
            <dd className="text-right tabular-nums">{money(row.inPayoutMinor)}</dd>
            <dt className="border-t border-line pt-1 font-bold">{words.paid}</dt>
            <dd className="border-t border-line pt-1 text-right font-bold tabular-nums">{money(row.paidMinor)}</dd>
          </dl>
        );
      })}
    </div>
  );
}

type Line = {
  id: string;
  entryType: EntryType;
  amountMinor: bigint;
  currencyCode: string;
  description: string | null;
  createdAt: Date;
  orderReference: string | null;
  state?: "eligible" | "awaiting_delivery" | "open_claim" | "refund_in_progress" | "cancelled";
};

/** Lines of a payout, or lines not yet paid with their situation. */
export function PayoutLines({
  lines,
  minorUnitDigits,
  locale,
  t,
  orderHref,
}: {
  lines: Line[];
  minorUnitDigits: number | Record<string, number>;
  locale: Locale;
  t: Dictionary;
  orderHref: (reference: string) => string;
}) {
  const columns = t.sales.linesColumns;
  const showState = lines.some((line) => line.state);
  const digits = (code: string) => (typeof minorUnitDigits === "number" ? minorUnitDigits : (minorUnitDigits[code] ?? 0));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
            <th scope="col" className="py-2 pr-4 font-semibold">{columns.date}</th>
            <th scope="col" className="py-2 pr-4 font-semibold">{columns.type}</th>
            <th scope="col" className="py-2 pr-4 font-semibold">{columns.order}</th>
            <th scope="col" className="py-2 pr-4 text-right font-semibold">{columns.amount}</th>
            {showState && <th scope="col" className="py-2 pr-4 font-semibold">{t.payouts.stateColumn}</th>}
            <th scope="col" className="py-2 font-semibold">{columns.note}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} className="border-b border-line align-top last:border-b-0">
              <td className="whitespace-nowrap py-3 pr-4 text-ink-soft">{formatDateTime(line.createdAt, locale)}</td>
              <th scope="row" className="py-3 pr-4 font-semibold">{t.sales.entryTypes[line.entryType]}</th>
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
                {formatSignedAmount(line.amountMinor, line.currencyCode, digits(line.currencyCode), locale)}
              </td>
              {showState && <td className="py-3 pr-4">{line.state ? t.payouts.states[line.state] : ""}</td>}
              <td className="whitespace-pre-line py-3">{line.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Step = { toStatus: string; reason: string | null; createdAt: Date; actor: { fullName: string } | null };

/** The history of a payout. The seller sees no internal reason, except the failure's. */
export function PayoutHistory({ history, locale, t, showReasons }: { history: Step[]; locale: Locale; t: Dictionary; showReasons: boolean }) {
  return (
    <ol className="flex flex-col gap-2 text-sm">
      {history.map((step, index) => (
        <li key={index} className="flex flex-wrap gap-x-3">
          <span className="text-ink-soft">{formatDateTime(step.createdAt, locale)}</span>
          <span className="font-semibold">{t.payouts.statuses[step.toStatus as PayoutStatus] ?? step.toStatus}</span>
          {showReasons && <span>{step.actor?.fullName ?? t.payouts.system}</span>}
          {step.reason && (showReasons || step.toStatus === "FAILED") && (
            <span className="w-full whitespace-pre-line text-ink-soft">{translateServerMessage(step.reason, locale)}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

type Summary = {
  currencyCode: string;
  amountMinor: bigint;
  createdAt: Date;
  approvedAt: Date | null;
  approvedBy: { fullName: string } | null;
  executedAt: Date | null;
  executedBy: { fullName: string } | null;
  executionReference: string | null;
  executedAmountMinor: bigint | null;
  proofFileId: string | null;
  payoutDetails: { accountHolderName: string; institutionName: string | null; accountIdentifier: string } | null;
};

/** Amount, dates, destination and transfer of a payout; the team also sees the seller and who acted. */
export function PayoutSummary({
  payout,
  sellerName,
  money,
  locale,
  t,
}: {
  payout: Summary;
  sellerName?: string;
  money: (amountMinor: bigint) => string;
  locale: Locale;
  t: Dictionary;
}) {
  const words = t.payouts.summary;
  const by = (person: { fullName: string } | null) => (sellerName && person ? ` — ${person.fullName}` : "");
  const rows: [string, React.ReactNode][] = [];
  if (sellerName) rows.push([t.payouts.columns.seller, sellerName]);
  rows.push([words.amount, money(payout.amountMinor)]);
  rows.push([words.prepared, formatDateTime(payout.createdAt, locale)]);
  if (payout.approvedAt) rows.push([words.approved, formatDateTime(payout.approvedAt, locale) + by(payout.approvedBy)]);
  if (payout.payoutDetails) {
    const details = payout.payoutDetails;
    rows.push([words.destination, [details.accountHolderName, details.institutionName, details.accountIdentifier].filter(Boolean).join(" · ")]);
  }
  if (payout.executedAt) rows.push([words.executed, formatDateTime(payout.executedAt, locale) + by(payout.executedBy)]);
  if (payout.executionReference) rows.push([words.executionReference, <span key="reference" className="font-mono">{payout.executionReference}</span>]);
  if (payout.executedAmountMinor !== null) rows.push([words.executedAmount, money(payout.executedAmountMinor)]);
  if (payout.proofFileId) {
    rows.push([
      words.proof,
      <a key="proof" href={`/api/files/${payout.proofFileId}`} target="_blank" rel="noopener" className="text-link">
        {t.payouts.proofLink}
      </a>,
    ]);
  }
  return (
    <dl className="grid max-w-2xl gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-soft">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
