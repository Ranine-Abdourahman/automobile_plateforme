import type { Locale } from "./locale";
import { EXACT_ZH } from "./server-messages.zh";

/**
 * English and Chinese versions of the messages written by the server (errors of the core
 * and of the modules, form validation of the actions).
 *
 * The modules write their messages in French, the default language, and know
 * nothing of the page. The translation happens here, when a message is shown,
 * with the French sentence as the key (the way gettext works). The test
 * `tests/unit/server-messages.test.ts` reads the sources and fails when a
 * French message has no translation, so a new message cannot be forgotten.
 * The Chinese sentences are in `server-messages.zh.ts`.
 */
const EXACT_EN = {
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
  // src/modules/admissions (seller file, lot 09) and identity (seller account)
  "Indiquez votre nom complet.": "Give your full name.",
  "Cette adresse e-mail est déjà utilisée par un autre compte. Contactez notre équipe.":
    "This e-mail address is already used by another account. Contact our team.",
  "Ce dossier ne se modifie plus : il est en cours de validation ou déjà traité.":
    "This file can no longer be changed: it is being validated or was already handled.",
  "Votre accès existe déjà : connectez-vous avec votre adresse e-mail et votre mot de passe.":
    "Your access already exists: sign in with your e-mail address and your password.",
  "La raison sociale est obligatoire.": "The legal name is required.",
  "Choisissez un pays dans la liste.": "Choose a country in the list.",
  "Une catégorie choisie n’existe pas.": "A chosen category does not exist.",
  "Complétez les coordonnées de reversement.": "Complete the payout details.",
  "Ce dossier vient d’être soumis. Rechargez la page.": "This file has just been submitted. Please reload the page.",
  "Choisissez le type de pièce.": "Choose the type of document.",
  "Choisissez un fichier.": "Choose a file.",
  "Le fichier dépasse 10 Mo.": "The file is larger than 10 MB.",
  "Formats acceptés : PDF, JPEG ou PNG.": "Accepted formats: PDF, JPEG or PNG.",
  "Nombre maximal de pièces atteint : retirez-en une avant d’en ajouter.": "Maximum number of documents reached: remove one before adding another.",
  "Le dossier est incomplet.": "The file is incomplete.",
  "Information manquante.": "Missing information.",
  "Indiquez les corrections attendues.": "Say which corrections are expected.",
  "Ce dossier n’attend plus de validation. Rechargez la page.": "This file is no longer waiting for validation. Please reload the page.",
  // src/modules/catalog (vehicle form, lot 10)
  "Choisissez une catégorie ouverte.": "Choose an open category.",
  "Choisissez neuf ou occasion.": "Choose new or used.",
  "Choisissez la devise du prix.": "Choose the currency of the price.",
  "Indiquez le prix.": "Give the price.",
  "Le prix doit être supérieur à zéro.": "The price must be above zero.",
  "Un VIN compte 17 caractères, lettres et chiffres, sans I, O ni Q.": "A VIN has 17 characters, letters and digits, without I, O or Q.",
  "Numéro de série : 3 à 40 caractères, lettres, chiffres, point, tiret ou barre oblique.":
    "Serial number: 3 to 40 characters, letters, digits, dot, hyphen or slash.",
  "Nombre entier positif attendu.": "A positive whole number is expected.",
  "Nombre positif attendu.": "A positive number is expected.",
  "Choisissez oui ou non.": "Choose yes or no.",
  "Choisissez une valeur de la liste.": "Choose a value from the list.",
  "Ce véhicule figure déjà dans vos annonces : un même véhicule n’est saisi qu’une fois.":
    "This vehicle is already in your listings: a vehicle is entered once only.",
  "Une modification de cette annonce est déjà en cours. Rechargez la page.": "A change of this listing is already in progress. Please reload the page.",
  "La catégorie d’un véhicule déjà publié ne change plus.": "The category of a vehicle already published no longer changes.",
  "Cette annonce n’a pas de brouillon modifiable.": "This listing has no draft that can be changed.",
  // src/modules/catalog/listing-workflow.ts (lot 11)
  "Choisissez photo ou rapport d’inspection.": "Choose photo or inspection report.",
  "Photo : formats JPEG, PNG ou WebP.": "Photo: JPEG, PNG or WebP formats.",
  "Rapport d’inspection : format PDF.": "Inspection report: PDF format.",
  "Cette annonce n’a pas de brouillon à soumettre.": "This listing has no draft to submit.",
  "Cette catégorie est fermée aux nouvelles annonces.": "This category is closed to new listings.",
  "L’annonce est incomplète.": "The listing is incomplete.",
  "Cette annonce vient d’être soumise. Rechargez la page.": "This listing has just been submitted. Please reload the page.",
  "Ce VIN est déjà soumis ou publié sur la plateforme. Contactez notre équipe.":
    "This VIN is already submitted or published on the platform. Please contact our team.",
  "Seule une annonce publiée se modifie ainsi.": "Only a published listing is changed this way.",
  "Une modification de cette annonce est déjà en cours.": "A change of this listing is already in progress.",
  "Action impossible dans l’état actuel de l’annonce.": "This action is not possible in the current state of the listing.",
  "Cette version a déjà été examinée. Rechargez la page.": "This version has already been examined. Please reload the page.",
  // src/modules/customers and src/modules/identity/customer-accounts.ts (lot 13)
  "Confirmez d’abord votre adresse e-mail avec le code reçu.": "First confirm your e-mail address with the code you received.",
  "Votre adresse e-mail est déjà confirmée.": "Your e-mail address is already confirmed.",
  "Choisissez un pays de la liste.": "Choose a country from the list.",
  "Écrivez votre message.": "Write your message.",
  "Choisissez le type de demande.": "Choose the kind of request.",
  "Indiquez vos disponibilités pour la visite.": "Say when you are available for the visit.",
  "Cette demande est close. Faites une nouvelle demande depuis la fiche du véhicule.": "This request is closed. Make a new request from the vehicle page.",
  "Cette version du devis n’attend plus de réponse. Rechargez la page.": "This version of the quote no longer waits for an answer. Please reload the page.",
  "Cette demande est close.": "This request is closed.",
  "Cette demande vient d’être modifiée. Rechargez la page.": "This request has just changed. Please reload the page.",
  "La remise doit rester inférieure au prix.": "The discount must stay below the price.",
  "Nommez chaque frais (120 caractères au plus).": "Name each fee (120 characters at most).",
  "Indiquez la date de fin de validité.": "Give the last day of validity.",
  "La date de fin de validité doit être à venir.": "The last day of validity must be to come.",
  "Indiquez les modalités de règlement.": "Give the payment terms.",
  "Indiquez les modalités de livraison.": "Give the delivery terms.",
  "Ce devis est déjà accepté : il ne reçoit plus de nouvelle version.": "This quote is already accepted: it takes no new version.",
  "Une version vient d’être envoyée pour cette demande. Rechargez la page.": "A version has just been sent for this request. Please reload the page.",
  "Un compte existe déjà avec cette adresse. Connectez-vous, ou utilisez « Mot de passe oublié ».":
    "An account already exists with this address. Sign in, or use “Forgot password”.",
  // src/modules/sales (lot 14)
  "Ce véhicule n’est plus disponible : il vient d’être réservé ou retiré du catalogue. Notre équipe peut vous proposer une autre offre.":
    "This vehicle is no longer available: it has just been reserved or taken out of the catalogue. Our team can offer you something else.",
  "Ce devis a expiré. Demandez une nouvelle proposition à notre équipe.": "This quote has expired. Ask our team for a new offer.",
  "Ce devis comporte des frais encore à confirmer : il ne peut pas être accepté tant que notre équipe ne les a pas fixés.":
    "This quote has fees still to be confirmed: it cannot be accepted until our team sets them.",
  "Fin du blocage sans paiement déclaré.": "End of the hold with no payment declared.",
  "Indiquez le motif de l’annulation.": "Give the reason for the cancellation.",
  "Cette commande ne s’annule plus ici : elle n’est plus en attente.": "This order can no longer be cancelled here: it is no longer waiting.",
  "Un paiement est en cours sur cette commande : traitez-le avant de l’annuler.": "A payment is in progress on this order: handle it before cancelling.",
  "Cette commande vient de changer. Rechargez la page.": "This order has just changed. Please reload the page.",
  "La durée de blocage d’un véhicule par une commande (décision BD-05) n’est pas encore enregistrée.":
    "How long an order holds a vehicle (decision BD-05) is not recorded yet.",
  // src/modules/sales/payments.ts (lot 15)
  "Indiquez la référence de la transaction donnée par l’opérateur (3 à 80 lettres, chiffres, point, tiret ou barre oblique).":
    "Give the transaction reference from the operator (3 to 80 letters, digits, dot, hyphen or slash).",
  "Choisissez un moyen de paiement de la liste.": "Choose a payment method from the list.",
  "Cette commande est annulée : elle n’attend plus de paiement. Si vous avez déjà payé, contactez notre équipe : la somme vous sera remboursée.":
    "This order is cancelled: it no longer waits for a payment. If you have already paid, please contact our team: the amount will be refunded.",
  "Cette commande n’attend plus de paiement.": "This order no longer waits for a payment.",
  "Cette commande n’attend plus de paiement. Rechargez la page.": "This order no longer waits for a payment. Please reload the page.",
  "Un paiement est déjà déclaré pour cette commande : notre équipe le vérifie.": "A payment is already declared for this order: our team is checking it.",
  "Cette référence de transaction est déjà enregistrée. Vérifiez-la, ou contactez notre équipe.":
    "This transaction reference is already recorded. Check it, or contact our team.",
  "Ce paiement a déjà été traité. Rechargez la page.": "This payment has already been handled. Please reload the page.",
  "La commande de ce paiement n’attend plus de paiement : refusez-le et traitez le remboursement si la somme a été reçue.":
    "The order of this payment no longer waits for a payment: reject it and handle the refund if the amount was received.",
  "Le montant de ce paiement ne correspond pas au total de la commande : refusez-le.": "The amount of this payment does not match the total of the order: reject it.",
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
  // Commissions and sellers' accounts (lot 16)
  "Aucun taux de commission n’est en vigueur : enregistrez-le dans « Commissions » avant de confirmer un paiement.":
    "No commission rate is in force: record it under “Commissions” before confirming a payment.",
  "Indiquez un taux entre 0 et 100, avec quatre décimales au plus.": "Enter a rate between 0 and 100, with four decimals at most.",
  "Choisissez une date à venir, ou laissez vide pour appliquer le taux dès maintenant.": "Choose a future date, or leave it empty to apply the rate from now.",
  "Un taux commence déjà à cette date. Choisissez une autre date.": "A rate already starts on this date. Choose another date.",
  "Choisissez une devise de la liste.": "Choose a currency from the list.",
  "Indiquez un montant supérieur à zéro.": "Enter an amount greater than zero.",
  "Choisissez le sens de la correction.": "Choose the direction of the correction.",
  "Indiquez le motif de la correction.": "Enter the reason for the correction.",
  "Aucune commande de ce vendeur ne porte cette référence.": "No order of this seller has this reference.",
  "Cette commande est dans une autre devise.": "This order is in another currency.",
  "Cette correction vient d’être enregistrée. Rechargez la page avant d’en saisir une autre.": "This correction has just been recorded. Reload the page before entering another one.",
  // Payouts to sellers (lot 17)
  "Rien n’est à reverser à ce vendeur dans cette devise : aucune somme éligible, ou ce qu’il doit dépasse ce qui lui revient.":
    "Nothing is to be paid to this seller in this currency: no sum is payable, or what the seller owes exceeds what is due to them.",
  "Une vente de ce reversement n’est plus éligible (réclamation ouverte) : retirez le reversement et préparez-en un nouveau.":
    "A sale of this payout is no longer payable (open claim): withdraw the payout and prepare a new one.",
  "Ce vendeur n’a pas de coordonnées de reversement validées : aucun reversement ne peut être approuvé sans elles.":
    "This seller has no validated payout details: no payout can be approved without them.",
  "Indiquez le motif.": "Enter the reason.",
  "Indiquez la référence du virement (3 à 80 lettres, chiffres, point, tiret ou barre oblique).":
    "Enter the transfer reference (3 to 80 letters, digits, dots, hyphens or slashes).",
  "Joignez la preuve du virement.": "Attach the proof of the transfer.",
  "Le montant viré doit être égal au montant approuvé. Si le virement diffère, enregistrez un échec et préparez un nouveau reversement.":
    "The amount transferred must equal the approved amount. If the transfer differs, record a failure and prepare a new payout.",
  "Cette référence de virement est déjà enregistrée pour un autre reversement.": "This transfer reference is already recorded for another payout.",
  "Ce reversement a déjà changé d’état. Rechargez la page.": "This payout has already changed state. Reload the page.",
  // Pickup, transport and delivery (lot 18)
  "Cette commande n’est pas entièrement payée : une livraison ne s’ouvre et une remise ne se fait qu’après la confirmation du paiement.":
    "This order is not fully paid: a delivery opens, and a hand-over happens, only once the payment is confirmed.",
  "Cette date est antérieure à l’ouverture de la livraison.": "This date is before the delivery was opened.",
  "Cette date est dans le futur : indiquez quand c’est arrivé.": "This date is in the future: enter when it happened.",
  "Cette livraison a changé entre-temps. Rechargez la page.": "This delivery has changed in the meantime. Reload the page.",
  "Cette livraison est déjà confirmée.": "This delivery is already confirmed.",
  "Cette livraison est terminée : elle ne se modifie plus.": "This delivery is closed: it no longer changes.",
  "Cette livraison est terminée : un problème après la remise est une réclamation.": "This delivery is closed: a problem after the hand-over is a claim.",
  "Cette étape est déjà passée : choisissez une étape suivante, ou signalez un incident.": "This step is already past: choose a later step, or report an incident.",
  "Choisissez un type d’incident de la liste.": "Choose a type of incident from the list.",
  "Choisissez une date à venir.": "Choose a date to come.",
  "Choisissez une étape de la liste.": "Choose a step from the list.",
  "Décrivez l’incident.": "Describe the incident.",
  "Décrivez l’état du véhicule au départ (et les réserves éventuelles).": "Describe the state of the vehicle at departure (and any reservations).",
  "Indiquez la date du rendez-vous de livraison.": "Enter the date of the delivery appointment.",
  "Indiquez la personne à contacter sur place.": "Enter the person to contact on site.",
  "Indiquez le nom de la personne qui a reçu le véhicule.": "Enter the name of the person who received the vehicle.",
  "Indiquez où le véhicule peut être enlevé.": "Enter where the vehicle can be collected.",
  "Indiquez une date et une heure valides.": "Enter a valid date and time.",
  "Joignez le bon de livraison signé, ou expliquez ci-dessous pourquoi il n’y en a pas.":
    "Attach the signed delivery note, or explain below why there is none.",
  "La livraison de cette commande est déjà ouverte. Rechargez la page.": "The delivery of this order is already open. Reload the page.",
  "Le véhicule est déjà pris en charge par notre équipe.": "Our team has already collected the vehicle.",
  "Le véhicule n’est pas encore pris en charge : enregistrez d’abord l’enlèvement.": "The vehicle is not collected yet: record the collection first.",
  "Seule une commande confirmée peut être livrée.": "Only a confirmed order can be delivered.",
  "Vous avez déjà confirmé la disponibilité de ce véhicule.": "You have already confirmed that this vehicle is available.",
  // Cancellations, claims and refunds (lot 19)
  "Une commande livrée ne s’annule plus : un problème après la remise se traite par une réclamation.":
    "A delivered order can no longer be cancelled: a problem after the hand-over is handled through a claim.",
  "Cette commande est déjà annulée.": "This order is already cancelled.",
  "Indiquez ce qui a été contrôlé.": "Enter what was checked.",
  "Seul le véhicule d’une commande annulée se remet en vente ici.": "Only the vehicle of a cancelled order is put back on sale here.",
  "Ce véhicule fait l’objet d’une autre commande.": "This vehicle is the subject of another order.",
  "Ce véhicule n’est plus marqué vendu. Rechargez la page.": "This vehicle is no longer marked as sold. Reload the page.",
  "Cette commande est annulée : sa livraison est arrêtée.": "This order is cancelled: its delivery is stopped.",
  "Cette réclamation a changé entre-temps. Rechargez la page.": "This claim has changed in the meantime. Reload the page.",
  "Une réclamation est déjà en cours sur cette commande : ajoutez-y votre message.":
    "A claim is already open on this order: add your message to it.",
  "Écrivez un message ou joignez un fichier.": "Write a message or attach a file.",
  "Choisissez le motif de la réclamation.": "Choose the reason for the claim.",
  "Décrivez le problème.": "Describe the problem.",
  "Une réclamation porte sur une commande payée. Pour une question avant le paiement, écrivez à notre équipe.":
    "A claim concerns a paid order. For a question before payment, write to our team.",
  "Choisissez à qui s’adresse le message.": "Choose who the message is for.",
  "Cette réclamation est close : elle ne reçoit plus de message.": "This claim is closed: it no longer takes messages.",
  "Cette réclamation est close.": "This claim is closed.",
  "Choisissez à qui poser la question.": "Choose whom to ask.",
  "Écrivez la question.": "Write the question.",
  "Décrivez la résolution proposée.": "Describe the proposed resolution.",
  "Indiquez le motif de la clôture.": "Enter the reason for closing.",
  "Cette réclamation est déjà close.": "This claim is already closed.",
  "Ce remboursement a changé entre-temps. Rechargez la page.": "This refund has changed in the meantime. Reload the page.",
  "Indiquez un montant positif.": "Enter a positive amount.",
  "Indiquez le motif du remboursement.": "Enter the reason for the refund.",
  "Aucun paiement confirmé sur cette commande : il n’y a rien à rembourser.": "No confirmed payment on this order: there is nothing to refund.",
  "Ce montant dépasse ce qui reste remboursable sur ce paiement.": "This amount exceeds what remains refundable on this payment.",
  "Ce paiement est déjà entièrement remboursé ou en cours de remboursement.": "This payment is already fully refunded or being refunded.",
  "Cette réclamation ne porte pas sur cette commande.": "This claim does not concern this order.",
  "Indiquez ce qui a échoué.": "Enter what failed.",
  "Indiquez la référence du transfert (3 à 80 lettres, chiffres, point, tiret ou barre oblique).":
    "Enter the transfer reference (3 to 80 letters, digits, dots, hyphens or slashes).",
  "Joignez la preuve du transfert.": "Attach the proof of the transfer.",
  "Ce remboursement est déjà exécuté, avec un autre transfert.": "This refund is already executed, with another transfer.",
  "Seul un remboursement approuvé s’exécute.": "Only an approved refund is executed.",
  "Le montant envoyé doit être égal au montant approuvé. Sinon, enregistrez un échec, retirez ce remboursement et demandez-en un nouveau.":
    "The amount sent must equal the approved amount. Otherwise, record a failure, withdraw this refund and request a new one.",
  "Cette référence de transfert est déjà enregistrée pour un autre remboursement.": "This transfer reference is already recorded for another refund.",
  "Ce remboursement n’est pas exécuté.": "This refund is not executed.",
  // src/modules/notifications (lot 21)
  "Cet événement n’est plus en échec. Rechargez la page.": "This event is no longer failed. Please reload the page.",
  "Choisissez une date valide.": "Choose a valid date.",
  "Choisissez deux dates valides, la première avant la seconde.": "Choose two valid dates, the first before the second.",
  "Choisissez un mois valide.": "Choose a valid month.",
  "Choisissez une année valide.": "Choose a valid year.",
  "Ce vendeur est introuvable.": "This seller cannot be found.",
  "Cette catégorie est introuvable.": "This category cannot be found.",
  "Ce moyen de paiement est introuvable.": "This payment method cannot be found.",
  "Cet état de commande est inconnu.": "This order status is unknown.",
  // Lot 23: settings, sellers, audit log
  "L’état de ce vendeur a changé entre-temps. Rechargez la page.": "The state of this seller changed in the meantime. Reload the page.",
  "Ces coordonnées sont déjà celles de vos reversements.": "These details are already those of your payouts.",
  "Ces coordonnées se valident avec le dossier du vendeur.": "These details are validated with the seller file.",
  "Ces coordonnées n’attendent plus de vérification. Rechargez la page.": "These details no longer wait for verification. Reload the page.",
  "Un critère de recherche ne peut pas dépasser 100 caractères.": "A search criterion cannot be longer than 100 characters.",
  "Deux caractères au moins, ou laissez vide.": "Two characters at least, or leave empty.",
  "Indiquez le nom du moyen de paiement.": "Enter the name of the payment method.",
  "Donnez les instructions en français et en anglais, ou dans aucune langue.": "Give the instructions in French and in English, or in no language.",
  "Code en minuscules, chiffres et _ attendu.": "A code in lower case, digits and _ is expected.",
  "Indiquez le numéro avec son indicatif, par exemple +253…": "Enter the number with its country code, for example +253…",
};

