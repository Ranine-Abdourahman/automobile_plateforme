import type { Locale } from "./locale";

/**
 * English versions of the messages written by the server (errors of the core
 * and of the modules, form validation of the actions).
 *
 * The modules write their messages in French, the default language, and know
 * nothing of the page. The translation happens here, when a message is shown,
 * with the French sentence as the key (the way gettext works). The test
 * `tests/unit/server-messages.test.ts` reads the sources and fails when a
 * French message has no English version, so a new message cannot be forgotten.
 */
const EXACT: Record<string, string> = {
  // src/core/errors
  "Certaines informations sont invalides.": "Some information is not valid.",
  "Votre session a expiré. Veuillez vous reconnecter.": "Your session has expired. Please sign in again.",
  "Vous n’avez pas les droits nécessaires pour cette action.": "You do not have the rights needed for this action.",
  "Élément introuvable.": "Item not found.",
  "L’envoi d’e-mails n’est pas configuré.": "Sending e-mails is not configured.",
  "Le stockage des fichiers n’est pas configuré.": "File storage is not configured.",
  "La double authentification n’est pas configurée sur ce serveur.": "Two-factor authentication is not configured on this server.",
  "Une erreur inattendue est survenue. Veuillez réessayer.": "An unexpected error occurred. Please try again.",
  // src/core (transactions, amounts, storage)
  "Une autre opération a modifié ces données au même moment. Veuillez réessayer.":
    "Another operation changed this data at the same moment. Please try again.",
  "Montant invalide.": "Invalid amount.",
  "Montant trop élevé.": "Amount too high.",
  "Un fichier existe déjà sous ce nom interne.": "A file already exists under this internal name.",
  "Nom de fichier interne invalide.": "Invalid internal file name.",
  // src/modules/identity
  "Adresse e-mail ou mot de passe incorrect.": "Incorrect e-mail address or password.",
  "Ce compte est désactivé. Contactez notre équipe.": "This account is disabled. Please contact our team.",
  "Le mot de passe actuel est incorrect.": "The current password is incorrect.",
  "Le mot de passe est trop simple.": "The password is too simple.",
  "Ce lien n’est plus valable. Demandez-en un nouveau.": "This link is no longer valid. Please ask for a new one.",
  "Adresse e-mail invalide.": "Invalid e-mail address.",
  "Le nom est obligatoire.": "The name is required.",
  "Un compte existe déjà avec cette adresse e-mail.": "An account already exists with this e-mail address.",
  "L’état de votre compte ne permet pas cette action.": "The state of your account does not allow this action.",
  "Validez la double authentification pour accéder à l’administration.":
    "Complete two-factor authentication to access the administration.",
  "Votre compte vendeur est suspendu : vous pouvez consulter vos opérations, mais plus en créer.":
    "Your seller account is suspended: you can view your operations, but no longer create new ones.",
  "Votre compte vendeur n’est pas encore activé par notre équipe.": "Your seller account has not been activated by our team yet.",
  "Validez la double authentification avant de modifier ce compte.": "Complete two-factor authentication before changing this account.",
  "Ce code n’est pas valable.": "This code is not valid.",
  "La double authentification est déjà configurée sur ce compte.": "Two-factor authentication is already set up on this account.",
  "Une configuration vient d’être démarrée ailleurs. Rechargez la page.": "A setup has just been started elsewhere. Please reload the page.",
  "Aucune configuration de double authentification n’est en cours.": "No two-factor authentication setup is in progress.",
  "La double authentification n’est pas encore configurée sur ce compte.": "Two-factor authentication is not set up on this account yet.",
  // src/modules/admissions
  "Le nom de la société est obligatoire.": "The company name is required.",
  "Cette adresse e-mail n’est pas valide.": "This e-mail address is not valid.",
  "Indiquez le numéro avec son indicatif, par exemple +25377000000.":
    "Enter the number with its country code, for example +25377000000.",
  // src/modules/admissions (review)
  "Choisissez le moyen de contact.": "Choose how the contact was made.",
  "La note est vide.": "The note is empty.",
  "Action inconnue.": "Unknown action.",
  "Indiquez le motif du refus.": "Give the reason for the rejection.",
  "Indiquez les informations demandées.": "Say what information is needed.",
  "Cette action n’est pas possible dans l’état actuel de la candidature.": "This action is not possible in the current state of the application.",
  "Cette candidature a changé entre-temps. Rechargez la page.": "This application changed in the meantime. Please reload the page.",
  // src/modules/admissions (invitation and code, lots 07 and 08)
  "La clé de chiffrement du serveur n’est pas configurée.": "The server encryption key is not configured.",
  "Les paramètres de sécurité de l’invitation et du code (décision CT-07) ne sont pas encore fixés.":
    "The security settings of the invitation and of the code (decision CT-07) are not set yet.",
  "Ce lien d’inscription n’est plus valable. Contactez notre équipe pour en recevoir un nouveau.":
    "This registration link is no longer valid. Contact our team to receive a new one.",
  "Une invitation vient d’être envoyée pour cette candidature. Rechargez la page.":
    "An invitation has just been sent for this application. Please reload the page.",
  "Une invitation ne s’envoie qu’à une candidature acceptée.": "An invitation is sent to an accepted application only.",
  "Le dossier a déjà été soumis : une nouvelle invitation n’est plus utile.":
    "The file has already been submitted: a new invitation is no longer needed.",
  "Cette invitation a changé entre-temps. Rechargez la page.": "This invitation changed in the meantime. Please reload the page.",
  "Aucune invitation en cours pour cette candidature.": "No invitation is in progress for this application.",
  "Cette adresse ne correspond pas à celle de la demande.": "This address does not match the one of the application.",
  "Un code vient d’être envoyé. Consultez votre messagerie avant d’en demander un autre.":
    "A code has just been sent. Check your mailbox before asking for another one.",
  "Le code comporte six chiffres.": "The code has six digits.",
  "Aucun code n’est en cours : demandez-en un.": "No code is in progress: ask for one.",
  "Ce code a expiré : demandez-en un nouveau.": "This code has expired: ask for a new one.",
  "Trop d’essais pour ce code : demandez-en un nouveau.": "Too many attempts for this code: ask for a new one.",
  "Code incorrect. Ce code ne fonctionne plus : demandez-en un nouveau.": "Wrong code. This code no longer works: ask for a new one.",
  // src/app/_auth/actions.ts (form validation)
  "L’adresse e-mail est obligatoire.": "The e-mail address is required.",
  "Adresse e-mail trop longue.": "E-mail address too long.",
  "Le mot de passe est obligatoire.": "The password is required.",
  "Mot de passe trop long.": "Password too long.",
  "Le code est obligatoire.": "The code is required.",
  "Code trop long.": "Code too long.",
  "Le nouveau mot de passe est obligatoire.": "The new password is required.",
  "Les deux saisies ne sont pas identiques.": "The two entries do not match.",
  "Le mot de passe actuel est obligatoire.": "The current password is required.",
};

