import { getDb } from "@/core/db/client";
import { administratorIds, announce } from "@/modules/notifications";
import { ServiceUnavailableError } from "@/core/errors/app-error";
import { decryptSecret } from "@/core/security/secret-box";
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

export const INVITATION_EVENTS = {
  /** An invitation link was created: it is e-mailed to the address of the application. */
  sent: "admissions.invitation.sent",
  /** A code was asked on the page of the link: it is e-mailed to the same address. */
  codeRequested: "admissions.invitation.code_requested",
  /** The link reached its end unused (lot 21): the administrators are told, to invite again if they wish. */
  expired: "admissions.invitation.expired",
} as const;

export const DOSSIER_EVENTS = {
  /** A seller submitted the complete file: confirmation to the seller, notification to the administrators. */
  submitted: "admissions.dossier.submitted",
  /** Final validation: the seller account is active. */
  activated: "admissions.dossier.activated",
  /** The administrator asks for corrections: the text is e-mailed. */
  changesRequested: "admissions.dossier.changes_requested",
  /** The file is rejected: the reason is e-mailed. */
  rejected: "admissions.dossier.rejected",
} as const;

export const NOTIFICATION_DOSSIER_SUBMITTED = "admissions.dossier.submitted";

export type ApplicantLocale = "fr" | "en";
export const DEFAULT_APPLICANT_LOCALE: ApplicantLocale = "fr";

/** In-app notification type for the administrators; its text is written by the interface in the reader's language. */
export const NOTIFICATION_APPLICATION_RECEIVED = "admissions.application.received";
/** In-app notification of the administrators: an invitation expired unused. */
export const NOTIFICATION_INVITATION_EXPIRED = "admissions.invitation.expired";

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

/** The invitation and the code. The link and the code appear here only, never in a log. */
export function onboardingMessage(
  kind: "invitation" | "code",
  application: { companyName: string; locale: string | null },
  secret: { link?: string; code?: string; validUntil: Date },
): Omit<MailMessage, "to"> {
  const locale = localeOf(application.locale);
  const when = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Djibouti" }).format(secret.validUntil);
  if (locale === "en") {
    if (kind === "invitation") {
      return {
        subject: "Complete your seller registration",
        text:
          `Hello,\n\nOur team accepted the application of ${application.companyName}. To complete your registration, open this personal link:\n\n${secret.link}\n\n` +
          `It works until ${when} (Djibouti time). You will type the e-mail address of your application again, then a code sent to it.\n\n` +
          "Your seller account will be active only after our team validates your complete file.",
      };
    }
    return {
      subject: "Your verification code",
      text: `Hello,\n\nYour verification code is: ${secret.code}\n\nIt works until ${when} (Djibouti time). Never give it to anyone, including our team.`,
    };
  }
  if (kind === "invitation") {
    return {
      subject: "Complétez votre inscription vendeur",
      text:
        `Bonjour,\n\nNotre équipe a accepté la candidature de ${application.companyName}. Pour compléter votre inscription, ouvrez ce lien personnel :\n\n${secret.link}\n\n` +
        `Il fonctionne jusqu’au ${when} (heure de Djibouti). Vous ressaisirez l’adresse e-mail de votre demande, puis un code envoyé à cette adresse.\n\n` +
        "Votre compte vendeur ne sera actif qu’après la validation de votre dossier complet par notre équipe.",
    };
  }
  return {
    subject: "Votre code de vérification",
    text: `Bonjour,\n\nVotre code de vérification est : ${secret.code}\n\nIl fonctionne jusqu’au ${when} (heure de Djibouti). Ne le communiquez à personne, pas même à notre équipe.`,
  };
}