const EXACT: Record<Exclude<Locale, "fr">, Record<string, string>> = {
  en: EXACT_EN,
  // The same sentences as in English: one missing here does not compile.
  zh: EXACT_ZH satisfies Record<keyof typeof EXACT_EN, string>,
};

/** Messages that carry a number or a currency: a pattern and its form in each language. */
type Rendering = (...parts: string[]) => string;
const PATTERNS: { french: RegExp; en: Rendering; zh: Rendering }[] = [
  {
    french: /^Remboursement (\S+) : part de la vente moins la commission rendue, au prorata\.$/,
    en: (reference) => `Refund ${reference}: share of the sale less the commission given back, pro rata.`,
    zh: (reference) => `退款 ${reference}：销售款部分减去按比例退回的佣金。`,
  },
  {
    french: /^Trop de tentatives\. Veuillez réessayer dans (\d+) minutes?\.$/,
    en: (minutes) => `Too many attempts. Please try again in ${minutes} minute${minutes === "1" ? "" : "s"}.`,
    zh: (minutes) => `尝试次数过多，请在 ${minutes} 分钟后重试。`,
  },
  {
    french: /^Le mot de passe doit contenir au moins (\d+) caractères\.$/,
    en: (count) => `The password must contain at least ${count} characters.`,
    zh: (count) => `密码至少需要 ${count} 个字符。`,
  },
  {
    french: /^Le mot de passe ne peut pas dépasser (\d+) caractères\.$/,
    en: (count) => `The password cannot be longer than ${count} characters.`,
    zh: (count) => `密码不能超过 ${count} 个字符。`,
  },
  {
    french: /^Année entre (\d+) et (\d+)\.$/,
    en: (min, max) => `Year between ${min} and ${max}.`,
    zh: (min, max) => `年份须在 ${min} 至 ${max} 之间。`,
  },
  {
    french: /^(\d+) caractères au plus\.$/,
    en: (count) => `${count} characters at most.`,
    zh: (count) => `最多 ${count} 个字符。`,
  },
  {
    french: /^Code incorrect\. Essais restants : (\d+)\.$/,
    en: (left) => `Wrong code. Attempts left: ${left}.`,
    zh: (left) => `验证码错误，剩余尝试次数：${left}。`,
  },
  {
    french: /^Nombre entier entre (\d+) et (\d+) attendu\.$/,
    en: (min, max) => `A whole number between ${min} and ${max} is expected.`,
    zh: (min, max) => `请填写 ${min} 至 ${max} 之间的整数。`,
  },
  {
    french: /^La note ne peut pas dépasser (\d+) caractères\.$/,
    en: (count) => `The note cannot be longer than ${count} characters.`,
    zh: (count) => `备注不能超过 ${count} 个字符。`,
  },
  {
    french: /^Le texte ne peut pas dépasser (\d+) caractères\.$/,
    en: (count) => `The text cannot be longer than ${count} characters.`,
    zh: (count) => `内容不能超过 ${count} 个字符。`,
  },
  {
    french: /^(\d+) frais au plus\.$/,
    en: (count) => `${count} fees at most.`,
    zh: (count) => `最多 ${count} 项费用。`,
  },
  {
    french: /^(\d+) photos au plus par annonce\.$/,
    en: (count) => `${count} photos at most per listing.`,
    zh: (count) => `每条车源最多 ${count} 张照片。`,
  },
  {
    french: /^(\d+) rapports au plus par annonce\.$/,
    en: (count) => `${count} reports at most per listing.`,
    zh: (count) => `每条车源最多 ${count} 份报告。`,
  },
  {
    french: /^Un montant en ([A-Z]{3}) ne comporte pas de décimales\.$/,
    en: (currency) => `An amount in ${currency} has no decimals.`,
    zh: (currency) => `${currency} 金额不能有小数。`,
  },
  {
    french: /^Un montant en ([A-Z]{3}) comporte au plus (\d+) décimales\.$/,
    en: (currency, digits) => `An amount in ${currency} has at most ${digits} decimals.`,
    zh: (currency, digits) => `${currency} 金额最多 ${digits} 位小数。`,
  },
];

/** The message in the language of the page. An unknown message is shown as it was written. */
export function translateServerMessage(message: string, locale: Locale): string {
  if (locale === "fr") return message;
  const exact = EXACT[locale][message];
  if (exact) return exact;
  for (const pattern of PATTERNS) {
    const match = pattern.french.exec(message);
    if (match) return pattern[locale](...match.slice(1));
  }
  return message;
}

export function translateFieldErrors(fieldErrors: Record<string, string[]>, locale: Locale): Record<string, string[]> {
  if (locale === "fr") return fieldErrors;
  return Object.fromEntries(
    Object.entries(fieldErrors).map(([field, messages]) => [field, messages.map((m) => translateServerMessage(m, locale))]),
  );
}

/** For the test that checks every French message of the sources is translated. */
export function hasTranslation(message: string): boolean {
  return Object.values(EXACT).every((sentences) => message in sentences) || PATTERNS.some(({ french }) => french.test(message));
}
