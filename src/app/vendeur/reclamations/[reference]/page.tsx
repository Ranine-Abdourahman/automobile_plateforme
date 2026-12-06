import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSeller } from "@/app/_auth/session";
import { ClaimStatusBadge, PartyThread } from "@/app/_commerce/claim-view";
import { snapshotVehicle } from "@/app/_commerce/delivery-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { FieldsForm } from "@/app/_ui/fields-form";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime } from "@/core/time/display-time";
import { getSellerClaim } from "@/modules/aftersales";
import { sellerClaimMessageAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.claims.title };
}

const FILE_TYPES = "image/jpeg,image/png,application/pdf";

/**
 * A claim about a sale of the seller (lot 19): the reason, the description,
 * the state and the resolution, and the seller's exchanges with the team.
 * Nothing of the customer's exchanges, no refund, no contact of the customer.
 */
export default async function SellerClaimPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireSeller();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let claim;
  try {
    claim = await getSellerClaim(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.claims;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };

  return (
    <AccountShell space="seller" active="claims" title={`${words.reasons[claim.reason as keyof typeof words.reasons] ?? claim.reason} · ${snapshotVehicle(claim.order.vehicleSnapshot, t.seller.untitled)}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/vendeur/reclamations" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{claim.reference}</span>
        <ClaimStatusBadge status={claim.status} t={t} />
        <Link href={`/vendeur/ventes/${claim.order.reference}`} className="text-link text-sm">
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

      {claim.status === "CLOSED" && (
        <Panel id="cloture" title={words.closureTitle}>
          {claim.closedAt && <p className="text-sm text-ink-soft">{formatDateTime(claim.closedAt, locale)}</p>}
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
              action={sellerClaimMessageAction.bind(null, claim.reference)}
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
