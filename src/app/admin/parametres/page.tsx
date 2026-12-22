import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { fill, getI18n, pickLabel } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { FieldsForm, type FormField } from "@/app/_ui/fields-form";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import { type SettingsSection, getSettingsOverview } from "@/modules/operations";
import { identityAction, onboardingAction, orderHoldAction, paymentMethodAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.operations.settings.title };
}

const textOf = (value: unknown) => (typeof value === "string" ? value : "");

/**
 * Settings of the platform (lot 23), in one place: brand and contact details,
 * seller invitation, hold of an order, payment methods, and the reference
 * data managed elsewhere. Every change asks for a reason and is audited; no
 * secret is shown.
 */
export default async function SettingsPage() {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.operations.settings;
  const ops = t.operations;
  const overview = await getSettingsOverview(principal);
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const reason: FormField = { name: "reason", label: ops.reason, hint: ops.reasonHint, kind: "textarea", maxLength: 2000 };
  const lastChange = (section: SettingsSection) => {
    const change = overview.lastChanges[section];
    if (!change) return null;
    return (
      <p className="text-xs text-ink-soft">
        {fill(ops.lastChange, { date: formatDateTime(change.at, locale), author: change.author ?? ops.journal.platform })}
        {change.reason ? ` ${ops.reason} : ${change.reason}` : ""}
      </p>
    );
  };
  const bounds = (pair: readonly [number, number]) => fill(words.bounds, { min: String(pair[0]), max: String(pair[1]) });
  const value = (number: number | null | undefined) => (number === null || number === undefined ? "" : String(number));
  const methodFields = (method?: { labels: unknown; instructions: unknown; isActive: boolean }): FormField[] => {
    const instructions = (method?.instructions ?? {}) as Record<string, unknown>;
    const labels = (method?.labels ?? {}) as Record<string, unknown>;
    return [
      ...(method ? [] : [{ name: "code", label: words.code, hint: words.codeHint, maxLength: 40 } satisfies FormField]),
      { name: "labelFr", label: words.labelFr, defaultValue: textOf(labels.fr), maxLength: 80 },
      { name: "labelEn", label: words.labelEn, defaultValue: textOf(labels.en), maxLength: 80 },
      { name: "labelZh", label: words.labelZh, hint: words.optionalZhHint, defaultValue: textOf(labels.zh), maxLength: 80 },
      { name: "instructionsFr", label: words.instructionsFr, hint: words.instructionsHint, kind: "textarea", defaultValue: textOf(instructions.fr), maxLength: 1000 },
      { name: "instructionsEn", label: words.instructionsEn, hint: words.instructionsHint, kind: "textarea", defaultValue: textOf(instructions.en), maxLength: 1000 },
      { name: "instructionsZh", label: words.instructionsZh, hint: words.optionalZhHint, kind: "textarea", defaultValue: textOf(instructions.zh), maxLength: 1000 },
      {
        name: "isActive",
        label: words.active,
        kind: "select",
        defaultValue: method && !method.isActive ? "no" : "yes",
        options: [
          { value: "yes", label: words.activeYes },
          { value: "no", label: words.activeNo },
        ],
      },
      reason,
    ];
  };

  return (
    <AccountShell space="admin" active="settings" title={words.title} lead={words.lead}>
      <p className="rounded-xl border border-brand-blue bg-brand-blue-tint p-3 text-sm font-semibold">{words.noSecret}</p>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel id="identite" title={words.identityTitle}>
          <p className="text-sm text-ink-soft">{words.identityLead}</p>
          {lastChange("identity")}
          <FieldsForm
            action={identityAction}
            fields={[
              { name: "brandName", label: words.brandName, hint: fill(words.brandHint, { fallback: overview.fallbackBrandName }), defaultValue: overview.identity.brandName ?? "", maxLength: 80 },
              { name: "contactEmail", label: words.contactEmail, defaultValue: overview.identity.contactEmail ?? "", maxLength: 320 },
              { name: "contactPhone", label: words.contactPhone, hint: words.contactPhoneHint, defaultValue: overview.identity.contactPhone ?? "", maxLength: 20 },
              { name: "contactAddress", label: words.contactAddress, kind: "textarea", defaultValue: overview.identity.contactAddress ?? "", maxLength: 300 },
              reason,
            ]}
            submitLabel={words.save}
            words={common}
          />
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel id="invitation" title={words.onboardingTitle}>
            <p className="text-sm text-ink-soft">{words.onboardingLead}</p>
            {!overview.onboarding && <Badge tone="orange">{ops.notSet}</Badge>}
            {lastChange("onboarding")}
            <FieldsForm
              action={onboardingAction}
              fields={[
                { name: "invitationHours", label: words.invitationHours, hint: bounds(overview.onboardingBounds.invitationHours), defaultValue: value(overview.onboarding?.invitationHours), maxLength: 4, width: "short" },
                { name: "codeMinutes", label: words.codeMinutes, hint: bounds(overview.onboardingBounds.codeMinutes), defaultValue: value(overview.onboarding?.codeMinutes), maxLength: 4, width: "short" },
                { name: "codeMaxAttempts", label: words.codeMaxAttempts, hint: bounds(overview.onboardingBounds.codeMaxAttempts), defaultValue: value(overview.onboarding?.codeMaxAttempts), maxLength: 4, width: "short" },
                {
                  name: "codeResendSeconds",
                  label: words.codeResendSeconds,
                  hint: bounds(overview.onboardingBounds.codeResendSeconds),
                  defaultValue: value(overview.onboarding?.codeResendSeconds),
                  maxLength: 4,
                  width: "short",
                },
                reason,
              ]}
              submitLabel={words.save}
              words={common}
            />
          </Panel>

          <Panel id="blocage" title={words.holdTitle}>
            <p className="text-sm text-ink-soft">{words.holdLead}</p>
            {overview.orderHold === null && <Badge tone="orange">{ops.notSet}</Badge>}
            {lastChange("orderHold")}
            <FieldsForm
              action={orderHoldAction}
              fields={[{ name: "hours", label: words.holdHours, hint: bounds(overview.orderHoldBounds), defaultValue: value(overview.orderHold), maxLength: 4, width: "short" }, reason]}
              submitLabel={words.save}
              words={common}
            />
          </Panel>
        </div>
      </div>

      <Panel id="paiement" title={words.paymentsTitle}>
        <p className="text-sm text-ink-soft">{words.paymentsLead}</p>
        {lastChange("payments")}
        {overview.paymentMethods.length === 0 && <p className="text-sm font-semibold">{words.paymentsEmpty}</p>}
        <ul className="flex flex-col gap-3">
          {overview.paymentMethods.map((method) => {
            const name = pickLabel(method.labels, locale, method.code);
            return (
              <li key={method.code} className="rounded-xl border border-line p-4">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                    <span className="font-semibold">{name}</span>
                    <code className="text-xs text-ink-soft">{method.code}</code>
                    {!method.isActive && <Badge tone="neutral">{words.inactive}</Badge>}
                    <span className="text-xs text-ink-soft">{fill(words.used, { count: String(method._count.payments) })}</span>
                    <span className="text-link text-sm">{fill(words.editMethod, { name })}</span>
                  </summary>
                  <div className="mt-4">
                    <FieldsForm action={paymentMethodAction.bind(null, method.code)} fields={methodFields(method)} submitLabel={words.save} words={common} />
                  </div>
                </details>
              </li>
            );
          })}
          <li className="rounded-xl border border-dashed border-line p-4">
            <details>
              <summary className="cursor-pointer font-semibold">{words.newMethod}</summary>
              <div className="mt-4">
                <FieldsForm action={paymentMethodAction.bind(null, null)} fields={methodFields()} submitLabel={words.save} words={common} />
              </div>
            </details>
          </li>
        </ul>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel id="commission" title={words.commissionTitle}>
          <p className="text-sm text-ink-soft">{words.commissionLead}</p>
          <Link href="/admin/commissions" className="text-link text-sm font-semibold">
            {words.commissionLink}
          </Link>
        </Panel>
        <Panel id="categories" title={words.categoriesTitle}>
          <p className="text-sm text-ink-soft">{words.categoriesLead}</p>
          <Link href="/admin/referentiels" className="text-link text-sm font-semibold">
            {words.categoriesLink}
          </Link>
        </Panel>
        <Panel id="devises" title={words.currenciesTitle}>
          <p className="text-sm text-ink-soft">{words.currenciesLead}</p>
          {overview.currencies.length === 0 ? (
            <p className="text-sm font-semibold">{words.currenciesEmpty}</p>
          ) : (
            <ul className="flex flex-wrap gap-2 text-sm">
              {overview.currencies.map((currency) => (
                <li key={currency.code} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
                  <span className="font-semibold">{currency.code}</span>
                  <span className="text-ink-soft">{fill(words.digits, { count: String(currency.minorUnitDigits) })}</span>
                  {!currency.isActive && <Badge tone="neutral">{words.inactive}</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel id="langues" title={words.languagesTitle}>
          <p className="text-sm text-ink-soft">{words.languagesLead}</p>
          <ul className="flex flex-wrap gap-2 text-sm">
            {overview.languages.map((language) => (
              <li key={language}>
                <Badge tone="blue">{t.common.languageNames[language]}</Badge>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel id="e-mails" title={words.mailsTitle}>
        <p className="text-sm text-ink-soft">{words.mailsLead}</p>
        {overview.mailTemplates.length === 0 ? (
          <p className="text-sm">{words.mailsEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {overview.mailTemplates.map((row) => (
              <li key={row.template}>
                {fill(words.mailsLine, { template: row.template, count: String(row.count), date: row.lastAt ? formatDateTime(row.lastAt, locale) : "—" })}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </AccountShell>
  );
}
