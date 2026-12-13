# Authentification et permissions — Marketplace automobile Djibouti

Dernière mise à jour : 22 novembre 2026 (prompt 04).

Ce document dit qui peut faire quoi, et comment le serveur le vérifie. Il complète la matrice des
droits de `requirements.md` (section 3) par les règles réellement appliquées par le code.

## 1. Principes

- **Trois rôles, pas un de plus** : client, vendeur, administrateur. Un compte a un seul rôle, qui
  ne change jamais (PR-11, confirmée le 22 novembre 2026). Le visiteur anonyme n'est pas un rôle.
- **Tout se décide sur le serveur.** Chaque page, action, route, téléchargement et export interroge
  les mêmes fonctions (`src/modules/identity/policies.ts`). Masquer un bouton ne protège rien.
- **Trois critères** : le rôle, le propriétaire de la ressource, l'état du compte.
- **Ce qui n'est pas à vous n'existe pas.** La ressource d'un autre propriétaire reçoit la même
  réponse qu'une ressource absente (404). Une ressource à soi que l'état du compte interdit reçoit
  un refus explicite (403). Sans session, le serveur demande de se connecter (401).
- **L'état du compte est relu à chaque requête.** Une suspension, une désactivation ou une
  révocation s'applique à la requête suivante, sans attendre la fin d'une session.

## 2. Qui est l'appelant

Le serveur reconstruit l'appelant depuis la base à chaque requête (`resolvePrincipal`). Il existe
cinq cas.

| Appelant | Comment il se présente | Ce qu'il porte |
|----------|------------------------|----------------|
| Visiteur anonyme | Aucune session valide | Rien |
| Client | Session de compte, rôle client | Son identifiant |
| Vendeur | Session de compte, rôle vendeur | Sa société et l'état actuel du compte vendeur |
| Administrateur | Session de compte, rôle administrateur | L'état de sa double authentification dans cette session |
| Inscription vendeur | Session restreinte, ouverte par le code à usage unique (lot 08) | Une seule candidature |

La session d'inscription vendeur n'est pas un compte : elle n'a pas d'utilisateur, n'atteint que
sa candidature et ne donne aucun droit de vendeur. Valider le code n'active rien.

