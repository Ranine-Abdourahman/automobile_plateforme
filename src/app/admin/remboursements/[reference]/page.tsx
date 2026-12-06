import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { RefundStatusBadge } from "@/app/_commerce/claim-view";
import { snapshotSeller, snapshotText } from "@/app/_commerce/delivery-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { ActionButton, TextActionForm } from "@/app/_ui/action-button";
import { FieldsForm } from "@/app/_ui/fields-form";
import { formatPrice } from "@/app/_ui/format";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime } from "@/core/time/display-time";
import { getRefund } from "@/modules/aftersales";
import { approveRefundAction, executeRefundAction, recordRefundFailureAction, rejectRefundAction, reviewRefundAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.refundsAdmin.title };
}

const FILE_TYPES = "image/jpeg,image/png,application/pdf";

/**
 * One refund for the team (lot 19): requested, checked, approved, then sent
 * outside the platform and recorded with its reference and proof. A failed
 * transfer is noted and leaves the refund approved. Once sent, the seller's
 * share is taken from their account (decision BD-06).
 */
export default async function AdminRefundPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireAdministrator();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let refund;
  try {
    refund = await getRefund(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.admin.refundsAdmin;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: refund.currencyCode, minorUnitDigits: refund.order.currency.minorUnitDigits }, locale);
  const open = refund.status === "REQUESTED" || refund.status === "IN_REVIEW" || refund.status === "APPROVED";
  const share = refund.ledgerEntries.reduce((sum, entry) => sum + entry.amountMinor, 0n);

  return (
    <AccountShell space="admin" active="refunds" title={`${words.summaryTitle} ${refund.reference}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/remboursements" className="text-link text-sm">
          {words.back}
        </Link>
        <RefundStatusBadge status={refund.status} t={t} team />
        <Link href={`/admin/commandes/${refund.order.reference}`} className="text-link text-sm">
          {words.orderLink}
        </Link>
        {refund.claim && (
          <Link href={`/admin/reclamations/${refund.claim.reference}`} className="text-link text-sm">
            {words.claimLink}
          </Link>
        )}
      </div>

      <Panel id="remboursement" title={words.summaryTitle}>
        <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-ink-soft">{words.columns.amount}</dt>
          <dd className="font-display text-lg font-bold">{money(refund.amountMinor)}</dd>
          <dt className="text-ink-soft">{words.reason}</dt>
          <dd className="whitespace-pre-line">{refund.reason}</dd>
          <dt className="text-ink-soft">{words.columns.customer}</dt>
          <dd>{snapshotText(refund.order.customerSnapshot, "fullName") ?? "—"}</dd>
          <dt className="text-ink-soft">{t.claims.columns.seller}</dt>
          <dd>{snapshotSeller(refund.order.sellerSnapshot)}</dd>
          <dt className="text-ink-soft">{words.payment}</dt>
          <dd>
            <span className="font-mono">{refund.payment.reference}</span>
            {refund.payment.externalReference && <span className="font-mono text-ink-soft"> · {refund.payment.externalReference}</span>}
          </dd>
          <dt className="text-ink-soft">{words.paymentAmount}</dt>
          <dd>{money(refund.payment.amountMinor)}</dd>
          <dt className="text-ink-soft">{words.refundable}</dt>
          <dd>{money(refund.payment.refundableMinor)}</dd>
          {refund.executionReference && (
            <>
              <dt className="text-ink-soft">{words.executionReference}</dt>
              <dd className="font-mono">{refund.executionReference}</dd>
            </>
          )}
        </dl>
        <ul className="flex flex-col gap-1 text-sm">
          <li>{fill(words.requestedBy, { date: formatDateTime(refund.createdAt, locale), name: refund.requestedBy?.fullName ?? "—" })}</li>
          {refund.approvedAt && <li>{fill(words.approvedBy, { date: formatDateTime(refund.approvedAt, locale), name: refund.approvedBy?.fullName ?? "—" })}</li>}
          {refund.executedAt && <li>{fill(words.executedBy, { date: formatDateTime(refund.executedAt, locale), name: refund.executedBy?.fullName ?? "—" })}</li>}
        </ul>
        {refund.proofFileId && (
          <a href={`/api/files/${refund.proofFileId}`} target="_blank" rel="noopener" className="text-link self-start text-sm">
            {words.proofLink}
          </a>
        )}
      </Panel>

      {open && (
        <Panel id="etapes" title={words.stepsTitle}>
          <div className="flex flex-wrap gap-4">
            {refund.status === "REQUESTED" && <ActionButton action={reviewRefundAction.bind(null, refund.reference)} label={words.review} tone="primary" words={common} />}
            {refund.status === "IN_REVIEW" && (
              <ActionButton
                action={approveRefundAction.bind(null, refund.reference)}
                label={words.approve}
                tone="primary"
                confirm={{ title: words.approveConfirmTitle, body: words.approveConfirmBody, confirmLabel: words.approve }}
                words={common}
              />
            )}
          </div>
          <TextActionForm
            action={rejectRefundAction.bind(null, refund.reference)}
            label={words.rejectLabel}
            submitLabel={words.reject}
            tone="secondary"
            rows={2}
            confirm={{ title: words.rejectConfirmTitle, body: words.rejectConfirmBody, confirmLabel: words.reject }}
            words={common}
          />
        </Panel>
      )}

      {refund.status === "APPROVED" && (
        <Panel id="envoi" title={words.executeTitle}>
          <p className="text-sm text-ink-soft">{words.executeLead}</p>
          <FieldsForm
            action={executeRefundAction.bind(null, refund.reference)}
            fields={[
              { name: "executionReference", label: words.executionReference, hint: words.executionReferenceHint, maxLength: 80 },
              { name: "amount", label: words.executedAmount, hint: money(refund.amountMinor), inputMode: "decimal", maxLength: 24 },
              { name: "proof", label: words.proof, hint: words.proofHint, kind: "file", accept: FILE_TYPES },
            ]}
            submitLabel={words.execute}
            confirm={{ title: words.executeConfirmTitle, body: words.executeConfirmBody, confirmLabel: words.execute }}
            words={common}
          />
        </Panel>
      )}

      {refund.status === "APPROVED" && (
        <Panel id="echec" title={words.failureTitle}>
          <p className="text-sm text-ink-soft">{words.failureLead}</p>
          <TextActionForm action={recordRefundFailureAction.bind(null, refund.reference)} label={words.failureLabel} submitLabel={words.recordFailure} tone="secondary" rows={2} words={common} />
        </Panel>
      )}

      {refund.failures.length > 0 && (
        <Panel id="echecs" title={words.failuresTitle}>
          <ol className="flex flex-col gap-2 text-sm">
            {refund.failures.map((failure, index) => (
              <li key={index} className="flex flex-wrap gap-x-3">
                <span className="text-ink-soft">{formatDateTime(failure.createdAt, locale)}</span>
                <span>{failure.actor?.fullName ?? "—"}</span>
                {failure.reason && <span className="w-full whitespace-pre-line">{failure.reason}</span>}
              </li>
            ))}
          </ol>
        </Panel>
      )}

      {refund.status === "EXECUTED" && (
        <Panel id="vendeur" title={words.sellerShareTitle}>
          <p className="text-sm">{share < 0n ? fill(words.sellerShare, { amount: money(-share) }) : words.noShare}</p>
          {share < 0n && refund.sellerPaidOut && (
            <p role="note" className="rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
              {words.sellerPaidOut}
            </p>
          )}
          <Link href={`/admin/commissions/${refund.order.sellerCompanyId}`} className="text-link self-start text-sm">
            {t.admin.commissionsAdmin.sellerLink}
          </Link>
        </Panel>
      )}

      <Panel id="historique" title={words.historyTitle}>
        <ol className="flex flex-col gap-2 text-sm">
          {refund.history.map((step, index) => (
            <li key={index} className="flex flex-wrap gap-x-3">
              <span className="text-ink-soft">{formatDateTime(step.createdAt, locale)}</span>
              <span className="font-semibold">{t.refunds.statuses[step.toStatus as keyof typeof t.refunds.statuses] ?? step.toStatus}</span>
              <span>{step.actor?.fullName ?? t.admin.ordersAdmin.system}</span>
              {step.reason && <span className="w-full whitespace-pre-line text-ink-soft">{translateServerMessage(step.reason, locale)}</span>}
            </li>
          ))}
        </ol>
      </Panel>
    </AccountShell>
  );
}
