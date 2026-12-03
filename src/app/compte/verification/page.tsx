import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireCustomer } from "@/app/_auth/session";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { ActionButton } from "@/app/_ui/action-button";
import { ActionForm } from "@/app/_ui/action-form";
import { formatDateTime } from "@/core/time/display-time";
import { getCustomerAccount } from "@/modules/customers";
import { resendCodeAction, verifyEmailAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.signup.codeTitle };
}

/** The code that proves the address of a new customer (lot 13, CLI-05). */
export default async function EmailVerificationPage() {
  const principal = await requireCustomer();
  const { locale, t } = await getI18n();
  const account = await getCustomerAccount(principal);
  if (account.emailVerifiedAt) redirect("/compte");
  const words = t.signup;

  return (
    <AccountShell space="customer" active="overview" title={words.codeTitle}>
      <section className="card flex max-w-xl flex-col gap-5 p-5 sm:p-6">
        <p>{fill(words.codeLead, { email: account.email, date: account.lastCode ? formatDateTime(account.lastCode.expiresAt, locale) : "—" })}</p>
        <ActionForm
          action={verifyEmailAction}
          fields={[{ name: "code", label: words.code, type: "text", autoComplete: "one-time-code", inputMode: "numeric" }]}
          submitLabel={words.codeSubmit}
          words={{ errorPrefix: t.common.errorPrefix, pending: t.common.pending }}
        />
        <ActionButton action={resendCodeAction} label={words.resend} words={{ pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix }} />
      </section>
    </AccountShell>
  );
}
