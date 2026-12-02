import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { type Locale, fill, getI18n, pickLabel } from "@/app/_i18n/locale";
import type { Dictionary } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { formatAttributeValue, formatLocation, formatPrice, listingTitle } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime } from "@/core/time/display-time";
import { getModerationReview } from "@/modules/catalog";
import { ReviewActionForm } from "../../candidatures/[id]/forms";
import { decideAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.moderation.title };
}

type Review = Awaited<ReturnType<typeof getModerationReview>>;
type Version = NonNullable<Review["approved"]>;

/** The rows of the comparison: one per field of the common base, then one per characteristic. */
function rows(version: Version | null, locale: Locale, t: Dictionary): Map<string, { label: string; value: string }> {
  const result = new Map<string, { label: string; value: string }>();
  if (!version) return result;
  const l = t.listing;
  const words = t.admin.moderation;
  const price =
    version.priceAmountMinor != null && version.currencyCode && version.currency
      ? formatPrice({ amountMinor: version.priceAmountMinor, currencyCode: version.currencyCode, minorUnitDigits: version.currency.minorUnitDigits }, locale)
      : "";
  const base: [string, string, string][] = [
    ["brand", l.brand, version.brand ?? ""],
    ["modelName", l.modelName, version.modelName ?? ""],
    ["modelYear", l.modelYear, version.modelYear?.toString() ?? ""],
    ["condition", l.condition, version.condition ? l.conditions[version.condition] : ""],
    ["price", l.price, price],
    ["location", t.vehicle.location, formatLocation(version.locationCity, version.locationCountryCode, locale)],
    ["description", l.description, version.description ?? ""],
    ["knownDefects", l.knownDefects, version.knownDefects ?? ""],
    ["sellerReference", words.sellerReference, version.sellerReference ?? ""],
  ];
  for (const [key, label, value] of base) result.set(key, { label, value });
  const attributes = [...version.attributeValues].sort((left, right) => left.definition.code.localeCompare(right.definition.code));
  for (const value of attributes) {
    result.set(`attr:${value.definition.code}`, {
      label: pickLabel(value.definition.labels, locale, value.definition.code),
      value: formatAttributeValue(
        {
          code: value.definition.code,
          labels: value.definition.labels,
          unit: value.definition.unit,
          dataType: value.dataType,
          text: value.valueText,
          integer: value.valueInteger,
          decimal: value.valueDecimal?.toString() ?? null,
          boolean: value.valueBoolean,
          optionLabels: value.option?.labels ?? null,
        },
        locale,
        { yes: l.yes, no: l.no },
      ),
    });
  }
  return result;
}

