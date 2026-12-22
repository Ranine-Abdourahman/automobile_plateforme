# Architecture — Marketplace automobile Djibouti

Dernière mise à jour : 22 novembre 2026 (prompt 04). Architecture proposée puis validée par le
porteur du projet le 18 novembre 2026. Le modèle de données est décrit dans `data-model.md` et
`data-dictionary.md`.

Elle est dimensionnée pour une petite équipe : une seule application, une seule base, aucun
service tiers obligatoire pour développer.

## 1. Pile et versions

Versions vérifiées le 18 novembre 2026 sur le registre npm et installées telles quelles.

| Élément | Version | Vérification |
|---------|---------|--------------|
| Node.js | 22.18 minimum | Exigé par Prisma 7.10 (`^22.18.0`) ; Next.js demande 20.9 |
| pnpm | 10.14.0 | Fixé dans `package.json` |
| Next.js (App Router, Turbopack) | 16.4.6 | Dernière version publiée ; documentation livrée avec le paquet |
| React | 19.3.1 | Compatible avec Next.js 16.4.6 |
| TypeScript | 5.9.3 | Mode strict |
| PostgreSQL | 18 | Serveur local embarqué 18.6 |
| Prisma (client, CLI, adaptateur `pg`) | 7.10.1 | Dernière version stable |
| Tailwind CSS | 4.3.5 | Via `@tailwindcss/postcss`, comme le prescrit la documentation Next.js |
| zod | 4.6.7 | Validation de toutes les entrées externes |
| pino | 10.4.0 | Journalisation structurée |
| Vitest | 5.1.0 | Tests unitaires et d'intégration |
| ESLint | 9.39.5 | Avec `eslint-config-next` 16.4.6 |

### Versions plus récentes écartées

| Version | Raison |
|---------|--------|
| TypeScript 7.0 | `typescript-eslint` 8.73 n'accepte que `>=4.8.4 <6.1.0`. Le linter ne fonctionnerait plus. |
| Prisma 8 | Encore en version candidate (`8.0.0-rc`), bien que l'étiquette `latest` du registre pointe dessus. |
| ESLint 10 | Compatibilité de l'ensemble des greffons de `eslint-config-next` non vérifiée. ESLint 9 est signalé comme obsolète par le registre : à réévaluer à la prochaine mise à jour de Next.js. |

La configuration Prisma 7 (générateur `prisma-client`, adaptateur `pg`, `prisma.config.ts`) reprend
un montage déjà en service avec ces mêmes versions. Elle n'a pas été relue dans la documentation en
ligne de Prisma ; son bon fonctionnement est établi par les tests d'intégration de ce dépôt.

## 2. Structure du dépôt

```
src/
  app/          Routes Next.js. Aucune règle métier : une route valide l'entrée,
                appelle un module, renvoie le résultat. _auth/ lit la session et
                porte les actions de connexion ; _ui/ les composants partagés.
  proxy.ts      Renvoie vers la connexion un visiteur sans cookie de session
                (l'ancien « middleware » de Next.js). Simple confort, pas une protection.
  modules/      Règles métier, une par domaine. Testables sans interface.
  core/         Socle technique partagé, sans connaissance du métier.
  generated/    Client Prisma généré (non commité).
prisma/         Schéma, migrations SQL et données fictives (seed.ts, seed/).
scripts/        Base locale, worker, contrôle des services.
tests/unit/     Tests sans base de données.
tests/integration/  Tests sur une base PostgreSQL réservée. schema/ prouve les règles
                    de la base ; fixtures.ts construit les données de test.
docs/           Exigences, décisions, architecture, avancement.
```

### Modules métier

Chaque module est créé par le premier lot qui en a besoin. Il expose une seule porte d'entrée,
`src/modules/<nom>/index.ts`.