/** E-mails of the file (lot 09). The text of a correction request or of a rejection is the administrator's. */
export function dossierMessage(
  kind: "submitted" | "activated" | "changesRequested" | "rejected",
  company: { legalName: string; locale: string | null },
  text?: string,
): Omit<MailMessage, "to"> {
  const locale = localeOf(company.locale);
  if (locale === "en") {
    const hello = `Hello,\n\nThis message concerns the seller file of ${company.legalName}.\n\n`;
    return {
      submitted: { subject: "Your registration is complete", text: `${hello}Your registration is complete. Your account is waiting for validation by our team. You will receive an e-mail as soon as it is activated.` },
      activated: { subject: "Your seller account is active", text: `${hello}Our team validated your file: your seller account is active. Sign in to publish your vehicles; each listing is examined before publication.` },
      changesRequested: { subject: "Your file: corrections needed", text: `${hello}Our team asks for the following corrections:\n\n${text ?? ""}\n\nSign in to correct your file, then submit it again.` },
      rejected: { subject: "Your seller file was not accepted", text: `${hello}After review, our team cannot accept your file.\n\nReason: ${text ?? ""}` },
    }[kind];
  }
  const bonjour = `Bonjour,\n\nCe message concerne le dossier vendeur de ${company.legalName}.\n\n`;
  return {
    submitted: {
      subject: "Votre inscription est terminée",
      text: `${bonjour}Votre inscription est terminée. Votre compte est en attente de validation par notre équipe. Vous recevrez un e-mail dès son activation.`,
    },
    activated: {
      subject: "Votre compte vendeur est actif",
      text: `${bonjour}Notre équipe a validé votre dossier : votre compte vendeur est actif. Connectez-vous pour publier vos véhicules ; chaque annonce est examinée avant publication.`,
    },
    changesRequested: {
      subject: "Votre dossier : corrections demandées",
      text: `${bonjour}Notre équipe demande les corrections suivantes :\n\n${text ?? ""}\n\nConnectez-vous pour corriger votre dossier, puis soumettez-le à nouveau.`,
    },
    rejected: { subject: "Votre dossier vendeur n’a pas été retenu", text: `${bonjour}Après examen, notre équipe ne peut pas retenir votre dossier.\n\nMotif : ${text ?? ""}` },
  }[kind];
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
 * Handlers of the admission events (lot 21: through `announce`). The
 * administrators read their notifications first; each e-mail then leaves at
 * most once per event, and a failure leaves the application as it is. The
 * invitation and the code are security messages: never in a notification
 * centre, and their text is never kept.
 */
export function admissionEventHandlers(dependencies: { mail: MailTransport; encryptionKey?: string; baseUrl?: string }): OutboxHandlers {
  const key = () => {
    if (!dependencies.encryptionKey) throw new ServiceUnavailableError("encryption");
    return dependencies.encryptionKey;
  };
  const field = (event: OutboxEventEnvelope, name: string): string => {
    const value = (event.payload as Record<string, unknown> | null)?.[name];
    if (typeof value !== "string") throw new Error(`Event ${event.id} carries no ${name}.`);
    return value;
  };

  /** The company, the language of its seller (or of its application), its accounts and the text of the transition. */
  const loadFile = async (event: OutboxEventEnvelope) => {
    const company = await getDb().sellerCompany.findUniqueOrThrow({
      where: { id: field(event, "sellerCompanyId") },
      select: {
        id: true,
        legalName: true,
        contactEmail: true,
        application: { select: { locale: true } },
        members: { where: { status: "ACTIVE" }, select: { id: true, locale: true }, orderBy: { createdAt: "asc" } },
      },
    });
    const transition = await getDb().statusTransition.findUniqueOrThrow({ where: { id: field(event, "transitionId") }, select: { reason: true } });
    const locale = company.members[0]?.locale ?? company.application.locale;
    return {
      company: { legalName: company.legalName, locale },
      id: company.id,
      to: company.contactEmail,
      members: company.members.map((member) => member.id),
      text: transition.reason ?? "",
    };
  };
  const fileEvent = (type: string, kind: "submitted" | "activated" | "changesRequested" | "rejected") => async (event: OutboxEventEnvelope) => {
    const file = await loadFile(event);
    await announce(dependencies.mail, event, {
      type,
      params: { sellerCompanyId: file.id, legalName: file.company.legalName },
      users: file.members,
      mails: [{ audience: "seller", to: { email: file.to, locale: file.company.locale }, message: dossierMessage(kind, file.company, kind === "submitted" ? undefined : file.text) }],
    });
  };

  return {
    async [DOSSIER_EVENTS.submitted](event) {
      const file = await loadFile(event);
      // The administrators: a file to examine. Then the seller's own notification and e-mail.
      await announce(dependencies.mail, event, {
        type: NOTIFICATION_DOSSIER_SUBMITTED,
        params: { sellerCompanyId: file.id, legalName: file.company.legalName },
        users: await administratorIds(),
      });
      await fileEvent(DOSSIER_EVENTS.submitted, "submitted")(event);
    },
    [DOSSIER_EVENTS.activated]: fileEvent(DOSSIER_EVENTS.activated, "activated"),
    [DOSSIER_EVENTS.changesRequested]: fileEvent(DOSSIER_EVENTS.changesRequested, "changesRequested"),
    [DOSSIER_EVENTS.rejected]: fileEvent(DOSSIER_EVENTS.rejected, "rejected"),

    async [INVITATION_EVENTS.sent](event) {
      const invitationId = field(event, "invitationId");
      const invitation = await getDb().sellerInvitation.findUniqueOrThrow({
        where: { id: invitationId },
        select: { status: true, expiresAt: true, application: { select: { email: true, companyName: true, locale: true } } },
      });
      // A link revoked or replaced before it left is not sent at all.
      if (invitation.status !== "SENT") return;
      const token = decryptSecret(field(event, "sealedToken"), key(), invitationId);
      const link = new URL(`/inscription-vendeur/${token}`, dependencies.baseUrl ?? "http://localhost:3000").toString();
      await announce(dependencies.mail, event, {
        type: INVITATION_EVENTS.sent,
        category: "SECURITY",
        params: {},
        mails: [
          {
            audience: "applicant",
            to: { email: invitation.application.email, locale: invitation.application.locale },
            message: onboardingMessage("invitation", invitation.application, { link, validUntil: invitation.expiresAt }),
          },
        ],
      });
    },

    async [INVITATION_EVENTS.codeRequested](event) {
      const challengeId = field(event, "challengeId");
      const challenge = await getDb().otpChallenge.findUniqueOrThrow({
        where: { id: challengeId },
        select: { email: true, expiresAt: true, consumedAt: true, invalidatedAt: true, invitation: { select: { application: { select: { companyName: true, locale: true } } } } },
      });
      // A code already replaced or used is not worth sending.
      if (challenge.consumedAt || challenge.invalidatedAt || !challenge.invitation) return;
      const code = decryptSecret(field(event, "sealedCode"), key(), challengeId);
      await announce(dependencies.mail, event, {
        type: INVITATION_EVENTS.codeRequested,
        category: "SECURITY",
        params: {},
        mails: [
          {
            audience: "applicant",
            to: { email: challenge.email, locale: challenge.invitation.application.locale },
            message: onboardingMessage("code", challenge.invitation.application, { code, validUntil: challenge.expiresAt }),
          },
        ],
      });
    },

    async [INVITATION_EVENTS.expired](event) {
      const invitation = await getDb().sellerInvitation.findUniqueOrThrow({
        where: { id: field(event, "invitationId") },
        select: { id: true, status: true, application: { select: { id: true, companyName: true } } },
      });
      // Used or revoked since: there is nothing to tell.
      if (invitation.status !== "SENT") return;
      await announce(dependencies.mail, event, {
        type: NOTIFICATION_INVITATION_EXPIRED,
        params: { applicationId: invitation.application.id, companyName: invitation.application.companyName },
        users: await administratorIds(),
        notificationKey: invitation.id,
      });
    },

    async [APPLICATION_EVENTS.received](event) {
      const application = await loadApplication(applicationIdOf(event));
      await announce(dependencies.mail, event, {
        type: NOTIFICATION_APPLICATION_RECEIVED,
        params: { applicationId: application.id, companyName: application.companyName },
        users: await administratorIds(),
        notificationKey: application.id,
        mails: [{ audience: "applicant", to: { email: application.email, locale: application.locale }, message: applicantMessage("received", application) }],
      });
    },

    async [APPLICATION_EVENTS.infoRequested](event) {
      const application = await loadApplication(applicationIdOf(event));
      const transition = await getDb().statusTransition.findUniqueOrThrow({ where: { id: transitionIdOf(event) }, select: { reason: true } });
      await announce(dependencies.mail, event, {
        type: APPLICATION_EVENTS.infoRequested,
        params: {},
        mails: [{ audience: "applicant", to: { email: application.email, locale: application.locale }, message: applicantMessage("infoRequested", application, transition.reason ?? "") }],
      });
    },

    async [APPLICATION_EVENTS.rejected](event) {
      const application = await loadApplication(applicationIdOf(event));
      await announce(dependencies.mail, event, {
        type: APPLICATION_EVENTS.rejected,
        params: {},
        mails: [{ audience: "applicant", to: { email: application.email, locale: application.locale }, message: applicantMessage("rejected", application, application.decisionReason ?? "") }],
      });
    },
  };
}
