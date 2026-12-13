import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { fill, getI18n, pickLabel } from "@/app/_i18n/locale";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime } from "@/core/time/display-time";
import type { SellerCompanyStatus } from "@/generated/prisma/client";
import { FieldsForm } from "@/app/_ui/fields-form";
import { getSellerFileReview, sellerFileDecisions, sellerStatusActions } from "@/modules/admissions";
import { ReviewActionForm } from "../../candidatures/[id]/forms";
import { decideAction, payoutDetailsAction, sellerStatusAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.sellerFiles.listTitle };
}

export default async function SellerFilePage({ params }: { params: Promise<{ id: string }> }) {
  const principal = await requireAdministrator();
  const { id } = await params;
  let review;
  try {
    review = await getSellerFileReview(principal, id);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const { company, history, emails } = review;
  const { locale, t } = await getI18n();
  const words = t.admin.sellerFiles;
  const dossier = t.dossier;
  const statusLabel = (status: string) => t.seller.status[status as SellerCompanyStatus]?.label ?? status;
  const decisions = sellerFileDecisions(company.status);
  const statusActions = sellerStatusActions(company.status);
  const ops = t.operations;
  // A change asked after activation waits for the team's check (lot 23); the file's own details are validated with the file.
  const pendingChange = statusActions.length > 0 ? company.payoutDetails.find((payout) => payout.status === "PENDING_VALIDATION") : undefined;
  const common = { errorPrefix: t.common.errorPrefix, pending: t.common.pending, cancel: t.form.cancel };
  const country = company.countryCode ? ((dossier.countries as Record<string, string>)[company.countryCode] ?? company.countryCode) : "—";
  const rows: [string, string | null][] = [
    [dossier.legalName, company.legalName],
    [dossier.tradeName, company.tradeName],
    [dossier.country, country],
    [dossier.city, company.city],
    [dossier.address, company.address],
    [dossier.representativeName, company.representativeName],
    [dossier.representativeTitle, company.representativeTitle],
    [dossier.phone, company.phone],
    [dossier.verifiedEmail, company.contactEmail],
    [dossier.activityDescription, company.activityDescription],
  ];
  const emailLabel = (type: string) => (words.emailTypes as Record<string, string>)[type] ?? type;

  return (
    <AccountShell space="admin" active="sellers" title={company.legalName}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/vendeurs" className="text-link text-sm">
          {words.back}
        </Link>
        <Badge tone={company.status === "PENDING_VALIDATION" ? "orange" : company.status === "ACTIVE" ? "navy" : "neutral"}>{statusLabel(company.status)}</Badge>
        <Link href={`/admin/candidatures/${company.applicationId}`} className="text-link text-sm">
          {t.admin.nav.applications}
        </Link>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Panel id="societe" title={words.companyTitle}>
          <dl className="grid gap-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="font-semibold text-ink-soft">{label}</dt>
                <dd className="whitespace-pre-line break-words">{value || "—"}</dd>
              </div>
            ))}
            <dt className="font-semibold text-ink-soft">{words.account}</dt>
            <dd>{company.members.length ? company.members.map((member) => `${member.fullName} (${member.email})`).join(", ") : words.noAccount}</dd>
          </dl>
        </Panel>

        <Panel id="decision" title={words.decisionTitle}>
          {decisions.length === 0 && statusActions.length > 0 ? (
            <div className="flex flex-col gap-3">
              <h3 className="font-bold">{ops.seller.statusTitle}</h3>
              <p className="text-sm text-ink-soft">{statusActions[0] === "suspend" ? ops.seller.suspendLead : ops.seller.reactivateLead}</p>
              <FieldsForm
                action={sellerStatusAction.bind(null, company.id, statusActions[0]!)}
                fields={[
                  {
                    name: "reason",
                    label: statusActions[0] === "suspend" ? ops.seller.suspendLabel : ops.seller.reactivateLabel,
                    hint: ops.reasonHint,
                    kind: "textarea",
                    maxLength: 2000,
                  },
                ]}
                submitLabel={statusActions[0] === "suspend" ? ops.seller.suspend : ops.seller.reactivate}
                confirm={
                  statusActions[0] === "suspend"
                    ? { title: ops.seller.suspendConfirmTitle, body: ops.seller.suspendConfirmBody, confirmLabel: ops.seller.suspend }
                    : undefined
                }
                words={common}
              />
            </div>
          ) : decisions.length === 0 ? (
            <p className="text-sm text-ink-soft">{words.noDecision}</p>
          ) : (
            <div className="flex flex-col gap-3">
              <ReviewActionForm
                action={decideAction.bind(null, company.id)}
                reviewAction="activate"
                expected={company.status}
                title={words.activate}
                note={words.activateNote}
                submitLabel={words.activate}
                confirm={{ title: words.activateConfirmTitle, body: words.activateConfirmBody, confirmLabel: words.activateConfirm }}
                words={common}
              />
              <ReviewActionForm
                action={decideAction.bind(null, company.id)}
                reviewAction="request_changes"
                expected={company.status}
                title={words.requestChanges}
                textLabel={words.requestChangesLabel}
                submitLabel={words.requestChanges}
                words={common}
              />
              <ReviewActionForm
                action={decideAction.bind(null, company.id)}
                reviewAction="reject"
                expected={company.status}
                title={words.reject}
                textLabel={words.rejectLabel}
                submitLabel={words.reject}
                tone="secondary"
                confirm={{ title: words.rejectConfirmTitle, body: words.rejectConfirmBody, confirmLabel: words.rejectConfirm }}
                words={common}
              />
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel id="categories" title={words.categoriesTitle}>
          <ul className="flex flex-wrap gap-2">
            {company.declaredCategories.map(({ category }) => (
              <li key={category.code}>
                <Badge tone="blue">{pickLabel(category.labels, locale, category.code)}</Badge>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel id="reversement" title={words.payoutTitle}>
          {company.payoutDetails.length === 0 ? (
            <p className="text-sm text-ink-soft">{words.noPayout}</p>
          ) : (
            <ul className="flex flex-col gap-3 text-sm">
              {company.payoutDetails.map((payout) => (
                <li key={payout.id} className="flex flex-col gap-1 rounded-xl border border-line p-3">
                  <Badge tone={payout.status === "VALIDATED" ? "navy" : "orange"}>{words.payoutStatus[payout.status as "VALIDATED"]}</Badge>
                  <span className="font-semibold">{payout.accountHolderName}</span>
                  <span>
                    {payout.institutionName} · {payout.accountIdentifier}
                  </span>
                  {payout.additionalDetails && <span className="text-ink-soft">{payout.additionalDetails}</span>}
                </li>
              ))}
            </ul>
          )}
          {pendingChange && (
            <section className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
              <h3 className="font-bold">{ops.seller.payoutChangeTitle}</h3>
              <p className="text-sm text-ink-soft">{ops.seller.payoutChangeLead}</p>
              <FieldsForm
                action={payoutDetailsAction.bind(null, company.id, pendingChange.id)}
                fields={[
                  {
                    name: "decision",
                    label: ops.seller.decision,
                    kind: "select",
                    options: [
                      { value: "validate", label: ops.seller.validate },
                      { value: "reject", label: ops.seller.reject },
                    ],
                  },
                  { name: "reason", label: ops.reason, hint: ops.reasonHint, kind: "textarea", maxLength: 2000 },
                ]}
                submitLabel={ops.seller.decide}
                words={common}
              />
            </section>
          )}
        </Panel>

        <Panel id="pieces" title={words.documentsTitle}>
          <ul className="flex flex-col gap-2 text-sm">
            {company.dossierDocuments.map((document) => (
              <li key={document.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 ${document.removedAt ? "opacity-70" : ""}`}>
                <span className="flex flex-col">
                  <span className="font-semibold">{dossier.documentKinds[document.kind]}</span>
                  <span className="text-ink-soft">
                    {document.storedFile.originalName ?? "document"}
                    {document.removedAt ? ` · ${fill(words.documentRemoved, { date: formatDateTime(document.removedAt, locale) })}` : ""}
                  </span>
                </span>
                <a href={`/api/files/${document.storedFile.id}`} target="_blank" rel="noopener noreferrer" className="text-link inline-flex items-center gap-1">
                  <Icon name="file" className="size-4" />
                  {words.open}
                </a>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel id="historique" title={t.admin.review.history}>
          <ol className="flex flex-col gap-3 text-sm">
            {history.map((step) => (
              <li key={step.id} className="border-l-2 border-line pl-3">
                <p className="font-semibold">{step.fromStatus ? `${statusLabel(step.fromStatus)} → ${statusLabel(step.toStatus)}` : statusLabel(step.toStatus)}</p>
                <p className="text-ink-soft">
                  {formatDateTime(step.createdAt, locale)}
                  {step.actor ? ` · ${fill(t.admin.review.historyBy, { name: step.actor.fullName })}` : ""}
                </p>
                {step.reason && <p className="mt-1 whitespace-pre-line">{step.reason}</p>}
              </li>
            ))}
          </ol>
        </Panel>
        <Panel id="emails" title={t.admin.review.emails}>
          {emails.length === 0 ? (
            <p className="text-sm text-ink-soft">{t.admin.review.emailsEmpty}</p>
          ) : (
            <ul className="flex flex-col gap-3 text-sm">
              {emails.map((email, index) => (
                <li key={`${email.type}-${index}`} className="flex flex-col gap-1 rounded-xl border border-line p-3">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{emailLabel(email.type)}</span>
                    <Badge tone={email.status === "DONE" ? "blue" : email.status === "FAILED" ? "orange" : "neutral"}>{t.admin.review.emailStatus[email.status]}</Badge>
                  </span>
                  {email.lastError && <span>{fill(t.admin.review.emailError, { error: translateServerMessage(email.lastError, locale) })}</span>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </AccountShell>
  );
}