| Module | Responsabilité | Lots |
|--------|----------------|------|
| `identity` | Utilisateurs, sessions, rôles, droits | 04 |
| `sellers` | Candidature, invitation, OTP, dossier, activation, suspension | 06 à 09 |
| `catalog` | Référentiels, véhicules, médias, révisions, modération, catalogue public | 10 à 12 |
| `commerce` | Demandes, devis versionnés, réservations, commandes | 13, 14 |
| `finance` | Paiements, commissions, écritures vendeur, reversements, remboursements | 15 à 17, 19 |
| `logistics` | Enlèvement, livraison, preuves, incidents, réclamations | 18, 19 |
| `documents` | Documents générés et téléchargements privés | 20 |
| `notifications` | Notifications internes, e-mails, journal des envois | 21 |
| `reports` | Tableaux de bord par rôle, définitions des indicateurs, exports Excel et PDF | 22 |
| `operations` | Identité et coordonnées de la plateforme, état de la configuration, journal d'audit et son export, page des paramètres | 23 |

`src/modules/event-handlers.ts` liste les réactions aux événements métier (voir section 4).

### Règles de dépendance, contrôlées par ESLint

| Depuis | Interdit |
|--------|----------|
| `src/core` | Importer un module métier ou une route |
| `src/modules` | Importer une route, Next.js ou React ; importer l'intérieur d'un autre module |
| `src/app` | Importer l'intérieur d'un module au lieu de sa porte d'entrée |

À l'intérieur d'un module, les fichiers s'importent par chemin relatif. `pnpm lint` échoue sur
toute violation écrite avec l'alias `@/`, et sur tout import relatif de `src/core` vers un module.
Un import relatif d'un module vers l'intérieur d'un autre n'est pas détecté : c'est une convention
à respecter en revue.

## 3. Règles transverses

### Configuration

`src/core/config/env.ts` valide les variables d'environnement avec zod, une seule fois. Le message
d'erreur cite le nom des variables et la raison, jamais leur valeur. La validation s'exécute au
démarrage du serveur (`src/instrumentation.ts`) : une configuration invalide est écrite dans les
journaux et le serveur répond 500 à toutes les requêtes (constaté avec `next start` 16.4.6).

Le build ne demande aucune variable ni aucun secret. Il lit seulement `APP_NAME`, s'il est défini,
pour le titre des pages.

### Validation serveur

