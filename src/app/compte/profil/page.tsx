import type { Metadata } from "next";
import { requireCustomer } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { getCustomerAccount } from "@/modules/customers";
import { updateProfileAction } from "../actions";
import { ProfileForm } from "./profile-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.profile.title };
}

/** The profile of the customer (CLI-05). An order keeps its own copy of these details. */
export default async function CustomerProfilePage() {
  const principal = await requireCustomer();
  const { t } = await getI18n();
  const account = await getCustomerAccount(principal);
  const profile = account.customerProfile;
  const values: Record<string, string> = {
    fullName: account.fullName,
    phone: account.phone ?? "",
    billingName: profile?.billingName ?? "",
    billingAddress: profile?.billingAddress ?? "",
    billingCity: profile?.billingCity ?? "",
    billingCountryCode: profile?.billingCountryCode ?? "",
    deliveryAddress: profile?.deliveryAddress ?? "",
    deliveryCity: profile?.deliveryCity ?? "",
    deliveryCountryCode: profile?.deliveryCountryCode ?? "",
  };

  return (
    <AccountShell space="customer" active="profile" title={t.profile.title} lead={t.profile.lead}>
      <section className="card p-5 sm:p-6">
        <ProfileForm
          action={updateProfileAction}
          values={values}
          email={account.email}
          countries={Object.entries(t.dossier.countries).map(([value, label]) => ({ value, label }))}
          words={{
            ...t.profile,
            phoneHint: t.signup.phoneHint,
            choose: t.form.choose,
            optional: t.form.optional,
            pending: t.common.pending,
            errorPrefix: t.common.errorPrefix,
          }}
        />
      </section>
    </AccountShell>
  );
}