Les deux sortes de session ne se remplacent jamais. Une session de compte est lue par
`resolvePrincipal`, une session d'inscription par `resolveOnboardingSession`, et chacune voyagera
dans son propre cookie (celui de l'inscription arrive au lot 08). Un jeton d'inscription présenté
à la place d'un jeton de compte n'est personne, et inversement.

## 3. Matrice par rôle

| Action | Visiteur | Client | Vendeur | Administrateur |
|--------|----------|--------|---------|----------------|
| Consulter le contenu public | Oui | Oui | Oui | Oui |
| Lire une ressource d'un client (commande, paiement, réclamation, document) | Non | La sienne | Non | Oui |
| Agir au nom d'un client (commander, payer, réclamer, modifier le profil) | Non | Pour lui-même | Non | Oui |
| Lire une ressource d'un vendeur (annonce, vente, reversement, document) | Non | Non | La sienne, selon l'état du compte | Oui |
| Créer ou modifier une ressource d'un vendeur | Non | Non | La sienne, compte actif seulement | Oui |
| Lire ou modifier le dossier d'inscription d'un vendeur | Non | Non | Le sien, selon l'état du compte | Oui |
| Administrer (valider, confirmer un encaissement, exécuter un reversement…) | Non | Non | Non | Oui |
| Lire et marquer ses notifications (lot 21) | Non | Les siennes | Les siennes, quel que soit l'état du compte | Les siennes |
| Voir le journal des e-mails et relancer un événement en échec (lot 21) | Non | Non | Non | Oui |
| Modifier un paramètre (marque, coordonnées, invitation, blocage, moyens de paiement, taux), avec un motif (lot 23) | Non | Non | Non | Oui |
| Lire et exporter le journal d'audit ; voir l'état de la configuration (lot 23) | Non | Non | Non | Oui |
| Suspendre ou réactiver un vendeur, avec un motif (lot 23) | Non | Non | Non | Oui |
| Demander un changement de coordonnées de reversement (lot 23) | Non | Non | Pour sa société, compte actif seulement | Non |
| Valider ou refuser ce changement, avec un motif (lot 23) | Non | Non | Non | Oui |
| Consulter et exporter un rapport (lot 22) | Non | Non (son tableau de bord seulement) | Le sien, si l'état du compte permet de voir les opérations ; ni encaissements, ni frais, ni montants rendus au client | Tous les vendeurs, ou un seul |

Un administrateur n'a ces droits **qu'après la double authentification** dans la session en cours.
Avant, il n'a accès aux données de personne.

## 4. Matrice du vendeur selon l'état de son compte

Source : `sellerAccessFor`, dans `src/modules/identity/policies.ts`.

| État du compte | Voir son dossier | Modifier son dossier | Voir ses opérations | Publier | Vendre |
|----------------|------------------|----------------------|---------------------|---------|--------|
| Inscription en cours | Oui | Oui | Non | Non | Non |
| Validation finale en attente | Oui | Non | Non | Non | Non |
| Corrections demandées | Oui | Oui | Non | Non | Non |
| Actif | Oui | Oui | Oui | Oui, avec modération | Oui |
| Suspendu | Oui | Non | Oui, en lecture seule | Non | Non |
| Refusé | Oui | Non | Oui, en lecture seule | Non | Non |

« Ses opérations » : annonces, ventes, reversements et documents. Un vendeur en attente n'a que
son dossier. Un vendeur suspendu ou refusé garde une lecture seule (BD-07, réponse du 22 novembre
2026) ; l'administrateur termine ses commandes en cours.

## 5. Fichiers privés

Route : `GET /api/files/<identifiant>`. Un fichier n'a pas de droits propres : ils découlent de la
ligne qui le référence (`authorizeFileRead`).

| Fichier | Qui peut le lire |
|---------|------------------|
| Photo de la révision approuvée d'un véhicule publié | Tout le monde |
| Média d'une révision non approuvée, ou d'un véhicule masqué | Le vendeur propriétaire et l'administrateur |
| Document généré | Son destinataire (le client ou le vendeur) et l'administrateur |
| Justificatif d'un paiement, preuve d'une livraison | Le client de la commande et l'administrateur |
| Preuve d'un reversement | Le vendeur payé et l'administrateur |
| Fichier que rien ne référence | L'administrateur seulement |

Le vendeur ne lit ni le justificatif de paiement ni la preuve de livraison de son client. Un
identifiant inconnu, mal formé ou appartenant à quelqu'un d'autre reçoit la même réponse 404. Un
fichier privé n'est jamais mis en cache ; seuls les images et les PDF s'affichent dans le
navigateur, le reste est téléchargé. Hors PDF, le fichier est servi dans un bac à sable
(`Content-Security-Policy: sandbox`) : il ne peut pas s'exécuter comme une page du site.

## 6. Authentification

| Sujet | Règle |
|-------|-------|
| Connexion | Adresse e-mail et mot de passe. Même réponse, dans le même temps, pour un mauvais mot de passe, une adresse inconnue ou un compte sans mot de passe. |
| Mot de passe | 12 caractères au moins. Stocké sous forme d'empreinte scrypt salée, jamais en clair. Si le coût du calcul est relevé plus tard, les empreintes existantes restent valables et sont réécrites à la connexion suivante. |
| Session | Jeton aléatoire dans un cookie `HttpOnly`, `SameSite=Lax`, `Secure` en production. La base ne garde que l'empreinte du jeton. |
| Durée d'une session | Client et vendeur : 7 jours au plus, 24 heures sans activité. Administrateur : 12 heures au plus, 30 minutes sans activité. |
| Déconnexion | Ferme la session en base, puis efface le cookie. « Fermer les autres sessions » est disponible dans la sécurité du compte. |
| Changement de mot de passe | Demande le mot de passe actuel. Ferme toutes les autres sessions et annule les liens de récupération en attente. Laisse une trace d'audit. |
| Récupération d'accès | Lien envoyé par e-mail, valable 30 minutes, utilisable une fois. Demander un nouveau lien annule le précédent. Utiliser le lien ferme toutes les sessions. La réponse est la même, dans le même temps, qu'un compte existe ou non et que l'envoi réussisse ou non : la recherche du compte, la création du lien et l'envoi se font après la réponse. |
| Compte désactivé | Connexion refusée ; les sessions ouvertes cessent de fonctionner à la requête suivante. |
| Essais répétés | Limités pour la connexion, la récupération, le code de double authentification et le mot de passe actuel. Chaque essai est compté **avant** d'être vérifié, puis rendu s'il réussit : une rafale de requêtes simultanées ne passe pas sous la limite. |

Limites actuelles, par fenêtre fixe : connexion, 5 essais par adresse e-mail et 20 par adresse
réseau en 15 minutes ; mot de passe actuel et code de double authentification, 5 essais par compte
en 15 minutes ; récupération, 3 demandes par adresse e-mail et 10 par adresse réseau en 1 heure.

Ces durées et ces limites sont des réglages techniques de sécurité, regroupés dans
`src/modules/identity/settings.ts`. Ce ne sont pas des règles commerciales.

**Récupération d'accès : état réel.** Aucun fournisseur d'e-mails n'est choisi (CT-03). La
récupération est écrite et testée avec un transport de test, mais aucun message ne part. L'écran
l'annonce : « L'envoi d'e-mails n'est pas configuré. »

## 7. Accès renforcé de l'administration

Proposition du cahier (PR-09), retenue le 22 novembre 2026 et réalisée dans ce lot.

- **Second facteur obligatoire** : une application d'authentification (TOTP : Google
  Authenticator, Authy, Microsoft Authenticator…). Sans elle, un administrateur connecté n'accède
  à rien.
