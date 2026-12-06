import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCustomer } from "@/app/_auth/session";
import { ClaimStatusBadge, PartyThread, RefundList, moneyOf } from "@/app/_commerce/claim-view";
import { snapshotVehicle } from "@/app/_commerce/delivery-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { FieldsForm } from "@/app/_ui/fields-form";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime } from "@/core/time/display-time";
import { getOwnClaim } from "@/modules/aftersales";
import { customerClaimMessageAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.claims.title };
}

const FILE_TYPES = "image/jpeg,image/png,application/pdf";

/**
 * One claim of the customer (lot 19): its reason and state, the resolution
 * proposed by the team, the refunds of the claim, and the exchanges with the
 * team. The customer never reads the seller's exchanges nor internal notes.
 */
export default async function CustomerClaimPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireCustomer();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let claim;
  try {
    claim = await getOwnClaim(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.claims;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const money = moneyOf(claim.order, locale);

  return (
    <AccountShell space="customer" active="claims" title={`${words.reasons[claim.reason as keyof typeof words.reasons] ?? claim.reason} · ${snapshotVehicle(claim.order.vehicleSnapshot, t.seller.untitled)}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/compte/reclamations" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{claim.reference}</span>
        <ClaimStatusBadge status={claim.status} t={t} />
        <Link href={`/compte/commandes/${claim.order.reference}`} className="text-link text-sm">
          {words.orderLink}
        </Link>
      </div>
      {claim.awaitingYou && (
        <p role="note" className="rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
          {words.awaitingYou}
        </p>
      )}

      <Panel id="description" title={words.descriptionTitle}>
        <p className="text-sm text-ink-soft">{fill(words.openedOn, { date: formatDateTime(claim.createdAt, locale) })}</p>
        <p className="whitespace-pre-line text-sm">{claim.description}</p>
      </Panel>

      {claim.resolution && (
        <Panel id="resolution" title={words.resolutionTitle}>
          <p className="whitespace-pre-line text-sm">{claim.resolution}</p>
        </Panel>
      )}

      {claim.refunds.some((refund) => refund.status !== "REJECTED") && (
        <Panel id="remboursements" title={t.refunds.title}>
          <RefundList refunds={claim.refunds} money={money} locale={locale} t={t} />
        </Panel>
      )}

      {claim.status === "CLOSED" && (
        <Panel id="cloture" title={words.closureTitle}>
          {claim.closedAt && <p className="text-sm text-ink-soft">{formatDateTime(claim.closedAt, locale)}</p>}
          {claim.closureReason && <p className="whitespace-pre-line text-sm">{claim.closureReason}</p>}
        </Panel>
      )}

      <Panel id="echanges" title={words.messagesTitle}>
        <PartyThread messages={claim.messages} locale={locale} t={t} />
        {claim.status === "CLOSED" ? (
          <p className="text-sm font-semibold">{words.closedNote}</p>
        ) : (
          <section className="flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="font-bold">{words.replyTitle}</h3>
            <FieldsForm
              action={customerClaimMessageAction.bind(null, claim.reference)}
              fields={[
                { name: "body", label: words.message, kind: "textarea", maxLength: 4000, width: "full" },
                { name: "attachment", label: words.attachment, hint: words.attachmentHint, kind: "file", accept: FILE_TYPES },
              ]}
              submitLabel={words.send}
              words={common}
            />
          </section>
        )}
      </Panel>
    </AccountShell>
  );
}
