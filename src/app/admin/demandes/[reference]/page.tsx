import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { QuoteVersionView, Thread } from "@/app/_commerce/views";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { TextActionForm } from "@/app/_ui/action-button";
import { formatLocation, formatPrice, listingTitle } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { toDecimalString } from "@/core/money/money";
import { getRequestForAdmin } from "@/modules/customers";
import { listCatalogCurrencies } from "@/modules/catalog";
import { closeAction, replyAction, sendQuoteAction } from "./actions";
import { QuoteForm } from "./quote-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.requestsAdmin.title };
}

/** One request for the team: who, about what, the thread, the quote and its versions (lot 13). */
export default async function AdminRequestPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireAdministrator();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let request;
  try {
    request = await getRequestForAdmin(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const currencies = await listCatalogCurrencies();
  const words = t.admin.requestsAdmin;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const person = request.customer.user;
  const vehicle = request.vehicleDetails;
  const revision = vehicle.currentRevision;
  const listed =
    revision?.priceAmountMinor != null && revision.currencyCode && revision.currency
      ? { amountMinor: revision.priceAmountMinor, currencyCode: revision.currencyCode, minorUnitDigits: revision.currency.minorUnitDigits }
      : null;
  const versions = request.quote?.versions ?? [];
  const accepted = versions.some((version) => version.status === "ACCEPTED");
  const closed = request.status === "CLOSED";
  const title = listingTitle(request.vehicle.currentRevision ?? { brand: null, modelName: null }, t.seller.untitled);

  return (
    <AccountShell space="admin" active="requests" title={`${t.requests.kinds[request.kind]} · ${title}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/demandes" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{request.reference}</span>
        <Badge tone={request.status === "OPEN" ? "orange" : "neutral"}>{words.statuses[request.status]}</Badge>
      </div>

      <section className="card grid gap-5 p-5 text-sm sm:grid-cols-2 sm:p-6">
        <div className="flex flex-col gap-1">
          <h2 className="font-bold">{words.customerTitle}</h2>
          <p>{person.fullName}</p>
          <p className="break-all">{person.email}</p>
          {person.phone && <p>{person.phone}</p>}
          <p className="text-ink-soft">{person.emailVerifiedAt ? words.emailVerified : words.emailNotVerified}</p>
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="font-bold">{words.vehicleTitle}</h2>
          <Link href={`/vehicules/${request.vehicle.reference}`} className="text-link">
            {title}
          </Link>
          <p className="font-mono text-xs">
            {request.vehicle.reference} · {vehicle.identifier ?? "—"}
          </p>
          <p>{formatLocation(revision?.locationCity ?? null, revision?.locationCountryCode ?? null, locale)}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-ink-soft">{words.listedPrice}</dt>
            <dd>{listed ? formatPrice(listed, locale) : "—"}</dd>
            <dt className="text-ink-soft">{words.seller}</dt>
            <dd>{vehicle.sellerCompany.tradeName?.trim() || vehicle.sellerCompany.legalName}</dd>
          </dl>
          <p>
            <Badge tone={request.vehicle.commercialStatus === "AVAILABLE" ? "neutral" : "orange"}>{t.vehicle.commercial[request.vehicle.commercialStatus]}</Badge>
          </p>
        </div>
      </section>

      <Panel id="echanges" title={t.requests.threadTitle}>
        {request.preferredSlots && (
          <div className="text-sm">
            <p className="font-semibold">{t.requests.preferredSlots}</p>
            <p className="whitespace-pre-line">{request.preferredSlots}</p>
          </div>
        )}
        <Thread messages={request.messages} versions={versions} labels={{ customer: person.fullName, team: t.requests.team }} locale={locale} t={t} />
        {closed ? (
          <p className="text-sm text-ink-soft">{words.closedNote}</p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <h3 className="font-bold">{words.replyTitle}</h3>
              <TextActionForm action={replyAction.bind(null, request.reference)} label={words.replyLabel} submitLabel={words.reply} words={common} />
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="font-bold">{words.closeTitle}</h3>
              <TextActionForm
                action={closeAction.bind(null, request.reference)}
                label={words.closeLabel}
                submitLabel={words.close}
                tone="secondary"
                rows={2}
                confirm={{ title: words.closeConfirmTitle, body: words.closeConfirmBody, confirmLabel: words.close }}
                words={common}
              />
            </div>
          </div>
        )}
      </Panel>

      {!closed && !accepted && (
        <Panel id="nouveau-devis" title={words.quoteTitle}>
          <QuoteForm
            action={sendQuoteAction.bind(null, request.reference)}
            currencies={currencies.map((currency) => currency.code)}
            defaults={{
              price: listed ? toDecimalString({ amountMinor: listed.amountMinor, currencyCode: listed.currencyCode }, { code: listed.currencyCode, minorUnitDigits: listed.minorUnitDigits }) : "",
              currencyCode: listed?.currencyCode ?? "",
            }}
            words={{
              lead: words.quoteLead,
              price: words.price,
              currency: words.currency,
              discount: words.discount,
              feeLabel: words.feeLabel,
              feeAmount: words.feeAmount,
              validUntil: words.validUntil,
              paymentTerms: words.paymentTerms,
              deliveryTerms: words.deliveryTerms,
              message: words.quoteMessage,
              send: words.sendQuote,
              confirmTitle: words.sendConfirmTitle,
              confirmBody: words.sendConfirmBody,
              confirm: words.sendConfirm,
              choose: t.form.choose,
              ...common,
            }}
          />
        </Panel>
      )}

      {versions.length > 0 && (
        <Panel id="versions" title={words.versionsTitle}>
          <div className="flex flex-col gap-4">
            {versions.map((version) => (
              <QuoteVersionView
                key={version.id}
                version={version}
                locale={locale}
                t={t}
                actions={
                  version.orderReference ? (
                    <Link href={`/admin/commandes/${version.orderReference}`} className="text-link text-sm">
                      {fill(t.quotes.orderLink, { reference: version.orderReference })}
                    </Link>
                  ) : null
                }
              />
            ))}
          </div>
        </Panel>
      )}
    </AccountShell>
  );
}
