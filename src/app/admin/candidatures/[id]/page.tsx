import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { fill, getI18n } from "@/app/_i18n/locale";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { languageOf } from "@/core/i18n/language";
import { formatDateTime } from "@/core/time/display-time";
import type { SellerApplicationStatus } from "@/generated/prisma/client";
import { NOTE_CHANNELS, availableReviewActions, getApplicationReview, invitationActions, readOnboardingSettings } from "@/modules/admissions";
import { applicationTone } from "../status-tone";
import { addNoteAction, invitationAction, reviewAction } from "./actions";
import { NoteForm, ReviewActionForm } from "./forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.review.listTitle };
}

async function load(id: string) {
  const principal = await requireAdministrator();
  try {
    return await getApplicationReview(principal, id);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { application, history, emails } = await load(id);
  const { locale, t } = await getI18n();
  const words = t.admin.review;
  const statusLabel = (status: string) => t.admin.applicationStatus[status as SellerApplicationStatus] ?? status;
  const common = { errorPrefix: t.common.errorPrefix, pending: t.common.pending, cancel: t.form.cancel };
  const actions = availableReviewActions(application.status);
  const invitation = invitationActions(application);
  const settings = await readOnboardingSettings();
  const now = new Date();
  const emailLabel = (type: string) => (words.emailTypes as Record<string, string>)[type] ?? type;

  return (
    <AccountShell space="admin" active="applications" title={application.companyName}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/candidatures" className="text-link text-sm">
          {words.back}
        </Link>
        <Badge tone={applicationTone(application.status)}>{statusLabel(application.status)}</Badge>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <Panel id="demande" title={words.request}>
          <dl className="grid gap-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
            <dt className="font-semibold text-ink-soft">{words.email}</dt>
            <dd className="break-all">
              <a href={`mailto:${application.email}`} className="text-link">
                {application.email}
              </a>
            </dd>
            <dt className="font-semibold text-ink-soft">{words.phone}</dt>
            <dd>
              <a href={`tel:${application.phone}`} className="text-link">
                {application.phone}
              </a>
            </dd>
            <dt className="font-semibold text-ink-soft">{words.receivedOn}</dt>
            <dd>{formatDateTime(application.createdAt, locale)}</dd>
            <dt className="font-semibold text-ink-soft">{words.language}</dt>
            <dd>{words.languages[languageOf(application.locale)]}</dd>
            {application.decidedAt && (
              <>
                <dt className="font-semibold text-ink-soft">{words.decision}</dt>
                <dd>
                  <span className="block">{application.decisionReason}</span>
                  <span className="block text-ink-soft">
                    {fill(words.decidedBy, { name: application.decidedBy?.fullName ?? "—", date: formatDateTime(application.decidedAt, locale) })}
                  </span>
                </dd>
              </>
            )}
          </dl>
        </Panel>

        <Panel id="actions" title={words.actions}>
          {invitation.accept &&
            (settings ? (
              <ReviewActionForm
                action={invitationAction.bind(null, application.id)}
                reviewAction="accept"
                expected={application.status}
                title={words.accept}
                note={words.acceptNote}
                submitLabel={words.accept}
                confirm={{ title: words.acceptConfirmTitle, body: words.acceptConfirmBody, confirmLabel: words.acceptConfirm }}
                words={common}
              />
            ) : (
              <p role="note" className="flex items-start gap-2 rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
                <Icon name="alert" className="mt-0.5 size-4" />
                {words.settingsMissing}
              </p>
            ))}
          {actions.length === 0 ? (
            <p className="text-sm text-ink-soft">{words.noActions}</p>
          ) : (
            <div className="flex flex-col gap-3">
              {actions.includes("start_review") && (
                <ReviewActionForm
                  action={reviewAction.bind(null, application.id)}
                  reviewAction="start_review"
                  expected={application.status}
                  title={words.startReview}
                  note={words.startReviewNote}
                  submitLabel={words.startReview}
                  words={common}
                />
              )}
              {actions.includes("request_information") && (
                <ReviewActionForm
                  action={reviewAction.bind(null, application.id)}
                  reviewAction="request_information"
                  expected={application.status}
                  title={words.requestInfo}
                  textLabel={words.requestInfoLabel}
                  submitLabel={words.requestInfoSubmit}
                  words={common}
                />
              )}
              {actions.includes("reject") && (
                <ReviewActionForm
                  action={reviewAction.bind(null, application.id)}
                  reviewAction="reject"
                  expected={application.status}
                  title={words.reject}
                  textLabel={words.rejectLabel}
                  submitLabel={words.rejectSubmit}
                  tone="secondary"
                  confirm={{ title: words.rejectConfirmTitle, body: words.rejectConfirmBody, confirmLabel: words.rejectConfirm }}
                  words={common}
                />
              )}
            </div>
          )}
        </Panel>
      </div>

      <Panel id="invitations" title={words.invitations}>
        {application.company && (
          <p className="text-sm font-semibold">
            {fill(words.companyStatus, { status: t.seller.status[application.company.status].label })}
          </p>
        )}
        {application.invitations.length === 0 ? (
          <p className="text-sm text-ink-soft">{words.noInvitations}</p>
        ) : (
          <ul className="flex flex-col gap-3 text-sm">
            {application.invitations.map((item) => {
              const shown = item.status === "SENT" && item.expiresAt <= now ? "EXPIRED" : item.status;
              return (
                <li key={item.id} className="flex flex-col gap-1 rounded-xl border border-line p-3">
                  <span>
                    <Badge tone={shown === "SENT" ? "blue" : shown === "CONSUMED" ? "navy" : "neutral"}>{words.invitationStatus[shown]}</Badge>
                  </span>
                  <span className="text-ink-soft">
                    {fill(words.invitationLine, {
                      created: formatDateTime(item.createdAt, locale),
                      name: item.createdBy.fullName,
                      expires: formatDateTime(item.expiresAt, locale),
                    })}
                  </span>
                  {item.consumedAt && <span>{fill(words.invitationUsed, { date: formatDateTime(item.consumedAt, locale) })}</span>}
                  {item.revokedAt && <span>{fill(words.invitationRevoked, { date: formatDateTime(item.revokedAt, locale) })}</span>}
                </li>
              );
            })}
          </ul>
        )}
        {(invitation.resend || invitation.revoke) && (
          <div className="grid gap-3 md:grid-cols-2">
            {invitation.resend &&
              (settings ? (
                <ReviewActionForm
                  action={invitationAction.bind(null, application.id)}
                  reviewAction="resend"
                  expected={application.status}
                  title={words.resend}
                  note={words.resendNote}
                  submitLabel={words.resend}
                  confirm={{ title: words.resendConfirmTitle, body: words.resendConfirmBody, confirmLabel: words.resendConfirm }}
                  words={common}
                />
              ) : (
                <p role="note" className="text-sm font-semibold">
                  {words.settingsMissing}
                </p>
              ))}
            {invitation.revoke && (
              <ReviewActionForm
                action={invitationAction.bind(null, application.id)}
                reviewAction="revoke"
                expected={application.status}
                title={words.revoke}
                submitLabel={words.revoke}
                tone="secondary"
                confirm={{ title: words.revokeConfirmTitle, body: words.revokeConfirmBody, confirmLabel: words.revokeConfirm }}
                words={common}
              />
            )}
          </div>
        )}
      </Panel>

      <Panel id="notes" title={words.notes}>
        <p className="flex items-start gap-2 rounded-xl border border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
          <Icon name="lock" className="mt-0.5 size-4" />
          {words.notesWarning}
        </p>
        <NoteForm
          action={addNoteAction.bind(null, application.id)}
          channels={NOTE_CHANNELS.map((value) => ({ value, label: words.channels[value] }))}
          words={{ ...common, channel: words.noteChannel, body: words.noteBody, submit: words.noteSubmit, choose: t.form.choose }}
        />
        {application.notes.length === 0 ? (
          <p className="text-sm text-ink-soft">{words.noNotes}</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {application.notes.map((note) => (
              <li key={note.id} className="rounded-xl border border-line bg-surface-muted p-3">
                <p className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                  <Badge>{words.channels[note.channel]}</Badge>
                  {fill(words.noteBy, { name: note.author.fullName, date: formatDateTime(note.createdAt, locale) })}
                </p>
                <p className="mt-2 whitespace-pre-line text-sm">{note.body}</p>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <Panel id="historique" title={words.history}>
          <ol className="flex flex-col gap-3 text-sm">
            {history.map((step) => (
              <li key={step.id} className="border-l-2 border-line pl-3">
                <p className="font-semibold">
                  {step.fromStatus ? `${statusLabel(step.fromStatus)} → ${statusLabel(step.toStatus)}` : words.historyStart}
                </p>
                <p className="text-ink-soft">
                  {formatDateTime(step.createdAt, locale)} · {step.actor ? fill(words.historyBy, { name: step.actor.fullName }) : words.historyPublic}
                </p>
                {step.reason && <p className="mt-1 whitespace-pre-line">{step.reason}</p>}
              </li>
            ))}
          </ol>
        </Panel>

        <Panel id="emails" title={words.emails}>
          {emails.length === 0 ? (
            <p className="text-sm text-ink-soft">{words.emailsEmpty}</p>
          ) : (
            <ul className="flex flex-col gap-3 text-sm">
              {emails.map((email, index) => (
                <li key={`${email.type}-${index}`} className="flex flex-col gap-1 rounded-xl border border-line p-3">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{emailLabel(email.type)}</span>
                    <Badge tone={email.status === "DONE" ? "blue" : email.status === "FAILED" ? "orange" : "neutral"}>
                      {words.emailStatus[email.status]}
                    </Badge>
                  </span>
                  <span className="text-ink-soft">
                    {formatDateTime(email.processedAt ?? email.createdAt, locale)}
                    {email.attempts > 0 && ` · ${fill(words.emailAttempts, { count: email.attempts })}`}
                  </span>
                  {email.lastError && <span>{fill(words.emailError, { error: translateServerMessage(email.lastError, locale) })}</span>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </AccountShell>
  );
}