- **Première connexion** : l'administrateur configure son application avant tout accès. Le secret
  est chiffré en base avec une clé du serveur (`AUTH_ENCRYPTION_KEY`).
- **À chaque connexion** : le code est redemandé. Un code ne sert qu'une fois. Chaque session qui
  obtient les droits d'administration laisse une trace d'audit.
- **Avant le second facteur, rien** : avec le mot de passe seul, une session d'administrateur ne
  peut ni changer le mot de passe, ni fermer les autres sessions du compte. Un voleur de mot de
  passe ne peut donc pas évincer le vrai administrateur.
- **Codes de secours** : dix codes à usage unique, affichés une seule fois à la configuration.
  Seules leurs empreintes sont stockées. Leur usage laisse une trace d'audit.
- **Session courte** : 12 heures au plus, 30 minutes sans activité.
- **Création** : `pnpm admin:create`, depuis le serveur. Il n'existe ni administrateur ni mot de
  passe par défaut, et les données de démonstration ne donnent aucun mot de passe au compte
  administrateur fictif. Le mot de passe est saisi deux fois, masqué, et ne passe jamais par la
  ligne de commande. Le nouvel administrateur doit se connecter aussitôt pour configurer son
  application : tant que ce n'est pas fait, le mot de passe seul suffit à la configurer.

Pistes non réalisées, à décider plus tard : restreindre l'administration à certaines adresses
réseau, clés matérielles (WebAuthn), permissions internes limitant certains administrateurs,
alerte par e-mail à chaque connexion administrateur (dépend de CT-03).

## 8. Changements sensibles et traces

| Événement | Trace dans `audit_logs` |
|-----------|-------------------------|
| Création d'un administrateur | `identity.admin.created` |
| Changement de mot de passe | `identity.password.changed` |
| Mot de passe redéfini par lien | `identity.password.reset` |
| Activation de la double authentification | `identity.second_factor.enabled` |
| Session d'administrateur validée par l'application | `identity.second_factor.verified` |
| Session d'administrateur validée par un code de secours | `identity.second_factor.recovery_code_used` |
| Relance d'un événement en échec (lot 21) | `notifications.event.retried` |

Aucune trace ne contient de mot de passe, de jeton ni de code. Les traces sont permanentes.

Changements sensibles encore à venir, avec leur lot : adresse e-mail d'un compte (nouvelle
vérification, lot 09), coordonnées de reversement (nouvelle version à valider, lot 09),
suspension et réactivation d'un vendeur, désactivation d'un compte (lot 23).

## 9. Ce que prouvent les tests

