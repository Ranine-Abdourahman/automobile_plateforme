import { fill, getI18n, pickLabel } from "@/app/_i18n/locale";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import { getDossier } from "@/modules/admissions";
import { listActiveCategories } from "@/modules/catalog";
import type { Principal } from "@/modules/identity";
import { createAccessAction, removeDocumentAction, saveDossierAction, submitDossierAction, uploadDocumentAction } from "./actions";
import { AccessForm, DocumentUploadForm, DossierForm, RemoveDocumentButton, SubmitDossierForm } from "./forms";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="card flex flex-col gap-4 p-5 sm:p-6">
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * The seller file (lot 09), the same for the restricted registration session
 * and for the seller account: access, company, contact, activity, payout
 * details, documents, submission. Read-only once submitted.
 */
export async function DossierView({ principal }: { principal: Principal }) {
  const { locale, t } = await getI18n();
  const words = t.dossier;
  const [file, categories] = await Promise.all([getDossier(principal), listActiveCategories()]);
  const common = { errorPrefix: t.common.errorPrefix, pending: t.common.pending, cancel: t.form.cancel, optional: t.form.optional, choose: t.form.choose };
  const status = t.seller.status[file.status];

  const values: Record<string, string> = {
    legalName: file.legalName,
    tradeName: file.tradeName ?? "",
    countryCode: file.countryCode ?? "",
    city: file.city ?? "",
    address: file.address ?? "",
    representativeName: file.representativeName ?? "",
    representativeTitle: file.representativeTitle ?? "",
    phone: file.phone ?? "",
    activityDescription: file.activityDescription ?? "",
    accountHolderName: file.payout?.accountHolderName ?? "",
    institutionName: file.payout?.institutionName ?? "",
    accountIdentifier: file.payout?.accountIdentifier ?? "",
    additionalDetails: file.payout?.additionalDetails ?? "",
  };
  const missingWords = words.missing as Record<string, string>;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-4">
        <span className="text-sm font-semibold text-ink-soft">{t.onboarding.status}</span>
        <Badge tone={file.status === "ACTIVE" ? "navy" : "orange"}>{status.label}</Badge>
        <span className="w-full text-sm">{status.explanation}</span>
      </div>

      {file.changesRequested && (
        <section className="flex flex-col gap-2 rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-4">
          <h2 className="flex items-center gap-2 font-bold">
            <Icon name="alert" className="size-4" />
            {words.changesTitle}
          </h2>
          <p className="whitespace-pre-line text-sm">{file.changesRequested.reason}</p>
        </section>
      )}

      <Section id="acces" title={words.accessTitle}>
        {file.hasAccount ? (
          <p className="flex items-start gap-2 text-sm font-semibold">
            <Icon name="check" className="mt-0.5 size-4" />
            {fill(words.accessDone, { email: file.contactEmail })}
          </p>
        ) : file.editable && principal.kind === "seller_onboarding" ? (
          <AccessForm
            action={createAccessAction}
            words={{
              ...common,
              title: words.accessTitle,
              intro: words.accessIntro,
              fullName: words.fullName,
              password: words.password,
              passwordHint: words.passwordHint,
              confirmation: words.confirmation,
              submit: words.createAccess,
            }}
          />
        ) : null}
      </Section>

      <Section id="dossier" title={t.seller.nav.dossier}>
        <DossierForm
          action={saveDossierAction}
          values={values}
          categoryIds={file.categoryIds}
          categories={categories.map((category) => ({ id: category.id, label: pickLabel(category.labels, locale, category.code) }))}
          countries={Object.entries(words.countries).map(([value, label]) => ({ value, label }))}
          verifiedEmail={file.contactEmail}
          readOnly={!file.editable}
          words={{
            ...common,
            sections: { company: words.companyTitle, contact: words.contactTitle, activity: words.activityTitle, payout: words.payoutTitle },
            payoutIntro: words.payoutIntro,
            payoutValidated: file.payout?.status === "VALIDATED" ? words.payoutValidated : undefined,
            labels: {
              legalName: words.legalName,
              tradeName: words.tradeName,
              country: words.country,
              city: words.city,
              address: words.address,
              representativeName: words.representativeName,
              representativeTitle: words.representativeTitle,
              phone: words.phone,
              verifiedEmail: words.verifiedEmail,
              activityDescription: words.activityDescription,
              accountHolderName: words.accountHolderName,
              institutionName: words.institutionName,
              accountIdentifier: words.accountIdentifier,
              additionalDetails: words.additionalDetails,
            },
            phoneHint: words.phoneHint,
            categories: words.categories,
            save: words.save,
          }}
        />
      </Section>

      <Section id="pieces" title={words.documentsTitle}>
        <p className="text-sm text-ink-soft">{words.documentsIntro}</p>
        {file.documents.length === 0 ? (
          <p className="text-sm">{words.noDocuments}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {file.documents.map((document) => (
              <li key={document.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm">
                <span className="flex flex-col">
                  <span className="font-semibold">{words.documentKinds[document.kind]}</span>
                  <span className="text-ink-soft">
                    {document.name} · {formatDateTime(document.createdAt, locale)}
                  </span>
                </span>
                {file.editable && (
                  <RemoveDocumentButton
                    action={removeDocumentAction.bind(null, document.id)}
                    words={{ remove: words.remove, title: words.removeConfirmTitle, body: words.removeConfirmBody, cancel: t.form.cancel }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {file.editable && (
          <DocumentUploadForm
            action={uploadDocumentAction}
            words={{ ...common, kind: words.documentKind, file: words.documentFile, upload: words.upload, kinds: words.documentKinds }}
          />
        )}
      </Section>

      {file.editable && (
        <Section id="soumettre" title={words.submitTitle}>
          {file.missing.length > 0 ? (
            <div className="flex flex-col gap-2 text-sm">
              <p className="font-semibold">{words.missingIntro}</p>
              <ul className="list-disc pl-5">
                {file.missing.map((name) => (
                  <li key={name}>{missingWords[name] ?? name}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Icon name="check" className="size-4" />
              {words.readyToSubmit}
            </p>
          )}
          <SubmitDossierForm
            action={submitDossierAction}
            disabled={file.missing.length > 0}
            words={{
              submit: words.submit,
              title: words.submitConfirmTitle,
              body: words.submitConfirmBody,
              confirm: words.submitConfirm,
              cancel: t.form.cancel,
              pending: t.common.pending,
              errorPrefix: t.common.errorPrefix,
            }}
          />
          {principal.kind === "seller_onboarding" && file.hasAccount && <p className="text-sm text-ink-soft">{words.signInToResume}</p>}
        </Section>
      )}
    </div>
  );
}
