import type { Metadata } from "next";
import Link from "next/link";
import { getI18n } from "@/app/_i18n/locale";
import { Icon } from "@/app/_ui/icons";
import { getEnv } from "@/core/config/env";
import { createMailTransport } from "@/core/mail/mail-transport";
import { inspectInvitation } from "@/modules/admissions";
import { requestCodeAction, verifyCodeAction } from "./actions";
import { CodeForm } from "./code-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  // The address carries a personal token: never indexed, never sent as referrer to another site.
  return { title: t.onboarding.title, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/**
 * The page of an invitation link (lots 07 and 08). An unknown, expired,
 * revoked or used link gets the same page: it tells nothing about the
 * application. A valid one asks for the address of the application, then for
 * the code sent to it.
 */
export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t } = await getI18n();
  const words = t.onboarding;
  const invitation = await inspectInvitation(token);

  return (
    <section className="page-width flex justify-center py-12 sm:py-16">
      <div className="card flex w-full max-w-xl flex-col gap-6 p-6 shadow-card sm:p-8">
        {!invitation.valid ? (
          <>
            <span className="flex size-12 items-center justify-center rounded-full bg-brand-orange-tint">
              <Icon name="alert" className="size-6" />
            </span>
            <h1 className="text-3xl font-bold">{words.invalidTitle}</h1>
            <p className="leading-relaxed text-ink-soft">{words.invalidBody}</p>
            <Link href="/contact" className="btn btn-primary self-start">
              {words.contactUs}
            </Link>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <p className="eyebrow text-brand-blue-ink">{words.company} · {invitation.companyName}</p>
              <h1 className="text-3xl font-bold">{words.title}</h1>
              <p className="leading-relaxed text-ink-soft">{words.lead}</p>
            </div>
            {!createMailTransport(getEnv()).configured && (
              <p className="flex items-start gap-2 rounded-xl border border-line bg-surface-muted p-3 text-sm">
                <Icon name="alert" className="mt-0.5 size-4" />
                {words.mailDisabled}
              </p>
            )}
            <CodeForm
              requestCode={requestCodeAction.bind(null, token)}
              verifyCode={verifyCodeAction.bind(null, token)}
              words={{
                stepEmail: words.stepEmail,
                stepCode: words.stepCode,
                emailLabel: words.emailLabel,
                emailHint: words.emailHint,
                sendCode: words.sendCode,
                codeLabel: words.codeLabel,
                verify: words.verify,
                resendCode: words.resendCode,
                changeEmail: words.changeEmail,
                stepsLabel: t.form.stepsLabel,
                errorPrefix: t.common.errorPrefix,
                pending: t.common.pending,
              }}
            />
          </>
        )}
      </div>
    </section>
  );
}