function MediaList({ version, words, t }: { version: Version; words: Dictionary["admin"]["moderation"]; t: Dictionary }) {
  const photos = version.media.filter((media) => media.kind === "PHOTO");
  const reports = version.media.filter((media) => media.kind === "INSPECTION_REPORT");
  return (
    <div className="flex flex-col gap-3">
      <h4 className="font-semibold">{words.photos}</h4>
      {photos.length === 0 ? (
        <p className="text-sm text-ink-soft">{t.space.emptyValue}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <li key={photo.fileId}>
              <a href={`/api/files/${photo.fileId}`} target="_blank" rel="noopener" className="block">
                {/* Private until approved: served by /api/files with the session, not by the image optimiser. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/files/${photo.fileId}`}
                  alt={fill(t.vehicle.photoAlt, { n: index + 1, count: photos.length })}
                  className="aspect-[4/3] w-full rounded-lg border border-line object-cover"
                  loading="lazy"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
      <h4 className="font-semibold">{words.reports}</h4>
      {reports.length === 0 ? (
        <p className="text-sm text-ink-soft">{t.space.emptyValue}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {reports.map((report) => (
            <li key={report.fileId}>
              <a href={`/api/files/${report.fileId}`} target="_blank" rel="noopener" className="text-link inline-flex min-h-11 items-center gap-2">
                <Icon name="file" className="size-4" />
                {fill(words.openFile, { name: report.file.originalName ?? t.listing.mediaKinds.INSPECTION_REPORT })}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * One submitted version, beside the version the public sees today (lot 11).
 * Approving publishes it; asking for corrections or rejecting sends the text
 * to the seller.
 */
export default async function ModerationReviewPage({ params }: { params: Promise<{ revisionId: string }> }) {
  const principal = await requireAdministrator();
  const { revisionId } = await params;
  const { locale, t } = await getI18n();
  const words = t.admin.moderation;
  let review: Review;
  try {
    review = await getModerationReview(principal, revisionId);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const { revision, approved, sharedIdentifier } = review;
  const vehicle = revision.vehicle;
  const submitted = rows(revision, locale, t);
  const current = rows(approved, locale, t);
  const keys = [...new Set([...submitted.keys(), ...current.keys()])];
  const common = { errorPrefix: t.common.errorPrefix, pending: t.common.pending, cancel: t.form.cancel };
  const decision = revision.moderationDecision;
  const title = listingTitle(revision, pickLabel(vehicle.category.labels, locale));

  return (
    <AccountShell space="admin" active="listings" title={title} lead={words.lead}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/annonces" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{vehicle.reference}</span>
        <Badge tone={approved ? "neutral" : "blue"}>{approved ? words.kindChange : words.kindNew}</Badge>
      </div>

      <section aria-labelledby="vehicule" className="card flex flex-col gap-3 p-5 text-sm sm:p-6">
        <h2 id="vehicule" className="sr-only">
          {title}
        </h2>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <dt className="text-ink-soft">{words.seller}</dt>
            <dd className="font-semibold">{vehicle.sellerCompany.tradeName?.trim() || vehicle.sellerCompany.legalName}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">{words.category}</dt>
            <dd className="font-semibold">{pickLabel(vehicle.category.labels, locale, vehicle.category.code)}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">{words.identifier}</dt>
            <dd className="font-mono">
              {vehicle.identifierType === "VIN" ? t.listing.vin : t.listing.serial} · {vehicle.identifier ?? t.space.emptyValue}
            </dd>
          </div>
          <div>
            <dt className="text-ink-soft">{words.columns.submitted}</dt>
            <dd>{revision.submittedAt ? formatDateTime(revision.submittedAt, locale) : t.space.emptyValue}</dd>
          </div>
        </dl>
        {sharedIdentifier && (
          <p role="note" className="flex items-start gap-2 rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 font-semibold">
            <Icon name="alert" className="mt-0.5 size-4" />
            {words.sharedIdentifier}
          </p>
        )}
      </section>

      <section aria-labelledby="contenu" className="card flex flex-col gap-4 p-5 sm:p-6">
        <h2 id="contenu" className="text-lg font-bold">
          {words.compareTitle}
        </h2>
        {!approved && <p className="text-sm text-ink-soft">{words.noApproved}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                <th scope="col" className="py-2 pr-4 font-semibold">{words.field}</th>
                <th scope="col" className="py-2 pr-4 font-semibold">{words.submittedVersion}</th>
                {approved && <th scope="col" className="py-2 font-semibold">{words.approvedVersion}</th>}
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => {
                const next = submitted.get(key);
                const before = current.get(key);
                const changed = Boolean(approved) && (next?.value ?? "") !== (before?.value ?? "");
                return (
                  <tr key={key} className={`border-b border-line align-top last:border-b-0 ${changed ? "bg-brand-orange-tint" : ""}`}>
                    <th scope="row" className="py-2 pr-4 font-semibold">
                      {next?.label ?? before?.label}
                      {changed && <span className="ml-2 text-xs font-bold uppercase">({words.changed})</span>}
                    </th>
                    <td className="whitespace-pre-line py-2 pr-4">{next?.value || t.space.emptyValue}</td>
                    {approved && <td className="whitespace-pre-line py-2">{before?.value || t.space.emptyValue}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className={`grid gap-6 ${approved ? "lg:grid-cols-2" : ""}`}>
          <div className="flex flex-col gap-2">
            <h3 className="font-bold">{words.submittedVersion}</h3>
            <MediaList version={revision} words={words} t={t} />
          </div>
          {approved && (
            <div className="flex flex-col gap-2">
              <h3 className="font-bold">{words.approvedVersion}</h3>
              <MediaList version={approved} words={words} t={t} />
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="decision" className="card flex flex-col gap-4 p-5 sm:p-6">
        <h2 id="decision" className="text-lg font-bold">
          {words.decisionTitle}
        </h2>
        {revision.status !== "SUBMITTED" ? (
          <div className="flex flex-col gap-2 text-sm">
            {decision && (
              <p className="font-semibold">
                {fill(words.decided, {
                  outcome: t.listing.outcomes[decision.outcome],
                  name: decision.reviewer.fullName,
                  date: formatDateTime(decision.createdAt, locale),
                })}
              </p>
            )}
            {decision?.reason && <p className="whitespace-pre-line">{decision.reason}</p>}
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            <ReviewActionForm
              action={decideAction.bind(null, revision.id)}
              reviewAction="approve"
              expected=""
              title={words.approve}
              note={words.approveNote}
              submitLabel={words.approve}
              confirm={{ title: words.approveConfirmTitle, body: words.approveConfirmBody, confirmLabel: words.approveConfirm }}
              words={common}
            />
            <ReviewActionForm
              action={decideAction.bind(null, revision.id)}
              reviewAction="request_changes"
              expected=""
              title={words.requestChanges}
              textLabel={words.requestChangesLabel}
              submitLabel={words.requestChanges}
              tone="secondary"
              words={common}
            />
            <ReviewActionForm
              action={decideAction.bind(null, revision.id)}
              reviewAction="reject"
              expected=""
              title={words.reject}
              textLabel={words.rejectLabel}
              submitLabel={words.reject}
              tone="secondary"
              confirm={{ title: words.rejectConfirmTitle, body: words.rejectConfirmBody, confirmLabel: words.rejectConfirm }}
              words={common}
            />
          </div>
        )}
      </section>
    </AccountShell>
  );
}
