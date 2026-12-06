import { type Dictionary, type Locale, fill } from "@/app/_i18n/locale";
import { formatPrice } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import type { ClaimChannel, ClaimStatus, RefundStatus } from "@/generated/prisma/client";

/** The state of a claim, written out (lot 19). */
export function ClaimStatusBadge({ status, t }: { status: ClaimStatus; t: Dictionary }) {
  const tone = status === "AWAITING_REPLY" ? "orange" : status === "CLOSED" ? "neutral" : status === "RESOLVED" ? "navy" : "blue";
  return <Badge tone={tone}>{t.claims.statuses[status]}</Badge>;
}

/**
 * The state of a refund. The customer reads "Refunded" only once the transfer
 * is made (SAV-06): before, the refund is "being processed".
 */
export function RefundStatusBadge({ status, t, team = false }: { status: RefundStatus; t: Dictionary; team?: boolean }) {
  const tone = status === "EXECUTED" ? "blue" : status === "REJECTED" ? "neutral" : "orange";
  const label = team || status === "EXECUTED" || status === "REJECTED" ? t.refunds.statuses[status] : t.refunds.inProgress;
  return <Badge tone={tone}>{label}</Badge>;
}

type PartyMessage = { id: string; body: string | null; attachmentFileId: string | null; createdAt: Date; fromTeam: boolean };

/** The exchanges of a party (customer or seller) with the team: the team is "our team", never a person. */
export function PartyThread({ messages, locale, t }: { messages: PartyMessage[]; locale: Locale; t: Dictionary }) {
  const words = t.claims;
  if (messages.length === 0) return <p className="text-sm">{words.noMessages}</p>;
  return (
    <ol className="flex flex-col gap-3">
      {messages.map((message) => (
        <li key={message.id} className={`flex flex-col gap-1 rounded-xl border p-3 text-sm ${message.fromTeam ? "border-brand-blue bg-brand-blue-tint" : "border-line"}`}>
          <span className="flex flex-wrap gap-x-3">
            <span className="font-semibold">{message.fromTeam ? words.fromTeam : words.fromYou}</span>
            <span className="text-ink-soft">{formatDateTime(message.createdAt, locale)}</span>
          </span>
          {message.body && <span className="whitespace-pre-line">{message.body}</span>}
          {message.attachmentFileId && (
            <a href={`/api/files/${message.attachmentFileId}`} target="_blank" rel="noopener" className="text-link self-start">
              {words.attachmentLink}
            </a>
          )}
        </li>
      ))}
    </ol>
  );
}

type TeamMessage = { id: string; channel: ClaimChannel; body: string | null; attachmentFileId: string | null; createdAt: Date; author: { fullName: string; role: string } };

/** Every message of a claim, for the team, with its channel and its author. */
export function TeamThread({ messages, locale, t }: { messages: TeamMessage[]; locale: Locale; t: Dictionary }) {
  if (messages.length === 0) return <p className="text-sm">{t.admin.claimsAdmin.noMessages}</p>;
  return (
    <ol className="flex flex-col gap-3">
      {messages.map((message) => (
        <li
          key={message.id}
          className={`flex flex-col gap-1 rounded-xl border p-3 text-sm ${message.channel === "INTERNAL" ? "border-dashed border-brand-navy bg-surface-muted" : message.author.role === "ADMIN" ? "border-brand-blue bg-brand-blue-tint" : "border-line"}`}
        >
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge tone={message.channel === "INTERNAL" ? "navy" : "neutral"}>{t.claims.channels[message.channel]}</Badge>
            <span className="font-semibold">{message.author.fullName}</span>
            <span className="text-ink-soft">{formatDateTime(message.createdAt, locale)}</span>
          </span>
          {message.body && <span className="whitespace-pre-line">{message.body}</span>}
          {message.attachmentFileId && (
            <a href={`/api/files/${message.attachmentFileId}`} target="_blank" rel="noopener" className="text-link self-start">
              {t.claims.attachmentLink}
            </a>
          )}
        </li>
      ))}
    </ol>
  );
}

type Refund = { reference: string; amountMinor: bigint; status: RefundStatus; executedAt?: Date | null; proofFileId?: string | null };

/** The refunds of an order, with their amount and state; for the customer, the rejected ones are left out. */
export function RefundList({
  refunds,
  money,
  locale,
  t,
  team = false,
  link,
}: {
  refunds: Refund[];
  money: (amountMinor: bigint) => string;
  locale: Locale;
  t: Dictionary;
  team?: boolean;
  link?: (reference: string) => string;
}) {
  const shown = team ? refunds : refunds.filter((refund) => refund.status !== "REJECTED");
  if (shown.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {shown.map((refund) => (
        <li key={refund.reference} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3">
          <RefundStatusBadge status={refund.status} t={t} team={team} />
          {link ? (
            <a href={link(refund.reference)} className="text-link font-mono text-xs">
              {refund.reference}
            </a>
          ) : (
            <span className="font-mono text-xs">{refund.reference}</span>
          )}
          <span className="font-semibold">{money(refund.amountMinor)}</span>
          {refund.status === "EXECUTED" && refund.executedAt && <span className="text-ink-soft">{fill(t.refunds.executedNote, { date: formatDateTime(refund.executedAt, locale) })}</span>}
          {refund.status === "EXECUTED" && refund.proofFileId && (
            <a href={`/api/files/${refund.proofFileId}`} target="_blank" rel="noopener" className="text-link">
              {t.refunds.proofLink}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A sum in the currency of an order. */
export function moneyOf(order: { currencyCode: string; currency: { minorUnitDigits: number } }, locale: Locale) {
  return (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: order.currencyCode, minorUnitDigits: order.currency.minorUnitDigits }, locale);
}
