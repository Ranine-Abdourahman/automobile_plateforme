import type { Metadata } from "next";
import Link from "next/link";
import { changePasswordAction, signOutElsewhereAction } from "@/app/_auth/actions";
import { homeOfPrincipal, requireVerifiedAccount } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel, type Space } from "@/app/_ui/account-shell";
import { ActionForm, type FormField } from "@/app/_ui/action-form";
import { Icon } from "@/app/_ui/icons";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.security.title };
}

export default async function SecurityPage() {
  const principal = await requireVerifiedAccount();
  const { t } = await getI18n();
  const words = t.security;
  const formWords = { errorPrefix: t.common.errorPrefix, pending: t.common.pending };
  const space: Space = principal.kind === "admin" ? "admin" : principal.kind === "seller" ? "seller" : "customer";

  const passwordFields: FormField[] = [
    { name: "currentPassword", label: words.currentPassword, type: "password", autoComplete: "current-password" },
    { name: "newPassword", label: words.newPassword, type: "password", autoComplete: "new-password", hint: words.newPasswordHint },
    { name: "confirmation", label: words.confirmNewPassword, type: "password", autoComplete: "new-password" },
  ];

  return (
    <AccountShell space={space} active="security" title={words.title}>
      <p>
        <Link href={homeOfPrincipal(principal)} className="text-link inline-flex items-center gap-1.5 text-sm">
          <Icon name="arrow-left" className="size-4" />
          {words.backToSpace}
        </Link>
      </p>

      <Panel id="mot-de-passe" title={words.changePassword}>
        <p className="text-sm text-ink-soft">{words.changePasswordNote}</p>
        <div className="max-w-md">
          <ActionForm action={changePasswordAction} fields={passwordFields} submitLabel={words.changePasswordSubmit} words={formWords} />
        </div>
      </Panel>

      <Panel id="sessions" title={words.otherDevices}>
        <p className="text-sm text-ink-soft">{words.otherDevicesNote}</p>
        <ActionForm action={signOutElsewhereAction} fields={[]} submitLabel={words.closeOtherSessions} words={formWords} />
      </Panel>
    </AccountShell>
  );
}
