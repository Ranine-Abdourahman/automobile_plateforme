# Avancement — Marketplace automobile Djibouti

Dernière mise à jour : 19 novembre 2026 (prompt 03).

## État des lots

Les numéros sont ceux des prompts du Guide de réalisation v2.0. Un lot ne démarre que lorsque ses
prérequis sont réellement livrés. Les décisions listées sont celles de `business-decisions.md`.

| Lot | Contenu | Prérequis | Décisions nécessaires | État |
|-----|---------|-----------|-----------------------|------|
| 01 | Cadrage et décisions métier | Cahier v2.0 | Aucune | Fait le 17 novembre 2026, accepté par le porteur le 18 |
| 02 | Architecture et environnement | 01 | CT-02, CT-06 tranchés ; CT-03 et CT-04 restent ouverts sans bloquer | Fait le 18 novembre 2026, à vérifier par le porteur |
| 03 | Schéma de données et contraintes | 01, 02 | Aucune pour modéliser ; PR-07 et PR-11 à PR-16 à confirmer | Fait le 19 novembre 2026, à vérifier par le porteur |
| 04 | Authentification et contrôle des accès | 03 | CT-05 ; PR-11 ; BD-07 pour les accès après suspension | Non démarré |
| 05 | Système visuel et navigation | 02, 04 | BD-11 pour les langues ; BD-12 pour la marque | Non démarré |
| 06 | Candidature publique des vendeurs | 04, 05 | Aucune | Non démarré |
| 07 | Acceptation et invitation par e-mail | 06 | CT-03, CT-07 | Non démarré |
| 08 | Vérification OTP et accès au formulaire | 07 | CT-07 | Non démarré |
| 09 | Dossier vendeur et validation finale | 08 | BD-07 pour les pièces ; CT-04 | Non démarré |
| 10 | Référentiels et formulaires véhicules | 03, 05 | BD-08 pour figer les catégories | Non démarré |
| 11 | Annonces vendeur, médias et modération | 09, 10 | BD-08 pour la règle de modération ; CT-04 | Non démarré |
| 12 | Catalogue public et fiches détaillées | 11 | Aucune | Non démarré |
| 13 | Compte client, demandes et devis | 04, 12 | BD-04 et BD-11 pour un total définitif | Non démarré |
| 14 | Réservations et commandes concurrentes | 13 | BD-05 | Bloqué par décision |
| 15 | Encaissements de la plateforme | 14 | BD-03 | Bloqué par décisions |
| 16 | Commissions et écritures vendeurs | 15 | BD-01 | Bloqué par décisions |
| 17 | Reversements aux vendeurs | 16 | BD-02 | Bloqué par décisions |
| 18 | Enlèvement, transport et livraison | 14, 15 | BD-04 | Bloqué par décisions |
| 19 | Annulations, litiges et remboursements | 15 à 18 | BD-06 | Bloqué par décisions |
| 20 | Documents et téléchargements | 13 à 19 | BD-10, BD-12 | Bloqué par décisions |
| 21 | Notifications fiables et tâches de fond | 06 à 20 | CT-03, CT-06 | Non démarré |
| 22 | Tableaux de bord et exports | 16 à 21 | BD-11 pour toute conversion | Non démarré |
| 23 | Paramètres, audit et exploitation | 04 et modules métier | Aucune | Non démarré |
| 24 | Recette fonctionnelle et sécurité | 01 à 23 | Aucune | Non démarré |
| 25 | Préproduction et préparation du lancement | 24 | Toutes les décisions bloquantes | Non démarré |
| 26 | Extensions et intégrations optionnelles | Version initiale validée | Extension choisie | Hors première version |
| 27 | Reprise du projet et correction ciblée | À toute reprise | Aucune | Utilisable à tout moment |

Les lots 02 à 13 peuvent avancer sans réponse aux décisions financières. Le lot 14 est le premier
à exiger une décision commerciale (BD-05).

Code livré à ce jour : le socle technique du lot 02, puis le modèle de données du lot 03 (41
tables, trois migrations, les règles que la base applique elle-même, des données fictives). Aucune
fonction métier n'existe encore : aucun écran, aucun service ne lit ni n'écrit ces tables.

