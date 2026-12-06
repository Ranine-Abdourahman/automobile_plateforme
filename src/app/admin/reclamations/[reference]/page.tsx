import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { ClaimStatusBadge, RefundList, TeamThread, moneyOf } from "@/app/_commerce/claim-view";
import { snapshotSeller, snapshotText, snapshotVehicle } from "@/app/_commerce/delivery-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { ActionButton } from "@/app/_ui/action-button";
import { FieldsForm } from "@/app/_ui/fields-form";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime } from "@/core/time/display-time";
import { getClaimForAdmin } from "@/modules/aftersales";
import { askClaimReplyAction, closeClaimAction, requestRefundAction, resolveClaimAction, startClaimReviewAction, teamClaimMessageAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.claimsAdmin.title };
}

const FILE_TYPES = "image/jpeg,image/png,application/pdf";

/**
 * One claim for the team (lot 19): the order and its parties, every channel
 * (customer, seller, internal notes), the steps of the claim, and the
 * refunds of the order with the request of a new one (decision BD-06).
 */
export default async function AdminClaimPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireAdministrator();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let claim;
  try {
    claim = await getClaimForAdmin(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.admin.claimsAdmin;
  const refundWords = t.admin.refundsAdmin;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const money = moneyOf(claim.order, locale);
  const closed = claim.status === "CLOSED";
  const refunds = claim.order.payments.flatMap((payment) => payment.refunds);
  const refundable = claim.order.payments.reduce(
    (sum, payment) => sum + payment.amountMinor - payment.refunds.filter((refund) => refund.status !== "REJECTED").reduce((total, refund) => total + refund.amountMinor, 0n),
    0n,
  );
  const customer = claim.order.customerSnapshot;
  const channels = (["CUSTOMER", "SELLER", "INTERNAL"] as const).map((value) => ({ value, label: words.channelOptions[value] }));
  const parties = (["CUSTOMER", "SELLER"] as const).map((value) => ({ value, label: words.partyOptions[value] }));

  return (
    <AccountShell space="admin" active="claims" title={`${t.claims.reasons[claim.reason as keyof typeof t.claims.reasons] ?? claim.reason} · ${snapshotVehicle(claim.order.vehicleSnapshot, t.seller.untitled)}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/reclamations" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{claim.reference}</span>
        <ClaimStatusBadge status={claim.status} t={t} />
        {claim.awaitingParty && <span className="text-sm font-semibold">{fill(words.awaiting, { party: t.claims.channels[claim.awaitingParty] })}</span>}
        <Link href={`/admin/commandes/${claim.order.reference}`} className="text-link text-sm">
          {words.orderLink}
        </Link>
      </div>

      <Panel id="parties" title={words.partiesTitle}>
        <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-ink-soft">{t.claims.columns.order}</dt>
          <dd>
            <span className="font-mono">{claim.order.reference}</span> · {t.orders.statuses[claim.order.status]}
          </dd>
          <dt className="text-ink-soft">{t.claims.columns.customer}</dt>
          <dd className="whitespace-pre-line">{[snapshotText(customer, "fullName"), snapshotText(customer, "phone"), snapshotText(customer, "email")].filter(Boolean).join("\n") || "—"}</dd>
          <dt className="text-ink-soft">{t.claims.columns.seller}</dt>
          <dd>{snapshotSeller(claim.order.sellerSnapshot)}</dd>
          <dt className="text-ink-soft">{t.claims.columns.reason}</dt>
          <dd>{t.claims.reasons[claim.reason as keyof typeof t.claims.reasons] ?? claim.reason}</dd>
          <dt className="text-ink-soft">{t.claims.descriptionTitle}</dt>
          <dd className="whitespace-pre-line">{claim.description}</dd>
          {claim.resolution && (
            <>
              <dt className="text-ink-soft">{t.claims.resolutionTitle}</dt>
              <dd className="whitespace-pre-line">{claim.resolution}</dd>
            </>
          )}
          {closed && claim.closedAt && (
            <>
              <dt className="text-ink-soft">{t.claims.closureTitle}</dt>
              <dd className="whitespace-pre-line">
                {fill(words.closedBy, { date: formatDateTime(claim.closedAt, locale), name: claim.closedBy?.fullName ?? "—" })}
                {claim.closureReason && `\n${claim.closureReason}`}
              </dd>
            </>
          )}
        </dl>
        {(claim.status === "OPEN" || claim.status === "AWAITING_REPLY" || claim.status === "RESOLVED") && (
          <ActionButton action={startClaimReviewAction.bind(null, claim.reference)} label={words.startReview} tone="primary" words={common} />
        )}
      </Panel>

      <Panel id="echanges" title={words.messagesTitle}>
        <TeamThread messages={claim.messages} locale={locale} t={t} />
        {!closed && (
          <section className="flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="font-bold">{words.writeTitle}</h3>
            <FieldsForm
              action={teamClaimMessageAction.bind(null, claim.reference)}
              fields={[
                { name: "channel", label: words.channel, kind: "select", options: channels },
                { name: "body", label: words.message, kind: "textarea", maxLength: 4000, width: "full" },
                { name: "attachment", label: t.claims.attachment, hint: t.claims.attachmentHint, kind: "file", accept: FILE_TYPES },
              ]}
              submitLabel={words.send}
              words={common}
            />
          </section>
        )}
      </Panel>

      {(claim.status === "OPEN" || claim.status === "IN_REVIEW") && (
        <Panel id="question" title={words.askTitle}>
          <p className="text-sm text-ink-soft">{words.askLead}</p>
          <FieldsForm
            action={askClaimReplyAction.bind(null, claim.reference)}
            fields={[
              { name: "party", label: words.party, kind: "select", options: parties },
              { name: "body", label: words.question, kind: "textarea", maxLength: 4000, width: "full" },
            ]}
            submitLabel={words.ask}
            words={common}
          />
        </Panel>
      )}

      <Panel id="remboursements" title={words.refundsTitle}>
        {refunds.length === 0 ? (
          <p className="text-sm">{words.noRefunds}</p>
        ) : (
          <RefundList refunds={refunds} money={money} locale={locale} t={t} team link={(refund) => `/admin/remboursements/${refund}`} />
        )}
        {!closed && (
          <section className="flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="font-bold">{refundWords.requestTitle}</h3>
            {refundable > 0n ? (
              <>
                <p className="text-sm text-ink-soft">{fill(refundWords.requestLead, { amount: money(refundable) })}</p>
                <FieldsForm
                  action={requestRefundAction.bind(null, claim.order.reference, claim.reference, randomUUID())}
                  fields={[
                    { name: "amount", label: refundWords.amount, hint: refundWords.amountHint, inputMode: "decimal", maxLength: 24 },
                    { name: "reason", label: refundWords.reason, kind: "textarea", maxLength: 2000, width: "full" },
                  ]}
                  submitLabel={refundWords.request}
                  confirm={{ title: refundWords.requestConfirmTitle, body: refundWords.requestConfirmBody, confirmLabel: refundWords.request }}
                  words={common}
                />
              </>
            ) : (
              <p className="text-sm">{refundWords.nothingRefundable}</p>
            )}
          </section>
        )}
      </Panel>

      {(claim.status === "OPEN" || claim.status === "IN_REVIEW" || claim.status === "AWAITING_REPLY") && (
        <Panel id="resolution" title={words.resolveTitle}>
          <p className="text-sm text-ink-soft">{words.resolveLead}</p>
          <FieldsForm
            action={resolveClaimAction.bind(null, claim.reference)}
            fields={[{ name: "resolution", label: words.resolution, kind: "textarea", maxLength: 4000, width: "full" }]}
            submitLabel={words.resolve}
            confirm={{ title: words.resolveConfirmTitle, body: words.resolveConfirmBody, confirmLabel: words.resolve }}
            words={common}
          />
        </Panel>
      )}

      {!closed && (
        <Panel id="cloture" title={words.closeTitle}>
          <p className="text-sm text-ink-soft">{words.closeLead}</p>
          <FieldsForm
            action={closeClaimAction.bind(null, claim.reference)}
            fields={[{ name: "reason", label: words.closeLabel, kind: "textarea", maxLength: 4000, width: "full" }]}
            submitLabel={words.close}
            confirm={{ title: words.closeConfirmTitle, body: words.closeConfirmBody, confirmLabel: words.close }}
            words={common}
          />
        </Panel>
      )}

      <Panel id="historique" title={words.historyTitle}>
        <ol className="flex flex-col gap-2 text-sm">
          {claim.history.map((step, index) => (
            <li key={index} className="flex flex-wrap gap-x-3">
              <span className="text-ink-soft">{formatDateTime(step.createdAt, locale)}</span>
              <span className="font-semibold">{t.claims.statuses[step.toStatus as keyof typeof t.claims.statuses] ?? step.toStatus}</span>
              <span>{step.actor?.fullName ?? t.admin.ordersAdmin.system}</span>
              {step.reason && <span className="w-full whitespace-pre-line text-ink-soft">{translateServerMessage(step.reason, locale)}</span>}
            </li>
          ))}
        </ol>
      </Panel>
    </AccountShell>
  );
}
