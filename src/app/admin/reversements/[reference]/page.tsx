import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { PayoutHistory, PayoutLines, PayoutStatusBadge, PayoutSummary } from "@/app/_commerce/payout-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { ActionButton, TextActionForm } from "@/app/_ui/action-button";
import { FieldsForm } from "@/app/_ui/fields-form";
import { formatPrice } from "@/app/_ui/format";
import { NotFoundError } from "@/core/errors/app-error";
import { getPayout } from "@/modules/finance";
import {
  approvePayoutAction,
  failPayoutAction,
  holdPayoutAction,
  recordExecutionAction,
  resumePayoutAction,
  startPayoutAction,
  withdrawPayoutAction,
} from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.payoutsAdmin.title };
}

/** One payout for the team (lot 17): its lines, its steps, and the transfer with its proof. */
export default async function AdminPayoutPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireAdministrator();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let payout;
  try {
    payout = await getPayout(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.admin.payoutsAdmin;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: payout.currencyCode, minorUnitDigits: payout.currency.minorUnitDigits }, locale);
  const amount = money(payout.amountMinor);
  const sellerName = payout.sellerCompany.tradeName || payout.sellerCompany.legalName;
  const status = payout.status;
  const final = status === "EXECUTED" || status === "FAILED" || status === "NOT_ELIGIBLE";

  return (
    <AccountShell space="admin" active="payouts" title={fill(t.payouts.payoutTitle, { reference: payout.reference })}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/reversements" className="text-link text-sm">
          {words.back}
        </Link>
        <PayoutStatusBadge status={status} t={t} />
        <Link href={`/admin/vendeurs/${payout.sellerCompany.id}`} className="text-link text-sm">
          {words.sellerLink}
        </Link>
        <Link href={`/admin/commissions/${payout.sellerCompany.id}`} className="text-link text-sm">
          {words.accountLink}
        </Link>
      </div>

      <Panel id="resume" title={t.payouts.summaryTitle}>
        <PayoutSummary payout={payout} sellerName={sellerName} money={money} locale={locale} t={t} />
      </Panel>

      <Panel id="etapes" title={words.stepsTitle}>
        {final && <p className="text-sm text-ink-soft">{words.finalNote}</p>}
        {(status === "ELIGIBLE" || status === "HELD_FOR_REVIEW") && !payout.hasValidatedDetails && (
          <p role="note" className="rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
            {words.detailsMissingNote}{" "}
            <Link href={`/admin/vendeurs/${payout.sellerCompany.id}`} className="text-link">
              {words.sellerLink}
            </Link>
          </p>
        )}
        {status === "ELIGIBLE" && (
          <div className="flex flex-wrap gap-3">
            <ActionButton
              action={approvePayoutAction.bind(null, payout.reference)}
              label={words.approve}
              tone="primary"
              confirm={{ title: words.approveConfirmTitle, body: fill(words.approveConfirmBody, { amount }), confirmLabel: words.approveLabel }}
              words={common}
            />
          </div>
        )}
        {status === "HELD_FOR_REVIEW" && (
          <ActionButton
            action={resumePayoutAction.bind(null, payout.reference)}
            label={words.resume}
            tone="primary"
            confirm={{ title: words.resumeConfirmTitle, body: words.resumeConfirmBody, confirmLabel: words.resumeLabel }}
            words={common}
          />
        )}
        {status === "APPROVED" && (
          <ActionButton
            action={startPayoutAction.bind(null, payout.reference)}
            label={words.start}
            tone="secondary"
            confirm={{ title: words.startConfirmTitle, body: words.startConfirmBody, confirmLabel: words.startLabel }}
            words={common}
          />
        )}
        {(status === "APPROVED" || status === "IN_PROGRESS") && (
          <section className="flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="font-bold">{words.executeTitle}</h3>
            <p className="text-sm text-ink-soft">{words.executeLead}</p>
            <FieldsForm
              action={recordExecutionAction.bind(null, payout.reference)}
              fields={[
                { name: "executionReference", label: words.executionReference, hint: words.executionReferenceHint, maxLength: 80 },
                { name: "amount", label: words.amount, hint: fill(words.amountHint, { amount }), inputMode: "decimal", maxLength: 24 },
                { name: "proof", label: words.proof, hint: words.proofHint, kind: "file", accept: "image/jpeg,image/png,application/pdf" },
              ]}
              submitLabel={words.execute}
              confirm={{ title: words.executeConfirmTitle, body: words.executeConfirmBody, confirmLabel: words.executeLabel }}
              words={common}
            />
          </section>
        )}
        <div className="grid gap-6 lg:grid-cols-2">
          {status === "ELIGIBLE" && (
            <TextActionForm
              action={holdPayoutAction.bind(null, payout.reference)}
              label={words.holdLabel}
              submitLabel={words.hold}
              tone="secondary"
              rows={2}
              confirm={{ title: words.holdConfirmTitle, body: words.holdConfirmBody, confirmLabel: words.hold }}
              words={common}
            />
          )}
          {(status === "ELIGIBLE" || status === "HELD_FOR_REVIEW") && (
            <TextActionForm
              action={withdrawPayoutAction.bind(null, payout.reference)}
              label={words.withdrawLabel}
              submitLabel={words.withdraw}
              tone="secondary"
              rows={2}
              confirm={{ title: words.withdrawConfirmTitle, body: words.withdrawConfirmBody, confirmLabel: words.withdraw }}
              words={common}
            />
          )}
          {(status === "APPROVED" || status === "IN_PROGRESS") && (
            <TextActionForm
              action={failPayoutAction.bind(null, payout.reference)}
              label={words.failLabel}
              submitLabel={words.fail}
              tone="secondary"
              rows={2}
              confirm={{ title: words.failConfirmTitle, body: words.failConfirmBody, confirmLabel: words.fail }}
              words={common}
            />
          )}
        </div>
      </Panel>

      <Panel id="ecritures" title={t.payouts.linesTitle}>
        <PayoutLines lines={payout.lines} minorUnitDigits={payout.currency.minorUnitDigits} locale={locale} t={t} orderHref={(order) => `/admin/commandes/${order}`} />
      </Panel>

      <Panel id="historique" title={t.payouts.historyTitle}>
        <PayoutHistory history={payout.history} locale={locale} t={t} showReasons />
      </Panel>
    </AccountShell>
  );
}