## Existant et risques de migration

- **Anciens composants de vente de stock propre** : aucun. Le dossier du projet était vide. Il n'y
  a ni code, ni base, ni documentation antérieure à adapter ou à corriger.
- **Données réelles** : aucune. Aucune migration de données n'est à prévoir à ce stade.
- **Schéma conçu avant les décisions financières** : les réponses à BD-01, BD-02, BD-05 et BD-06
  peuvent demander des colonnes ou des tables supplémentaires. Parade mise en place au lot 03 :
  paramètres stockés sans valeur par défaut, instantanés figés sur chaque vente, migrations
  uniquement additives.
- **États repris d'une proposition non confirmée** : les états de commande, de reversement, de
  réclamation et de livraison viennent de PR-07, toujours en attente. Ajouter un état est simple ;
  en retirer un demande une migration, facile tant qu'aucune vente réelle n'existe. Réponse
  attendue avant le lot 14.
- **Choix de modélisation à confirmer** : PR-11 à PR-16 (`business-decisions.md`) sont déjà
  appliqués par la base. Un refus se corrige par une migration, sans perte de données.
- **Schéma PostgreSQL** : les règles de la base supposent le schéma `public`. À respecter lors du
  choix de l'hébergement (BD-12).
- **Environnement local** : Docker absent ; seul le client PostgreSQL 18 est installé. Depuis le
  lot 02, le projet fournit son propre serveur PostgreSQL local (`pnpm db:start`, port 5434).
- **Création de migrations** : `prisma migrate dev` demande un terminal interactif. Sans lui, la
  migration se prépare avec `prisma migrate diff`, se relit, puis s'applique avec `pnpm db:deploy`.
  Une migration appliquée ne se modifie plus : elle se met donc au point sur une base jetable, et
  ne s'applique à `marketplace_dev` qu'une fois relue.
- **pnpm et projets imbriqués** : un projet placé dans un sous-dossier d'un autre projet pnpm
  s'installe dans le projet parent. Le dépôt séparé écarte ce risque.

## Journal

### 19 novembre 2026 — Prompt 03, schéma de données et contraintes

**Changements**

- Modèle de données complet : 40 nouvelles tables autour de la table d'événements du lot 02, soit
  41 tables et 29 types d'état. Détail dans `docs/data-dictionary.md` ; relations, garanties et
  scénarios concurrents dans `docs/data-model.md`.
- Règles appliquées par la base elle-même : 93 clés étrangères, toutes en `RESTRICT` ; 108
  contraintes `CHECK` ; 19 index uniques partiels ; 55 déclencheurs portés par 10 fonctions.
  Chaque règle a un nom stable, que l'erreur renvoie.
- Garanties principales : une unité n'a qu'un acquéreur (réservation et commande confondues) ; un
  virement n'est enregistré qu'une fois ; les remboursements d'un paiement ne le dépassent pas ; une
  écriture vendeur n'est que dans un reversement vivant ; écritures, commissions figées, frais,
  décisions, historique et audit ne se modifient ni ne se suppriment ; une commande garde ses
  parties, son prix et ses conditions ; un document ne va qu'à une partie de ce dont il parle.
- Socle : montants exacts avec devise (`src/core/money`), affichage en heure de Djibouti
  (`src/core/time`), références publiques (`src/core/references`), lecture du nom de la règle qui a
  refusé une écriture (`src/core/db/constraint-violation.ts`).