/** Messages that carry a number or a currency: a pattern and its English form. */
const PATTERNS: { french: RegExp; english: (...parts: string[]) => string }[] = [
  {
    french: /^Trop de tentatives\. Veuillez réessayer dans (\d+) minutes?\.$/,
    english: (minutes) => `Too many attempts. Please try again in ${minutes} minute${minutes === "1" ? "" : "s"}.`,
  },
  {
    french: /^Le mot de passe doit contenir au moins (\d+) caractères\.$/,
    english: (count) => `The password must contain at least ${count} characters.`,
  },
  {
    french: /^Le mot de passe ne peut pas dépasser (\d+) caractères\.$/,
    english: (count) => `The password cannot be longer than ${count} characters.`,
  },
  {
    french: /^Code incorrect\. Essais restants : (\d+)\.$/,
    english: (left) => `Wrong code. Attempts left: ${left}.`,
  },
  {
    french: /^Nombre entier entre (\d+) et (\d+) attendu\.$/,
    english: (min, max) => `A whole number between ${min} and ${max} is expected.`,
  },
  {
    french: /^La note ne peut pas dépasser (\d+) caractères\.$/,
    english: (count) => `The note cannot be longer than ${count} characters.`,
  },
  {
    french: /^Le texte ne peut pas dépasser (\d+) caractères\.$/,
    english: (count) => `The text cannot be longer than ${count} characters.`,
  },
  {
    french: /^Un montant en ([A-Z]{3}) ne comporte pas de décimales\.$/,
    english: (currency) => `An amount in ${currency} has no decimals.`,
  },
  {
    french: /^Un montant en ([A-Z]{3}) comporte au plus (\d+) décimales\.$/,
    english: (currency, digits) => `An amount in ${currency} has at most ${digits} decimals.`,
  },
];

/** The message in the language of the page. An unknown message is shown as it was written. */
export function translateServerMessage(message: string, locale: Locale): string {
  if (locale === "fr") return message;
  const exact = EXACT[message];
  if (exact) return exact;
  for (const { french, english } of PATTERNS) {
    const match = french.exec(message);
    if (match) return english(...match.slice(1));
  }
  return message;
}

export function translateFieldErrors(fieldErrors: Record<string, string[]>, locale: Locale): Record<string, string[]> {
  if (locale === "fr") return fieldErrors;
  return Object.fromEntries(
    Object.entries(fieldErrors).map(([field, messages]) => [field, messages.map((m) => translateServerMessage(m, locale))]),
  );
}

/** For the test that checks every French message of the sources has its English version. */
export function hasEnglishVersion(message: string): boolean {
  return message in EXACT || PATTERNS.some(({ french }) => french.test(message));
}
