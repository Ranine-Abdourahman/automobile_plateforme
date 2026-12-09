import type { Metadata } from "next";
import { requireAdministrator } from "@/app/_auth/session";
import { NotificationCenter, type NotificationSearch } from "@/app/_commerce/notification-center";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.notifications.title };
}

/** The notification centre of the admin space (lot 21). Opening it marks nothing as read. */
export default async function NotificationsPage({ searchParams }: { searchParams: Promise<NotificationSearch> }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  return (
    <AccountShell space="admin" active="notifications" title={t.notifications.title} lead={t.notifications.lead}>
      <NotificationCenter principal={principal} space="admin" search={await searchParams} locale={locale} t={t} />
    </AccountShell>
  );
}