- Données fictives : `pnpm db:seed`, réservé à une base locale de développement ou de test.
- Tests d'intégration : remise à zéro entre deux tests environ cinquante fois plus rapide
  (suppression avec déclencheurs suspendus au lieu d'un `TRUNCATE` de 41 tables).
- Décisions : PR-11 à PR-16 ajoutées comme choix de modélisation à confirmer ; note sur PR-07.
- Le lot 02 est validé dans Git (`77df7b0`). Le lot 03 l'est par le commit qui porte ce compte
  rendu. Le README affiche désormais l'état d'avancement, pour toute personne qui rejoint le projet.

**Fichiers concernés**

- Base : `prisma/schema.prisma`, `prisma/migrations/20261119070000_business_schema/`,
  `prisma/migrations/20261119070100_integrity_rules/`, `prisma/seed.ts`, `prisma/seed/`
- Code : `src/core/money/money.ts`, `src/core/time/display-time.ts`,
  `src/core/references/public-reference.ts`, `src/core/db/constraint-violation.ts`
- Tests : `tests/unit/` (6 nouveaux fichiers), `tests/integration/schema/` (10 fichiers),
  `tests/integration/seed.test.ts`, `tests/integration/fixtures.ts`, `tests/integration/setup.ts`,
  `tests/integration/global-setup.ts`
- Configuration : `package.json` (script `db:seed`), `.gitattributes`, `.env.example`
- Documents : `docs/data-dictionary.md` et `docs/data-model.md` (nouveaux), `docs/architecture.md`,
  `docs/business-decisions.md`, `README.md`, ce fichier

**Migrations**

| Migration | Contenu |
|-----------|---------|
| `20261119070000_business_schema` | Générée depuis le schéma Prisma : 28 types, 40 tables, index, 93 clés étrangères |
| `20261119070100_integrity_rules` | Écrite à la main : 10 fonctions, contraintes `CHECK`, index uniques partiels, déclencheurs |

Aucune des deux ne crée de ligne ni ne supprime quoi que ce soit. Appliquées une seule fois à
`marketplace_dev`, après mise au point et relecture sur une base jetable ; appliquées à
`marketplace_test` par les tests. Aucune donnée réelle n'existait : aucune reprise de données.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 |
| Tests, dans `pnpm check` | 484 réussis, 30 fichiers : 143 unitaires, 341 d'intégration sur `marketplace_test` |
| `pnpm db:deploy` sur `marketplace_dev` | 2 migrations appliquées ; `pnpm db:status` : « Database schema is up to date! » |
| `prisma migrate diff` entre `marketplace_dev` et le schéma, avant et après le seed | « This is an empty migration » : aucun écart |
| `pnpm db:seed`, deux fois de suite | 2 devises, 6 catégories, 18 attributs, 3 comptes, 6 véhicules, 26 valeurs ; mêmes nombres à la seconde exécution ; aucune règle, aucun moyen de paiement, aucune vente |
| `pnpm db:seed` avec `NODE_ENV=production` | Refusé, code de sortie 1 |
| Tests écrits avant les règles, exécutés sans elles | 125 échecs sur 199, tous pour la bonne raison (écriture acceptée) ; 0 après ajout des règles |
| Dix contraintes générées cassées exprès sur la base jetable | 12 tests échouent, exactement ceux attendus ; base jetable reconstruite |
| Règles simples retirées exprès (formats, bornes, colonnes figées) | 63 tests échouent ; base jetable reconstruite |
| Contrôle automatique : chaque règle écrite à la main est citée par un test | Réussi (test `rule coverage`) |
| Contrôle des documents contre la base : 41 tables, toutes les colonnes, tous les noms de règles, toutes les valeurs d'état | Aucun manque, aucun nom inconnu |
| Scénarios concurrents, deux transactions réellement simultanées | 8 scénarios, dont 2 rejoués aux trois niveaux d'isolation ; voir `data-model.md`, section 4 |
| `pnpm services:check` | Base OK, e-mail non configuré, stockage local OK ; code de sortie 0 |
| `pnpm worker --once` | Aucun gestionnaire enregistré, arrêt propre ; code de sortie 0 |
| Recherche du mot de passe local et d'URL avec identifiants dans les fichiers nouveaux ou modifiés | Aucun |

**Relecture indépendante**

Le schéma et le SQL des règles ont été relus par l'agent `database-architect` avant toute
application à `marketplace_dev`, en deux passes. Chaque constat retenu a d'abord été reproduit par
un test qui échouait.

| Constat | Correction |
|---------|------------|
| Une ligne d'argent (paiement, commande, remboursement, reversement) pouvait être supprimée tant que rien ne la référençait, et son identifiant pouvait changer | Douze tables où rien ne se supprime ; identifiants figés |
| Une table temporaire du même nom détournait les trois fonctions de garde | Chemin de recherche fixé dans chaque fonction |
| Un reversement approuvé pouvait revenir en arrière, puis recevoir ou perdre des écritures | L'approbation ne se défait plus ; un échec est définitif ; la garde lit la date d'approbation |
| Liens croisés non vérifiés : commission ou remboursement d'une autre vente, document au mauvais destinataire, devis d'un autre client | Clés étrangères sur plusieurs colonnes ; garde sur le destinataire des documents |
| Une colonne facultative restait modifiable tant qu'elle était vide (note ajoutée à des coordonnées validées) | Colonnes figées dès la création |
| Un reversement s'approuvait sur des coordonnées non validées | Garde à l'approbation |
| La version publique ou vendue d'une annonce pouvait être un brouillon | Seule une révision approuvée ; une révision jugée garde sa décision |
| Interblocage : annuler puis recommander pendant qu'un autre client commande | L'annulation verrouille aussi le véhicule |
| Contraintes trop strictes ou règle non décidée : relevé périodique impossible, ajustement automatique impossible, champs obligatoires d'une annonce | Assouplies ; les champs obligatoires restent au formulaire (BD-08) |
| Seconde passe : ma correction précédente créait un interblocage entre l'expiration d'une réservation et sa conversion en commande | La fin d'une réservation ne verrouille plus le véhicule |
| Seconde passe : une commande pouvait citer une version de devis non acceptée ; un document sans objet allait à n'importe qui | Garde sur la version acceptée ; un document a un objet, sauf le relevé vendeur |

Autres défauts trouvés en cours de lot : un `DELETE` bloqué par une clé étrangère porte le code
23001 avec PostgreSQL 18, et non 23503 ; la remise à zéro par `TRUNCATE` prenait 0,7 seconde par
test.

**Critères de sortie du prompt 03**

| Critère | Constat |
|---------|---------|
| Migrations testées sur base isolée | Oui : mises au point sur une base jetable, puis jouées sur `marketplace_test` par 341 tests |
| Contraintes de propriété et d'unicité vérifiées | Oui : un test par règle, qui vérifie le nom exact de la règle ; tableaux de `data-model.md`, section 3 |
| Scénarios concurrents documentés | Oui : `data-model.md`, section 4, avec le protocole pour les services |
| Dictionnaire de données, diagramme de relations, données fictives isolées | Oui : `data-dictionary.md`, `data-model.md`, `pnpm db:seed` |
| Aucune base réinitialisée | Oui. Seules des bases jetables, créées pour ce lot, ont été supprimées |

**Limites**

- Aucune fonction métier n'utilise encore ces tables. Les règles que la base ne garantit pas sont
  listées dans `data-model.md`, section 5 : elles restent à écrire et à tester lot par lot.
- Les états viennent de PR-07, non confirmée. PR-11 à PR-16 attendent aussi une réponse.
- Vérifié sur Windows avec PostgreSQL 18.6 uniquement.
- Les tests d'intégration demandent un utilisateur de base superutilisateur pour vider les tables.
  C'est le cas du serveur local ; à prévoir pour une intégration continue.
- Deux tests de concurrence reposent sur une pause de 0,4 seconde pour ordonner deux transactions.
  Sur une machine très chargée, ils pourraient échouer à tort.
- Un interblocage reste possible dans des enchaînements rares. Il ne casse aucune règle : la
  transaction est rejouée.
- Les coordonnées de reversement sont stockées en clair. Le chiffrement et la séparation des rôles
  PostgreSQL dépendent de l'hébergement (lot 25).
- Les données fictives n'ont ni photo ni mot de passe : les téléversements arrivent au lot 11,
  l'authentification au lot 04.
- Tables reportées au lot qui les utilise : sessions, journal des e-mails, pièces du dossier
  vendeur, demandes des clients, pièces jointes. Liste dans `data-dictionary.md`, section 11.

**Prochaine étape**

Prompt 04, authentification et contrôle des accès. Il demande une réponse à CT-05 (stratégie de
session, récupération d'accès, création du premier administrateur, méthode renforcée) et la
confirmation de PR-11 (un compte, un rôle).

### 18 novembre 2026 — Prompt 02, architecture et environnement

**Changements**

- Architecture proposée, validée par le porteur, puis mise en place. Détail dans
  `docs/architecture.md`.
- Projet Next.js 16.4.6, React 19.3.1, TypeScript 5.9.3, Prisma 7.10.1, Tailwind 4.3.5, zod, pino,
  Vitest, ESLint.
- Socle technique `src/core` : configuration validée, erreurs typées et leur conversion, validation
  serveur, pagination, journalisation avec masquage des secrets, client de base, transactions avec
  reprise sur conflit, événements métier après validation en base, stockage privé, interface
  d'e-mail, état des services.
- Frontières entre `src/app`, `src/modules` et `src/core` contrôlées par ESLint.
- Base PostgreSQL locale fournie par le projet (port 5434), worker, contrôle des services.
- Page d'accueil provisoire, route `/api/health`, en-têtes de sécurité, validation de la
  configuration au démarrage du serveur.
- `README.md`, `.env.example`, `docs/architecture.md`.
- Décisions enregistrées : BD-09, CT-02, CT-06, CT-04 (partielle).

**Fichiers concernés**

- Configuration : `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`,
  `next.config.ts`, `eslint.config.mjs`, `postcss.config.mjs`, `vitest.config.mts`,
  `prisma.config.ts`, `.gitignore`, `.env.example`, `AGENTS.md` (écrit par `next dev`)
- Base : `prisma/schema.prisma`, `prisma/migrations/`
- Code : `src/app/`, `src/core/`, `src/modules/event-handlers.ts`, `src/instrumentation.ts`
- Scripts : `scripts/local-db.ts`, `scripts/outbox-worker.ts`, `scripts/services-check.ts`
- Tests : `tests/unit/` (10 fichiers), `tests/integration/` (3 fichiers de tests, 3 de support)
- Documents : `README.md`, `docs/architecture.md`, et les trois documents de suivi mis à jour

**Migrations**

`20261118063000_outbox_events` : type `outbox_status`, table `outbox_events`, deux index, trois
contraintes `CHECK`, fuseau de la base fixé à UTC. Appliquée sur `marketplace_dev` et
`marketplace_test`. Comparaison du schéma et de la base : aucun écart.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm install` | Réussi ; verrouillage écrit dans ce projet, aucun fichier de `gestion_colis` touché |
| `pnpm db:start`, puis `pnpm db:deploy` | Serveur prêt sur le port 5434 ; 1 migration appliquée |
| `pnpm db:status` | « Database schema is up to date » |
| `prisma migrate diff` entre la base et le schéma | Migration vide : aucun écart |
| `pnpm test:unit` | 74 tests réussis, 10 fichiers |
| `pnpm test:integration` | 23 tests réussis, 3 fichiers, sur `marketplace_test` |
| `pnpm typecheck` | Réussi |
| `pnpm lint` | Réussi |
| Imports interdits écrits exprès dans 4 fichiers temporaires | 5 erreurs ESLint, comme attendu ; fichiers supprimés |
| `pnpm build` | Réussi : `/` statique, `/api/health` dynamique |
| `pnpm build` sans aucune variable de base | Réussi |
| Copie des seuls fichiers suivis par Git dans un dossier vide, sans `.env`, puis `pnpm install --frozen-lockfile`, typecheck, lint, tests unitaires, build | Tout réussi. Faite avant les corrections de relecture, qui n'ont changé aucune dépendance |
| `next start`, puis requêtes HTTP | `/` 200 avec titre et `noindex` ; `/api/health` 200 `{"status":"ok"}` ; en-têtes de sécurité présents ; `X-Powered-By` absent |
| `next start` avec `DATABASE_URL` vide | Erreur de configuration dans les journaux de démarrage ; `/api/health` répond 500 |
| `next dev`, puis requêtes HTTP | `/` 200 et `/api/health` 200, sans erreur dans le journal |
| `pnpm services:check` | Base OK, e-mail non configuré, stockage local OK ; code de sortie 0 |
| `pnpm services:check` avec un port de base erroné | Base « UNREACHABLE » ; code de sortie 1 |
| `pnpm worker --once` | Démarre, signale qu'aucun gestionnaire n'existe, s'arrête ; code de sortie 0 |
| Recherche de secrets dans les fichiers suivis par Git | Aucun ; `.env` est ignoré |
| Code cassé exprès, puis restauré (verrou de file retiré, doublons acceptés, contrôle des clés de fichier retiré) | Les tests concernés échouent à chaque fois |

**Défauts trouvés et corrigés pendant le lot**

Chacun a d'abord été reproduit par un test qui échouait.

| Défaut | Correction |
|--------|------------|
| Le build échouait sans variable de base : le client Prisma était créé dès l'import | Client créé à la première utilisation |
| Un conflit de sérialisation n'arrive pas sous le code `P2034` avec l'adaptateur `pg` de Prisma 7 | Les deux formes d'erreur sont reconnues |
| Le premier test de concurrence passait même sans verrou | Remplacé par un test qui bloque réellement un événement |
| Relecture : un worker dont le verrou avait été repris pouvait encore modifier l'état de l'événement | Chaque écriture d'état vérifie le numéro de tentative |
| Relecture : le verrou d'un lot entier démarrait en même temps | Les événements sont pris un par un |
| Relecture : une clé de fichier comme `nul`, `doc.` ou avec majuscules pouvait désigner un autre fichier sous Windows | Clés en minuscules, sans point final ni nom réservé |
| Relecture : une erreur inattendue n'était journalisée par personne | La conversion d'erreur la journalise elle-même |
| Relecture : un conflit persistant sortait en erreur technique | Il devient une erreur de conflit (409) |
| Relecture : une option passée à `undefined` désactivait la reprise des verrous | Valeurs par défaut appliquées champ par champ |
| Relecture : garde de la base de test trop permissive (`contest_prod` acceptée) | Le nom doit se terminer par `_test` |
| Relecture : `LOG_LEVEL` invalide faisait planter le journal ; en-têtes d'autorisation non masqués ; page sans borne haute ; réponse de santé sans interdiction de cache | Corrigés |

Un point de la relecture n'a pas été reproduit : zod ignore déjà une clé nommée `__proto__`, donc
aucune correction n'a été faite.

**Critères de sortie du prompt 02**

| Critère | Constat |
|---------|---------|
| Installation reproductible | Oui : installation à verrouillage figé réussie sur une copie propre |
| Build réussi | Oui, y compris sans variable d'environnement |
| Services manquants identifiés | E-mail (CT-03), stockage de production (CT-04), paiement (BD-03), hébergement (BD-12) |
| Secrets absents du dépôt | Oui : recherche sur tous les fichiers suivis par Git |

**Limites**

- Aucun fournisseur d'e-mail, de stockage, de paiement ni d'hébergement n'a été contacté ou testé.
  L'environnement de production est décrit, pas préparé.
- Aucun événement métier n'existe encore. La livraison des événements est prouvée par les tests
  d'intégration avec des gestionnaires de test ; le worker réel n'a tourné qu'à vide.
- Vérifié sur Windows uniquement. Les paquets du serveur PostgreSQL local pour Linux et macOS sont
  déclarés mais n'ont pas été essayés.
- La politique de contenu autorise les scripts en ligne. Choix à faire au lot 04.
- La route `/api/health` n'est pas limitée en fréquence. Protection prévue au lot 04.
- ESLint 9 est signalé comme obsolète par le registre ; ESLint 10 n'a pas été essayé.
- L'interface se réduit à une page provisoire, exclue de l'indexation des moteurs.
- Le code du lot 02 n'est pas encore validé dans Git.

**Prochaine étape**

Prompt 03, schéma de données et contraintes. Aucune décision ouverte ne le bloque.

### 17 novembre 2026 — Prompt socle et prompt 01, cadrage et décisions métier

**Changements**

- Lecture complète du cahier des charges v2.0 (17 pages) et du Guide de réalisation v2.0
  (27 prompts).
- Inspection du dossier d'origine, puis création d'un dépôt Git séparé pour la marketplace
  (décision CT-01).
- `docs/requirements.md` : 145 exigences numérotées, chacune avec rôle concerné, priorité, preuve
  de validation attendue et lot ; matrice des trois rôles ; matrice du vendeur selon l'état de son
  dossier, qui couvre les deux validations ; mesures de contraste de la palette.
- `docs/business-decisions.md` : 7 décisions confirmées, 10 propositions à valider, 12 décisions
  ouvertes avec leur impact et les lots concernés, 8 points de cadrage technique, journal des
  réponses.
- `docs/progress.md` : les 27 lots avec prérequis et décisions nécessaires, risques, ce journal.

**Fichiers concernés**

- `docs/requirements.md` (nouveau)
- `docs/business-decisions.md` (nouveau)
- `docs/progress.md` (nouveau)

**Migrations** : aucune. Ce lot ne contient pas de code.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| Inventaire récursif du dossier d'origine, fichiers cachés compris | 0 élément avant tout travail |
| `git rev-parse --show-toplevel` dans le dossier d'origine | Racine `gestion_colis` : le dossier dépendait du dépôt d'un autre projet |
| `node --version`, `pnpm --version`, `git --version` | v22.18.0, 10.14.0, 2.50.1 |
| Recherche de `docker` et de `pandoc` | Absents de la machine |
| Recherche de `psql` | Client PostgreSQL 18 présent, sans serveur associé |
| Calcul des ratios de contraste WCAG (script Node) | 12 combinaisons listées dans `requirements.md`, dont 6 utilisables pour tout texte |
| `pnpm install --lockfile-only` depuis un sous-dossier, sur une copie jetable de la disposition d'origine | Verrouillage écrit dans le dossier parent, sous-dossier ignoré |
| Même test avec un `pnpm-workspace.yaml` propre au sous-dossier | Verrouillage écrit dans le sous-dossier |
| `git init -b main` dans le nouveau dossier, puis `git rev-parse --show-toplevel` | Dépôt créé ; racine propre au projet |
| Contrôle des documents : identifiants uniques, renvois vers des décisions existantes, impact renseigné | Voir la section « Contrôle documentaire » ci-dessous |

**Critères de sortie du prompt 01**

| Critère | Constat |
|---------|---------|
| La matrice couvre les trois rôles | Oui : matrice des droits, section 3 de `requirements.md` |
| La matrice couvre les deux validations vendeur | Oui : matrice par état du dossier, section 3 de `requirements.md` |
| Chaque décision ouverte indique son impact | Oui : colonne « Impact » des 12 lignes BD |
| Aucun tarif ni délai inventé | Oui. Le seul chiffre présent est l'exemple fictif du cahier, signalé comme tel |
| Anciens composants de stock propre identifiés | Sans objet : dossier vide |
| Simplification « une unité par commande » confirmée | Oui, par le porteur le 18 novembre 2026 (BD-09) |

**Limites**

- Aucun service externe n'a été contacté ni testé (e-mail, stockage, paiement, hébergement).
- Onze des douze décisions de la section 16 du cahier sont sans réponse (BD-09 a été tranchée le
  18 novembre 2026).
- Les priorités des exigences sont une proposition de cadrage, pas une décision du porteur.
- L'image de référence des couleurs n'a pas été transmise ; la palette vient des textes.

**Prochaine étape**

Prompt 02, architecture et environnement. Il commence par une proposition d'architecture à valider
avant toute installation.

### Contrôle documentaire

Script de contrôle exécuté le 17 novembre 2026 sur les trois documents.

| Contrôle | Résultat |
|----------|----------|
| Exigences numérotées | 145, aucun identifiant en double |
| Format des lignes d'exigence | 6 colonnes renseignées sur chaque ligne ; rôle et priorité dans les valeurs prévues |
| Répartition par priorité | Bloquant 78, Lancement 66, Confort 1 |
| Décisions | 7 confirmées, 10 propositions, 12 ouvertes, 8 points techniques |
| Décisions ouvertes sans impact ou sans lot | Aucune |
| Renvois vers une décision | 37 identifiants cités, tous existants |
| Tests de recette rattachés à un lot | 12 sur 12 |
| Lots listés | 27 sur 27 |
| Lignes contenant un taux, un montant ou une durée | Une seule : l'exemple fictif du cahier, dans `requirements.md`, signalé comme fictif |