| Preuve demandée | Tests |
|-----------------|-------|
| Vendeur A contre vendeur B | `tests/unit/identity-policies.test.ts` › resources of a seller ; `tests/integration/identity/file-access.test.ts` |
| Client A contre client B | `tests/unit/identity-policies.test.ts` › resources of a customer ; `tests/integration/identity/file-access.test.ts` |
| Accès direct par identifiant | `tests/integration/identity/file-access.test.ts` › a file nothing points to, or an identifier that is not one |
| Téléchargement privé | `tests/integration/identity/file-access.test.ts` (document, justificatif de paiement, photo en attente, photo masquée) ; `tests/integration/customers/documents.test.ts` (lot 20 : un document du client refusé à un autre client et au vendeur ; un relevé refusé au client, à un autre vendeur et au visiteur, même avec l’adresse du fichier) |
| Sessions après suspension | `tests/integration/identity/authentication.test.ts` › sessions › stop working at once when the account is disabled ; carry the state of the seller account as it is now |
| Compte en attente limité à son dossier | `tests/unit/identity-policies.test.ts` › seller account states ; do not exist yet for a seller whose account is… |
| Administrateur sans second facteur | `tests/unit/identity-policies.test.ts` › administration ; `tests/integration/identity/second-factor.test.ts` |
| Session d'inscription séparée du compte | `tests/unit/identity-policies.test.ts` › the registration session ; `tests/integration/schema/authentication.test.ts` › sessions ; `tests/integration/identity/abuse.test.ts` › the registration session and the account session |
| Rafale de requêtes simultanées | `tests/integration/identity/abuse.test.ts` › attempt counters ; a burst of sign-in attempts |
| Mot de passe d'administrateur volé | `tests/integration/identity/abuse.test.ts` › an administrator session that has not passed the second factor |
| Liens de récupération | `tests/integration/identity/abuse.test.ts` › recovery links |
| Adresse réseau forgée | `tests/unit/client-ip.test.ts` |
| Sonde de santé appelée en boucle | `tests/integration/health.test.ts` › createHealthProbe |
| Création d'un administrateur sans terminal | `tests/integration/identity/create-admin-script.test.ts` |
| Paramètres, audit, suspension (lot 23) | `tests/integration/operations/settings.test.ts` (paramètres refusés au client, motif obligatoire, journal et export refusés au client, secrets masqués, état de la configuration sans valeur du serveur) ; `tests/integration/operations/sellers.test.ts` (suspension refusée au vendeur et au client ; vendeur suspendu sans nouvelle annonce ni vente ; commandes en cours traitées par l'équipe ; changement de coordonnées refusé au vendeur suspendu, décision refusée au vendeur) |
| Exports et rapports (lot 22) | `tests/integration/reports/reports.test.ts` › a seller's report (sa société seulement, même si un autre vendeur est demandé ; refus au client, au visiteur, à l'administrateur sans second facteur et au vendeur sans accès aux opérations) ; the exports (export d'un vendeur sans les lignes ni le nom d'un autre) |
| Notifications privées (lot 21) | `tests/integration/notifications/notifications.test.ts` › the notification centre (lecture par A sans effet pour B ; notification d'un autre introuvable ; visiteur, administrateur sans second facteur et session d'inscription refusés) ; security messages and the delivery log (journal réservé à l'équipe) |

## 10. Limites

- Les services métier (annonces, commandes, paiements) n'existent pas encore. La matrice est
  prouvée sur les règles elles-mêmes et sur les téléchargements ; chaque lot suivant devra appeler
  ces règles et ajouter ses propres tests de cloisonnement.
- **Adresse réseau de l'appelant.** L'en-tête `X-Forwarded-For` peut être écrit par n'importe qui.
  Le serveur n'en croit que la partie ajoutée par ses propres relais, dont le nombre est déclaré
  dans `TRUSTED_PROXY_HOPS`. Une adresse IPv6 est comptée par réseau (/64). Tant que
  l'hébergement n'est pas choisi, cette valeur vaut 0 : l'adresse est alors inconnue et les
  limites par adresse réseau ne s'appliquent pas. Seules les limites par adresse e-mail et par
  compte protègent. La production refuse de démarrer sans cette valeur, même égale à 0.
- **Sans limite par adresse réseau, la connexion reste coûteuse à attaquer en masse.** Quelqu'un
  qui essaie des milliers d'adresses e-mail différentes n'est freiné par aucun compteur commun :
  chaque essai coûte un calcul d'empreinte au serveur et une ligne de compteur. Aucun compte n'est
  exposé, mais le serveur peut ralentir. La parade dépend de l'hébergement : déclarer les relais,
  ou limiter le débit devant l'application. À traiter au lot 25.
- **Blocage par un tiers.** Les essais étant comptés par adresse e-mail, quelqu'un qui échoue
  volontairement cinq fois bloque la connexion de ce compte pendant un quart d'heure au plus, et
  peut recommencer. Cela vaut aussi pour un administrateur. C'est le prix d'une limite qui tient
  face aux rafales ; le blocage cesse seul.
- **Lien de récupération annulé par un tiers.** Un seul lien est valable par compte. Quelqu'un
  qui connaît l'adresse e-mail peut en demander un nouveau juste après le titulaire, ce qui
  annule le lien que celui-ci vient de recevoir, dans la limite de 3 demandes par heure.
- **Travail après la réponse.** La récupération repose sur la capacité de l'hébergement à
  terminer un travail après avoir répondu. À vérifier quand l'hébergement sera choisi.
- **Fenêtres fixes.** Autour d'un changement de fenêtre, un appelant peut obtenir jusqu'au double
  de la limite. Les compteurs de plus d'un jour sont supprimés au fil de l'eau.
- **Relèvement futur du coût des empreintes.** Entre le relèvement et la reconnexion de chacun,
  un compte ancien répondra un peu plus vite qu'une adresse inconnue. Sans objet aujourd'hui :
  toutes les empreintes ont le même coût.
- **Dossier d'un vendeur en attente (lot 09).** Les pièces justificatives d'une inscription
  n'existent pas encore. Quand elles arriveront, leur lecture devra passer par la règle
  `viewSellerDossier`, et non par celle des opérations du vendeur.
- La politique de contenu des pages n'autorise plus aucun script en ligne depuis le lot 05
  (jeton par requête, voir `architecture.md`, section 7).
- La création de compte client et la vérification de son adresse e-mail arrivent au lot 13.
- Un administrateur qui perd à la fois son application et ses codes de secours ne peut être
  rétabli que par une intervention en base : aucune commande n'est encore prévue pour cela.