Toute entrée externe (formulaire, paramètres d'URL, corps de requête) passe par
`parseInput(schema, input)`. La fonction renvoie la valeur typée ou lève une `ValidationError`
dont les messages sont rangés par champ (`contact.email`). Une erreur qui concerne l'entrée
entière est rangée sous `_form`. La validation dans le navigateur est un confort, jamais une
garantie.

### Erreurs

| Classe | Statut | Usage |
|--------|--------|-------|
| `ValidationError` | 400 | Entrée invalide |
| `UnauthorizedError` | 401 | Pas de session |
| `ForbiddenError` | 403 | Droit insuffisant |
| `NotFoundError` | 404 | Ressource absente ou hors du périmètre de l'utilisateur |
| `ConflictError` | 409 | État incompatible : unité déjà réservée, doublon, rejeu |
| `BusinessRuleError` | 422 | Règle métier, y compris une fonction désactivée faute de décision |
| `ServiceUnavailableError` | 503 | Service externe absent ou non configuré |

Leurs messages sont rédigés pour l'utilisateur, en français. `toErrorResponse` (routes) et
`toActionFailure` (actions serveur) les convertissent. Toute autre erreur devient un message
générique, et ces deux fonctions l'écrivent elles-mêmes dans les journaux : aucun appelant ne peut
oublier de le faire.

### Pagination

`paginationSchema` lit `page` et `pageSize` depuis une URL. Valeurs par défaut : page 1, 20 lignes.
Maximums : 100 lignes par page et page 10 000 ; au-delà la requête est refusée. `toSkipTake` et
`buildPage` font le reste.

### Journalisation

`logger` (pino) écrit des lignes JSON. Les champs `password`, `passwordHash`, `token`,
`accessToken`, `refreshToken`, `otp`, `otpCode`, `secret`, `authorization` et `cookie` sont
masqués au premier niveau et jusqu'à deux niveaux en dessous (`req.headers.authorization`).
Au-delà, rien n'est masqué : on ne journalise pas un objet profond en entier. Aucun `console.log`.

### Authentification et droits

Le détail fonctionnel est dans `permissions.md`. Côté code :

- **Qui appelle.** `getPrincipal()` (`src/app/_auth/session.ts`) lit le cookie de session et
  interroge la base, une fois par requête. Il renvoie l'appelant : visiteur, client, vendeur avec
  l'état actuel de son compte, ou administrateur avec l'état de sa double authentification. Rien
  n'est gardé en mémoire entre deux requêtes. La session restreinte d'une inscription vendeur se
  lit ailleurs (`resolveOnboardingSession`, autre cookie, lot 08) : elle ne passe jamais pour un
  compte.
- **Entrée des espaces.** `requireCustomer()`, `requireSeller()`, `requireAdministrator()` et
  `requireAccount()` ouvrent une page privée ou redirigent. Un autre rôle reçoit un 404.
  `requireVerifiedAccount()` ouvre les réglages du compte : un administrateur doit d'abord avoir
  passé la double authentification.
- **Droits.** Toute décision passe par `can`, `assertCan`, `assertAdministrator` et
  `assertActiveSeller` du module `identity`. Un service métier reçoit l'appelant en paramètre et
  appelle ces fonctions avant de lire ou d'écrire : jamais de contrôle fait seulement dans une page.
- **Actions.** Chaque fonction exportée d'un fichier `"use server"` est une adresse publique : elle
  valide son entrée avec zod, relit l'appelant, puis appelle le module. Elle n'accepte jamais un
  identifiant d'utilisateur venu du formulaire.
- **Essais répétés.** `takeAttempt` (`src/core/security/rate-limit.ts`) compte l'essai en base en
  une seule instruction, puis décide d'après le compte obtenu ; `releaseAttempt` rend l'essai
  quand il réussit. Compter après avoir vérifié laisserait passer une rafale de requêtes
  simultanées. Le compte vaut pour toutes les instances du serveur.
- **Adresse de l'appelant.** `clientIpFrom` (`src/core/security/client-ip.ts`) ne lit dans
  `X-Forwarded-For` que l'entrée ajoutée par nos propres relais, selon `TRUSTED_PROXY_HOPS`. Une
  adresse IPv6 est ramenée à son réseau (/64). Le résultat ne sert qu'aux compteurs, jamais à
  accorder un droit.
- **Traces.** `recordAudit(tx, …)` (`src/core/audit/audit-log.ts`) écrit la trace dans la même
  transaction que l'action sensible.
- **Secrets.** Mots de passe : empreinte scrypt, dont les paramètres sont écrits à côté de
  l'empreinte (relever le coût plus tard ne casse aucun compte). Jetons de session et de
  récupération, codes de secours : empreinte SHA-256 d'une valeur aléatoire longue. Secret de la
  double authentification : chiffré avec `AUTH_ENCRYPTION_KEY` et lié à son compte (copié sur une
  autre ligne, il ne se déchiffre plus). Aucun n'est écrit dans les journaux ni dans l'audit.
- **Travail après la réponse.** Une demande de récupération d'accès ne fait que compter l'essai ;
  la recherche du compte, la création du lien et l'envoi passent par `after` de Next, une fois la
  réponse rendue. Sur un hébergement sans serveur, la plateforme doit prolonger l'exécution
  jusqu'à la fin de ce travail (`waitUntil`) ; à vérifier quand l'hébergement sera choisi.

Trois variables s'ajoutent, toutes obligatoires en production : `APP_URL`, l'adresse publique du
site, seule source des liens envoyés par e-mail (jamais l'en-tête de la requête) ;
`AUTH_ENCRYPTION_KEY`, 32 octets en base 64, à générer une fois par environnement et à ne plus
changer : la changer rendrait illisibles les secrets déjà enregistrés ; `TRUSTED_PROXY_HOPS`, le
nombre de relais placés devant l'application. Hors production elle vaut 0 par défaut : l'en-tête
`X-Forwarded-For` n'est alors pas cru du tout. En production elle doit être écrite, même à 0,
pour que ce soit un choix et non un oubli.

### Montants

Un montant est un nombre entier d'unités mineures (`bigint`) accompagné de sa devise : centimes
pour une devise à deux décimales, unités entières pour le franc Djibouti, qui n'a pas de
subdivision. `src/core/money/money.ts` fournit le type `Money` et les seules opérations permises.

- Aucun nombre à virgule flottante, ni en base ni dans le code.
- Additionner ou soustraire deux devises différentes lève une erreur : il n'existe pas de
  conversion tant que BD-11 n'est pas tranchée.
- `parseDecimalAmount` lit une saisie (« 1 000 000 », « 1234,56 ») sans jamais arrondir : un
  montant qui a plus de décimales que sa devise est refusé.
- `formatMoney` affiche toujours le code de la devise à côté du montant.

Le nombre de décimales d'une devise vient de la table de référence des devises, pas du code.

### Dates

Les instants sont stockés en UTC. Tout ce qui est montré à une personne passe par
`src/core/time/display-time.ts`, qui applique le fuseau `Africa/Djibouti` quel que soit celui du
serveur ou du navigateur. Les tests tournent volontairement dans un fuseau éloigné
(`America/Los_Angeles`) pour révéler tout usage de l'heure locale de la machine.

### Base de données

- Tables en `snake_case` au pluriel, colonnes en `snake_case` au singulier.
- Clés primaires UUID v7. `NOT NULL` par défaut. Clés étrangères avec `ON DELETE` explicite.
- Instants en `TIMESTAMPTZ`, stockés en UTC. L'affichage se fait selon `Africa/Djibouti`.
- Les contraintes `CHECK`, les index uniques partiels et les déclencheurs sont écrits à la main
  dans le SQL des migrations, sous un nom stable. Prisma les ignore : la comparaison du schéma et
  de la base reste vide.
- Une écriture refusée par la base porte le nom de la règle. `readConstraintViolation`
  (`src/core/db/constraint-violation.ts`) le lit ; le service le traduit en erreur métier.
- Les références publiques (`PAI-7K3M9Q2X`) viennent de `generatePublicReference`
  (`src/core/references/public-reference.ts`). Le numéro d'une commande (`DJ00001TO`) vient de
  `nextOrderNumber` (`src/modules/sales/order-numbers.ts`), dans la transaction qui la crée.
- Les langues du site sont listées une seule fois, dans `src/core/i18n/language.ts` (français,
  anglais, chinois simplifié). Un texte manquant dans une langue ne compile pas.
- Les migrations sont des fichiers SQL relus et commités. Elles sont uniquement additives une
  fois appliquées : on n'édite pas une migration déjà jouée et on ne réinitialise aucune base.
- Une migration ne crée aucune donnée : devises, moyens de paiement, taux, frais et délais sont
  des lignes saisies ensuite, jamais des valeurs par défaut.
- Une migration se met au point sur une base jetable, puis s'applique une seule fois à la base de
  développement.
- Les tables vivent dans le schéma PostgreSQL `public`. Les fonctions de garde fixent leur chemin
  de recherche sur ce schéma, pour qu'une table temporaire homonyme ne puisse pas les tromper :
  l'hébergement ne doit donc pas installer l'application dans un autre schéma (BD-12).

Le détail des tables est dans `data-dictionary.md` ; les garanties de la base et les scénarios
concurrents sont dans `data-model.md`.

### Transactions

`withTransaction(work, options)` exécute `work` dans une transaction : tout est validé ensemble, ou
rien. Deux options :

- `isolationLevel` : niveau par défaut de PostgreSQL, ou `Serializable` pour le stock et l'argent.
- `maxAttempts` : 3 par défaut. Une transaction qui perd un conflit de sérialisation ou un
  interblocage est rejouée. Si le conflit persiste, l'appelant reçoit une `ConflictError` (409) et
  non une erreur technique. Toute autre erreur est relancée telle quelle, sans seconde exécution.

Conséquence : `work` ne touche que la base. Pas d'e-mail, pas de fichier, pas d'appel externe. Pour
déclencher un effet après la transaction, elle écrit un événement.

Constat fait sur Prisma 7.10 avec l'adaptateur `pg` : un conflit de sérialisation n'arrive pas sous
le code `P2034` mais sous la forme d'une `DriverAdapterError` dont la cause porte le SQLSTATE
`40001`. `isWriteConflict` reconnaît les deux formes.

## 4. Événements métier après validation en base

Mécanisme : une boîte d'envoi transactionnelle (table `outbox_events`).

1. Le module écrit le changement métier et son événement dans la même transaction
   (`enqueueEvent(tx, …)`). Si la transaction échoue, l'événement n'existe pas.
2. Après validation, le worker (`pnpm worker`) prend les événements dus un par un et appelle leur
   gestionnaire, déclaré dans `src/modules/event-handlers.ts` (`buildEventHandlers()`, qui leur
   fournit les services dont ils ont besoin, comme le transport d'e-mails). Le verrou d'un
   événement démarre juste avant son propre gestionnaire.

   Premiers événements (lot 06) : `admissions.application.received` (notification des
   administrateurs, puis accusé de réception), `admissions.application.info_requested` et
   `admissions.application.rejected` (e-mail au candidat). Sans fournisseur d'e-mails (CT-03),
   l'envoi échoue : l'événement est retenté puis marqué `FAILED`, et la fiche de la candidature
   l'affiche. La candidature n'est jamais touchée. Le worker doit tourner pour que quoi que ce soit
   parte ; en développement : `pnpm worker --once`.
3. Succès : l'événement passe à `DONE` et perd ses champs `sealed…` (lot 21). Échec : il est remis
   en file avec un délai qui double à chaque tentative (30 secondes, puis 1 minute, jusqu'à 1 heure).
   Après 8 tentatives il passe à `FAILED` ; un administrateur le voit dans Administration > Envois
   et peut le relancer (trace `notifications.event.retried`).
4. Notifications (lot 21) : chaque gestionnaire passe par `announce()` du module
   `notifications`. Les notifications internes sont déposées d'abord (elles ne dépendent d'aucun
   service extérieur), puis chaque e-mail part par `deliverMail()`, qui écrit une ligne dans
   `email_deliveries` avant l'essai et la règle après : un e-mail déjà `SENT` ne repart jamais,
   même si l'événement est rejoué ou repris. Toutes les adresses sont essayées même si l'une
   échoue ; l'erreur est relancée à la fin pour que l'événement soit repris avec ses limites.
   Les messages de sécurité (code, invitation, lien de réinitialisation) ne vont jamais dans le
   centre de notifications, et aucun texte d'e-mail n'est conservé.

| Garantie | Moyen |
|----------|-------|
| Pas de notification pour un changement annulé | Même transaction que le changement |
| Pas de perte après une panne | L'événement est en base avant tout envoi |
| Reprise après l'arrêt brutal d'un worker | Un verrou vieux de plus de 5 minutes est repris |
| Deux workers ne prennent jamais le même événement au même moment | `FOR UPDATE SKIP LOCKED` |
| Un worker dépassé ne peut plus modifier l'état d'un événement repris | Chaque prise incrémente `attempts`, qui sert de jeton de verrou |
| Pas de doublon sur une requête rejouée | Clé `dedupe_key` unique |
| Pas de notification ni d'e-mail en double sur un événement rejoué | Clé `<type>:<événement>` par lecteur ; ligne `email_deliveries` par `<événement>:<motif>:<adresse>` |

Limites à connaître :

- La livraison a lieu **au moins une fois** et sans ordre garanti. Chaque gestionnaire doit pouvoir
  être rejoué sans effet supplémentaire.
- Un gestionnaire qui dure plus de 5 minutes voit son événement repris par un autre worker : il
  est alors exécuté deux fois. Un gestionnaire doit rester court.
- Un type d'événement sans gestionnaire reste en attente ; il n'est ni perdu ni marqué traité.
- La charge utile ne contient que des identifiants et des faits. Jamais de secret ni de code OTP.
- Le message d'erreur d'un gestionnaire est conservé (500 caractères) et journalisé : un
  gestionnaire ne doit pas y mettre de donnée sensible.
- Les événements traités ne sont pas purgés. La durée de conservation relève du lot 23.
- Si la base tombe pendant l'enregistrement d'un résultat, le traitement s'arrête ; le délai de
  verrou remet l'événement en file.
- Ces délais et ce nombre de tentatives sont des réglages techniques, pas des règles commerciales.
- Si le processus s'arrête entre l'acceptation d'un e-mail par le service SMTP et l'écriture de
  `SENT`, la reprise renvoie cet e-mail : c'est le seul doublon possible.

Aucun événement métier n'existe avant le lot 06 : le registre des gestionnaires est vide et le
worker n'a rien à délivrer.

### Rapports et exports (lot 22)

Un rapport est calculé à la demande à partir des opérations, jamais stocké : la page, l’export
Excel et l’export PDF sont faits du même objet `Report`, donc ils concordent. Les périodes sont
des jours calendaires de Djibouti (UTC+3), en intervalle semi-ouvert. Le fichier Excel est écrit
par `src/core/export/xlsx.ts` (format Office Open XML, compression de Node, sans dépendance) : aucune
formule n’est jamais écrite, un texte commençant par « = » reste un texte. Le PDF réutilise le
rendu des documents du lot 20. Les droits sont vérifiés par le module à partir de la session : un
vendeur reçoit sa société quelle que soit l’adresse demandée, page comme export.

### Paramètres, audit et exploitation (lot 23)

Les paramètres publics (marque, coordonnées, durées, moyens de paiement) sont des lignes de
`platform_settings` ou des référentiels, modifiés par un administrateur avec un motif ; les secrets
restent dans l'environnement du serveur et ne sont jamais renvoyés à une page (l'état de la
configuration ne donne que « en place », « manquant » ou « provisoire »). Le nom de la plateforme
est lu par `src/core/settings/platform-identity.ts` (repli sur `APP_NAME`), une fois par requête.
Un changement de paramètre s'applique aux opérations suivantes : les dates de fin, taux et
montants déjà écrits avec une opération ne sont jamais recalculés.

Sauvegarde et restauration : `src/core/backup/logical-backup.ts`, appelé par `pnpm ops:backup` et
`pnpm ops:restore` (procédure dans `docs/operations.md`). Sauvegarde logique par le pilote
PostgreSQL, sans pg_dump : un instantané cohérent, un fichier par table, une empreinte par fichier et
par table, vérifiées avant toute écriture et avant la validation de la restauration.

## 5. Services externes

Chaque service passe par une interface. Un service non configuré lève une
`ServiceUnavailableError` ; il ne renvoie jamais un faux succès.

| Service | Interface | État |
|---------|-----------|------|
| Base de données | `getDb()` | Opérationnelle en local et en test |
| E-mail | `MailTransport` | `MAIL_TRANSPORT=smtp` : tout service SMTP (lot 21, CT-03), délais de 10 s à la connexion et 30 s d'inactivité, TLS obligatoire par défaut. `disabled` par défaut : chaque envoi échoue explicitement. Fournisseur à choisir |
| Stockage privé | `ObjectStorage` | Pilote `local` pour le développement et les tests. Service de production à choisir (CT-04) avant la mise en service |
| Paiement | Aucune | Dépend de BD-03 (lot 15) |
| Double authentification | Clé `AUTH_ENCRYPTION_KEY` | Sans la clé, la configuration échoue avec une erreur explicite ; obligatoire en production |

Le dépôt d'un fichier refuse d'écraser un objet existant : remplacer un document demande une
suppression explicite. Les clés sont construites par l'application, jamais reprises d'un nom de
fichier d'utilisateur. Elles sont en minuscules, sans point final ni nom réservé par Windows, et
ne peuvent pas sortir du dossier racine : deux clés valides ne désignent jamais le même fichier,
quel que soit le système. Le pilote `local` n'écrit pas de façon atomique : une panne en cours
d'écriture peut laisser un fichier tronqué. Il est réservé au développement et aux tests.

`pnpm services:check` affiche l'état réel. `GET /api/health` répond 200 si la base répond, 503
sinon, sans cache HTTP et sans rien révéler de la configuration. La route est publique : pour
qu'un appel en boucle ne charge pas la base, une réponse de la base sert tous les appelants
pendant deux secondes. Un processus du serveur interroge donc la base au plus une fois toutes les
deux secondes pour cette route, et la sonde de l'hébergeur n'est jamais refusée.

## 6. Environnements

| Environnement | Base | Fichiers | E-mail | Configuration |
|---------------|------|----------|--------|---------------|
| Local | `marketplace_dev`, serveur embarqué, port 5434. Données fictives par `pnpm db:seed` | Dossier `.storage` | Non configuré | Fichier `.env` non commité |
| Test | `marketplace_test`, vidée avant chaque test | Dossier temporaire | Non configuré | `TEST_DATABASE_URL` ; le nom de la base doit finir par `_test` et son utilisateur être superutilisateur |
| Production | À définir avec l'hébergement (BD-12) | À définir (CT-04) | À définir (CT-03) | Variables fournies par l'hébergeur |

En production, le worker doit tourner en continu ou être lancé à intervalle régulier avec
`pnpm worker --once`. Le choix dépend de l'hébergement (BD-12).

## 7. Sécurité déjà en place

- En-têtes sur toutes les réponses : interdiction d'encadrement, `nosniff`, politique de référent,
  HSTS. L'en-tête `X-Powered-By` est retiré.
- Politique de contenu des pages (lot 05, `src/proxy.ts` et
  `src/core/security/content-security-policy.ts`) : un jeton aléatoire (nonce) neuf à chaque
  requête. Seuls les scripts et les styles qui le portent s'exécutent ; Next.js le pose sur les
  siens. Aucun script ni style en ligne n'est autorisé en production ; le développement ajoute ce
  que l'outil d'erreurs de React demande (`eval`, styles en ligne). Toutes les pages sont rendues à
  chaque requête (la mise en page racine lit le cookie de langue), ce qu'un jeton exige. Les routes
  `/api` ont une politique fixe, sans rien en ligne (`next.config.ts`).
- Sessions en base, révocables ; cookie `HttpOnly`, `SameSite=Lax`, et en production `Secure` avec
  le préfixe `__Host-`. Double authentification obligatoire pour les administrateurs.
- Essais limités sur la connexion, la récupération d'accès, les codes et la route de santé.
- Aucun secret dans le dépôt : `.env` est ignoré par Git, `.env.example` ne contient aucune valeur.
- Indexation par les moteurs désactivée tant que le catalogue public n'existe pas (lot 12).

## 8. Reporté aux lots suivants

| Sujet | Lot | Décision liée |
|-------|-----|---------------|
| Politique de contenu avec jeton par requête sur les espaces privés | 05 | |
| Création de compte client, vérification de l'adresse e-mail | 13 | CT-03 |
| Permissions internes des administrateurs, désactivation et suspension depuis l'interface | 23 | |
| Composants d'interface, langues, textes traduisibles | 05 | BD-11 |
| Service de stockage de production | 09 au plus tard | CT-04 |
| Hébergement, planification du worker, sauvegardes | 23, 25 | BD-12 |
