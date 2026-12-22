import type { FormState } from "@/app/_auth/form-state";
import { type Dictionary, type Locale, fill } from "@/app/_i18n/locale";
import { ActionButton } from "@/app/_ui/action-button";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { languageOf } from "@/core/i18n/language";
import { formatDateTime } from "@/core/time/display-time";
import type { DocumentListItem } from "@/modules/documents";

type Item = DocumentListItem & { customerId?: string | null; sellerCompanyId?: string | null };

/** What a document is about, by its public references: the order, the quote, the payment, the refund, the payout. */
function about(document: Item): string {
  return [
    document.quoteVersion ? `${document.quoteVersion.quote.reference} · v${document.quoteVersion.versionNumber}` : null,
    document.order?.reference,
    document.payment?.reference,
    document.refund?.reference,
    document.payout?.reference,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Documents issued for their reader (lot 20), the latest first. Each one is
 * downloaded through `/api/files/[id]`, which checks the reader every time.
 * The team may also issue a new version, word for word.
 */
export function DocumentList({
  documents,
  locale,
  t,
  team = false,
  reissue,
}: {
  documents: Item[];
  locale: Locale;
  t: Dictionary;
  team?: boolean;
  /** The action that reissues a document, or null for a document that is not to be reissued. */
  reissue?: (reference: string) => (() => Promise<FormState>) | null;
}) {
  const words = t.documents;
  if (documents.length === 0) return <p className="text-sm">{words.empty}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {documents.map((document) => {
        const reissueAction = reissue?.(document.reference) ?? null;
        return (
        <li key={document.reference} className="flex flex-col gap-2 rounded-xl border border-line p-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Icon name="file" className="size-4" />
            <span className="font-semibold">{words.types[document.type]}</span>
            {document.version > 1 && <Badge tone="navy">{fill(words.version, { version: String(document.version) })}</Badge>}
            {team && <Badge tone="neutral">{document.sellerCompanyId ? words.recipientSeller : words.recipientCustomer}</Badge>}
            <span className="font-mono text-xs text-ink-soft">{document.reference}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-soft">
            {about(document) && <span className="font-mono text-xs">{about(document)}</span>}
            <span>{fill(words.issuedOn, { date: formatDateTime(document.issuedAt, locale) })}</span>
            {team && <span>{words.languages[languageOf(document.locale)]}</span>}
          </div>
          <a href={`/api/files/${document.fileId}`} target="_blank" rel="noopener" className="text-link self-start font-semibold">
            {words.download}
          </a>
          {reissueAction && (
            <ActionButton
              action={reissueAction}
              label={words.reissue}
              confirm={{ title: words.reissue, body: words.reissueNote, confirmLabel: words.reissue }}
              words={{ pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix }}
            />
          )}
        </li>
        );
      })}
    </ul>
  );
}
