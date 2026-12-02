import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSeller } from "@/app/_auth/session";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDate } from "@/core/time/display-time";
import { toDecimalString } from "@/core/money/money";
import { getListingDraft, getListingWorkspace } from "@/modules/catalog";
import { can } from "@/modules/identity";
import { updateListingAction } from "../_form/actions";
import { loadListingForm } from "../_form/form-data";
import { ListingForm } from "../_form/listing-form";
import { addMediaAction, makeCoverAction, openChangeAction, removeMediaAction, setHiddenAction, submitListingAction } from "../_form/workflow-actions";
import { MediaActions, MediaUploadForm, WorkflowButton } from "../_form/workflow-forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.listing.manageTitle };
}

/**
 * One of the seller's own vehicles (lots 10 and 11): its draft, its photos,
 * its submission and its visibility. Another seller's vehicle does not exist here.
 */
export default async function ListingDraftPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const principal = await requireSeller();
  const { reference } = await params;
  const query = await searchParams;
  const { locale, t } = await getI18n();
  let listing;
  let workspace;
  try {
    [listing, workspace] = await Promise.all([getListingDraft(principal, reference), getListingWorkspace(principal, reference)]);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const form = await loadListingForm(locale, t);
  const words = t.listing;
  const draft = listing.draft;
  const values: Record<string, string> = {
    categoryId: listing.categoryId,
    identifier: listing.identifier ?? "",
    sellerReference: draft?.sellerReference ?? "",
    brand: draft?.brand ?? "",
    modelName: draft?.modelName ?? "",
    modelYear: draft?.modelYear?.toString() ?? "",
    condition: draft?.condition ?? "",
    price:
      draft?.priceAmountMinor != null && draft.currencyCode && draft.currency
        ? toDecimalString({ amountMinor: draft.priceAmountMinor, currencyCode: draft.currencyCode }, { code: draft.currencyCode, minorUnitDigits: draft.currency.minorUnitDigits })
        : "",
    currencyCode: draft?.currencyCode ?? "",
    locationCity: draft?.locationCity ?? "",
    locationCountryCode: draft?.locationCountryCode ?? "",
    description: draft?.description ?? "",
    knownDefects: draft?.knownDefects ?? "",
  };
  const missingWords = words.missing as Record<string, string>;
  const allowed = can.publishVehicle(principal);
  const open = workspace.open;
  const isDraft = open?.status === "DRAFT";
  const editable = Boolean(draft) && isDraft && allowed;
  const photos = open?.media.filter((media) => media.kind === "PHOTO") ?? [];
  const reports = open?.media.filter((media) => media.kind === "INSPECTION_REPORT") ?? [];
  const missing = isDraft && photos.length === 0 ? [...listing.missing, "photos"] : listing.missing;

  const state = isDraft
    ? "DRAFT"
    : open?.status === "SUBMITTED"
      ? "SUBMITTED"
      : workspace.publicationStatus === "HIDDEN"
        ? "HIDDEN"
        : workspace.publicationStatus === "ARCHIVED"
          ? "ARCHIVED"
          : "PUBLISHED";
  const decision = workspace.lastDecision;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const mediaWords = { makeCover: words.makeCover, remove: words.remove, title: words.removeConfirmTitle, body: words.removeConfirmBody, cancel: t.form.cancel };

  return (
    <AccountShell space="seller" active="listings" title={isDraft ? words.editTitle : words.manageTitle} lead={isDraft ? words.lead : undefined}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/vendeur/annonces" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{listing.reference}</span>
        <Badge tone={workspace.publicationStatus === "APPROVED" ? "blue" : "neutral"}>{t.seller.publication[workspace.publicationStatus]}</Badge>
        {workspace.publicationStatus === "APPROVED" && (
          <Link href={`/vehicules/${workspace.reference}`} className="text-link text-sm">
            {t.seller.viewPublic}
          </Link>
        )}
      </div>

      {query.enregistre && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-brand-blue bg-brand-blue-tint p-3 text-sm font-semibold">
          <Icon name="check" className="mt-0.5 size-4" />
          {words.saved} {query.doublon ? words.duplicate : ""}
        </p>
      )}

      <section aria-labelledby="publication" className="card flex flex-col gap-4 p-5 text-sm sm:p-6">
        <h2 id="publication" className="text-lg font-bold">
          {words.workflowTitle}
        </h2>
        <p>{words.states[state]}</p>
        {isDraft && workspace.published && <p className="text-ink-soft">{words.changeIntro}</p>}

        {decision && (
          <div className="flex flex-col gap-1 rounded-xl border border-line p-4">
            <p className="text-ink-soft">{words.lastDecision}</p>
            <p className="font-semibold">
              {words.outcomes[decision.outcome]} · {formatDate(decision.createdAt, locale)}
            </p>
            {decision.reason && <p className="whitespace-pre-line">{decision.reason}</p>}
          </div>
        )}

        {allowed && (
          <div className="flex flex-col gap-3">
            {isDraft && (
              // A new key when the draft changes: an old refusal does not stay next to a draft that was completed since.
              <WorkflowButton
                key={missing.join(",")}
                action={submitListingAction.bind(null, workspace.reference)}
                label={words.submit}
                tone="accent"
                confirm={{ title: words.submitConfirmTitle, body: words.submitConfirmBody, confirmLabel: words.submitConfirm }}
                words={common}
              />
            )}
            {workspace.canOpenChange && <WorkflowButton action={openChangeAction.bind(null, workspace.reference)} label={words.openChange} words={common} />}
            {workspace.publicationStatus === "APPROVED" && (
              <WorkflowButton
                action={setHiddenAction.bind(null, workspace.reference, true)}
                label={words.hide}
                confirm={{ title: words.hideConfirmTitle, body: words.hideConfirmBody, confirmLabel: words.hide }}
                words={common}
              />
            )}
            {workspace.publicationStatus === "HIDDEN" && (
              <WorkflowButton action={setHiddenAction.bind(null, workspace.reference, false)} label={words.unhide} words={common} />
            )}
          </div>
        )}
      </section>

      {isDraft && (
        <section aria-labelledby="completude" className="card flex flex-col gap-2 p-5 text-sm">
          <h2 id="completude" className="font-bold">
            {words.completenessTitle}
          </h2>
          {missing.length > 0 ? (
            <>
              <p className="font-semibold">{words.missingTitle}</p>
              <ul className="list-disc pl-5">
                {missing.map((name) => (
                  <li key={name}>{missingWords[name] ?? name}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="flex items-center gap-2 font-semibold">
              <Icon name="check" className="size-4" />
              {words.complete}
            </p>
          )}
          <p className="text-ink-soft">{words.submitLater}</p>
        </section>
      )}

      {open && (
        <section aria-labelledby="medias" className="card flex flex-col gap-5 p-5 sm:p-6">
          <div className="flex flex-col gap-1">
            <h2 id="medias" className="text-lg font-bold">
              {words.mediaTitle}
            </h2>
            <p className="text-sm text-ink-soft">{editable ? words.mediaIntro : words.readOnlyNote}</p>
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="font-bold">{words.photosTitle}</h3>
            {photos.length === 0 ? (
              <p className="text-sm text-ink-soft">{words.noMedia}</p>
            ) : (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {photos.map((photo, index) => (
                  <li key={photo.id} className="flex flex-col gap-2">
                    {/* A private file of the seller: served by /api/files with the session, not by the image optimiser. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/files/${photo.fileId}`}
                      alt={photo.file.originalName ?? fill(t.vehicle.photoAlt, { n: index + 1, count: photos.length })}
                      className="aspect-[4/3] w-full rounded-xl border border-line object-cover"
                      loading="lazy"
                    />
                    {index === 0 && (
                      <span className="self-start">
                        <Badge tone="blue">{words.cover}</Badge>
                      </span>
                    )}
                    {editable && (
                      <MediaActions
                        makeCover={index > 0 ? makeCoverAction.bind(null, workspace.reference, photo.id) : undefined}
                        remove={removeMediaAction.bind(null, workspace.reference, photo.id)}
                        words={mediaWords}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="font-bold">{words.reportsTitle}</h3>
            {reports.length === 0 ? (
              <p className="text-sm text-ink-soft">{words.noReports}</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {reports.map((report) => (
                  <li key={report.id} className="flex flex-wrap items-center gap-x-4">
                    <a href={`/api/files/${report.fileId}`} className="text-link inline-flex min-h-11 items-center gap-2" target="_blank" rel="noopener">
                      <Icon name="file" className="size-4" />
                      {report.file.originalName ?? words.mediaKinds.INSPECTION_REPORT}
                    </a>
                    {editable && <MediaActions remove={removeMediaAction.bind(null, workspace.reference, report.id)} words={mediaWords} />}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {editable && (
            <MediaUploadForm
              action={addMediaAction.bind(null, workspace.reference)}
              words={{ kind: words.mediaKind, kinds: words.mediaKinds, file: words.mediaFile, add: words.addMedia, pending: t.common.pending, errorPrefix: t.common.errorPrefix }}
            />
          )}
        </section>
      )}

      {editable ? (
        <section className="card p-5 sm:p-6">
          <ListingForm
            action={updateListingAction.bind(null, listing.reference)}
            values={values}
            attributes={listing.attributes}
            categoryLocked={listing.published}
            {...form}
          />
        </section>
      ) : (
        !allowed && <p className="card p-6 text-sm">{words.notAllowed}</p>
      )}
    </AccountShell>
  );
}
