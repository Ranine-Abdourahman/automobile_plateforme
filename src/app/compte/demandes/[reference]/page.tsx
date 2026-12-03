import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCustomer } from "@/app/_auth/session";
import { QuoteVersionView, Thread } from "@/app/_commerce/views";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { ActionButton, TextActionForm } from "@/app/_ui/action-button";
import { listingTitle } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { getCustomerAccount, getOwnRequest } from "@/modules/customers";
import { readOrderHoldHours } from "@/modules/sales";
import { acceptQuoteAction, requestChangeAction, sendMessageAction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.requests.title };
}

/** One request of the customer: the thread, the quote versions, and what may be done with the live one. */
export default async function CustomerRequestPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireCustomer();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let request;
  try {
    request = await getOwnRequest(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const [account, holdHours] = await Promise.all([getCustomerAccount(principal), readOrderHoldHours()]);
  const words = t.requests;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const title = listingTitle(request.vehicle.currentRevision ?? { brand: null, modelName: null }, t.seller.untitled);
  const versions = request.quote?.versions ?? [];
  const closed = request.status === "CLOSED";
  const verified = Boolean(account.emailVerifiedAt);

  return (
    <AccountShell space="customer" active="requests" title={title} lead={words.kinds[request.kind]}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/compte/demandes" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{request.reference}</span>
        <Badge tone={request.status === "ANSWERED" ? "blue" : "neutral"}>{words.statuses[request.status]}</Badge>
        <Link href={`/vehicules/${request.vehicle.reference}`} className="text-link text-sm">
          {t.seller.viewPublic}
        </Link>
      </div>

      {versions.length > 0 && (
        <Panel id="devis" title={t.quotes.title}>
          <div className="flex flex-col gap-4">
            {versions.map((version) => {
              const live = version.status === "SENT" && !version.expired && !closed;
              return (
                <QuoteVersionView
                  key={version.id}
                  version={version}
                  locale={locale}
                  t={t}
                  actions={
                    version.orderReference ? (
                      <Link href={`/compte/commandes/${version.orderReference}`} className="btn btn-primary self-start">
                        {fill(t.quotes.orderLink, { reference: version.orderReference })}
                      </Link>
                    ) : live && verified ? (
                      <div className="flex flex-col gap-5 border-t border-line pt-4">
                        {version.totals.totalMinor === null ? (
                          <p className="text-sm font-semibold">{t.quotes.cannotAccept}</p>
                        ) : holdHours === null ? (
                          <p className="text-sm font-semibold">{t.quotes.holdMissing}</p>
                        ) : (
                          <ActionButton
                            action={acceptQuoteAction.bind(null, request.reference, version.id)}
                            label={t.quotes.accept}
                            tone="accent"
                            confirm={{ title: t.quotes.acceptTitle, body: fill(t.quotes.acceptBody, { hours: holdHours }), confirmLabel: t.quotes.acceptConfirm }}
                            words={common}
                          />
                        )}
                        <details className="rounded-xl border border-line p-4">
                          <summary className="cursor-pointer font-semibold">{t.quotes.changeTitle}</summary>
                          <div className="pt-4">
                            <TextActionForm
                              action={requestChangeAction.bind(null, request.reference, version.id)}
                              label={t.quotes.changeLabel}
                              submitLabel={t.quotes.changeSubmit}
                              tone="secondary"
                              words={common}
                            />
                          </div>
                        </details>
                      </div>
                    ) : null
                  }
                />
              );
            })}
          </div>
        </Panel>
      )}

      <Panel id="echanges" title={words.threadTitle}>
        {request.preferredSlots && (
          <div className="text-sm">
            <p className="font-semibold">{words.preferredSlots}</p>
            <p className="whitespace-pre-line">{request.preferredSlots}</p>
          </div>
        )}
        <Thread messages={request.messages} versions={versions} labels={{ customer: words.you, team: words.team }} locale={locale} t={t} />
        {closed ? (
          <p className="text-sm text-ink-soft">{words.closedNote}</p>
        ) : verified ? (
          <TextActionForm action={sendMessageAction.bind(null, request.reference)} label={words.messageLabel} submitLabel={words.send} words={common} />
        ) : null}
      </Panel>
    </AccountShell>
  );
}
