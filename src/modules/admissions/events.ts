import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope, OutboxHandlers } from "@/core/events/outbox";
import type { MailMessage, MailTransport } from "@/core/mail/mail-transport";

/**
 * Business events of the admissions, and what happens after each one commits.
 * Delivery is at least once: every handler can run again without harm.
 */
export const APPLICATION_EVENTS = {
  /** A company applied: acknowledgement to the applicant, notification to the administrators. */
  received: "admissions.application.received",
  /** An administrator asks the applicant for more information: the request is e-mailed. */
  infoRequested: "admissions.application.info_requested",
  /** An administrator rejected the application: the decision and its reason are e-mailed. */
  rejected: "admissions.application.rejected",
} as const;

export type ApplicantLocale = "fr" | "en";
export const DEFAULT_APPLICANT_LOCALE: ApplicantLocale = "fr";

/** In-app notification type for the administrators; its text is written by the interface in the reader's language. */
export const NOTIFICATION_APPLICATION_RECEIVED = "admissions.application.received";

/** The exact sentence of the specification (VEN-04), and its English version. */
export const APPLICATION_RECEIVED_MESSAGE: Record<ApplicantLocale, string> = {
  fr: "Votre demande a bien été reçue. Notre équipe vous contactera afin d’étudier votre candidature.",
  en: "Your request has been received. Our team will contact you to review your application.",
};

const localeOf = (value: string | null): ApplicantLocale => (value === "en" ? "en" : DEFAULT_APPLICANT_LOCALE);

/** E-mails to the applicant. Internal notes never appear in them: only what the administrator wrote for the applicant. */
export function applicantMessage(
  kind: "received" | "infoRequested" | "rejected",
  application: { companyName: string; locale: string | null },
  text?: string,
): Omit<MailMessage, "to"> {
  const locale = localeOf(application.locale);
  if (locale === "en") {
    const hello = `Hello,\n\nThis message concerns the application of ${application.companyName} to sell on our platform.\n\n`;
    if (kind === "received") return { subject: "We received your application", text: `${hello}${APPLICATION_RECEIVED_MESSAGE.en}` };
    if (kind === "infoRequested") {
      return {
        subject: "Your application: more information needed",
        text: `${hello}To continue the review, our team needs the following:\n\n${text ?? ""}\n\nYou can reply to our team by e-mail or by phone.`,
      };
    }
    return {
      subject: "Your application was not accepted",
      text: `${hello}After review, our team cannot accept your application.\n\nReason: ${text ?? ""}\n\nYou may apply again later.`,
    };
  }
  const bonjour = `Bonjour,\n\nCe message concerne la candidature de ${application.companyName} pour vendre sur notre plateforme.\n\n`;
  if (kind === "received") return { subject: "Nous avons bien reçu votre demande", text: `${bonjour}${APPLICATION_RECEIVED_MESSAGE.fr}` };
  if (kind === "infoRequested") {
    return {
      subject: "Votre candidature : informations complémentaires",
      text: `${bonjour}Pour poursuivre l’examen, notre équipe a besoin des éléments suivants :\n\n${text ?? ""}\n\nVous pouvez répondre à notre équipe par e-mail ou par téléphone.`,
    };
  }
  return {
    subject: "Votre candidature n’a pas été retenue",
    text: `${bonjour}Après examen, notre équipe ne peut pas retenir votre candidature.\n\nMotif : ${text ?? ""}\n\nVous pourrez déposer une nouvelle demande plus tard.`,
  };
}

function applicationIdOf(event: OutboxEventEnvelope): string {
  const payload = event.payload as { applicationId?: unknown } | null;
  if (typeof payload?.applicationId !== "string") throw new Error(`Event ${event.id} carries no application.`);
  return payload.applicationId;
}

function transitionIdOf(event: OutboxEventEnvelope): string {
  const payload = event.payload as { transitionId?: unknown } | null;
  if (typeof payload?.transitionId !== "string") throw new Error(`Event ${event.id} carries no transition.`);
  return payload.transitionId;
}

async function loadApplication(id: string) {
  return getDb().sellerApplication.findUniqueOrThrow({
    where: { id },
    select: { id: true, companyName: true, email: true, locale: true, decisionReason: true },
  });
}

/**
 * Handlers of the admission events. Without an e-mail provider (CT-03) the
 * transport refuses: the event is retried, then marked failed, and the
 * administration shows it. The application itself is never affected.
 */
export function admissionEventHandlers(dependencies: { mail: MailTransport }): OutboxHandlers {
  return {
    async [APPLICATION_EVENTS.received](event) {
      const application = await loadApplication(applicationIdOf(event));
      // The administrators first: a second delivery finds the same key and adds nothing.
      const admins = await getDb().user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
      await getDb().notification.createMany({
        data: admins.map((admin) => ({
          recipientId: admin.id,
          type: NOTIFICATION_APPLICATION_RECEIVED,
          params: { applicationId: application.id, companyName: application.companyName },
          dedupeKey: `${NOTIFICATION_APPLICATION_RECEIVED}:${application.id}`,
        })),
        skipDuplicates: true,
      });
      await dependencies.mail.send({ to: application.email, ...applicantMessage("received", application) });
    },

    async [APPLICATION_EVENTS.infoRequested](event) {
      const application = await loadApplication(applicationIdOf(event));
      const transition = await getDb().statusTransition.findUniqueOrThrow({ where: { id: transitionIdOf(event) }, select: { reason: true } });
      await dependencies.mail.send({ to: application.email, ...applicantMessage("infoRequested", application, transition.reason ?? "") });
    },

    async [APPLICATION_EVENTS.rejected](event) {
      const application = await loadApplication(applicationIdOf(event));
      await dependencies.mail.send({ to: application.email, ...applicantMessage("rejected", application, application.decisionReason ?? "") });
    },
  };
}
