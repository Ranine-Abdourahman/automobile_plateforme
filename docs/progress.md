# Avancement — Marketplace automobile Djibouti

Dernière mise à jour : 17 novembre 2026 (prompt 01).

## État des lots

Les numéros sont ceux des prompts du Guide de réalisation v2.0. Un lot ne démarre que lorsque ses
prérequis sont réellement livrés. Les décisions listées sont celles de `business-decisions.md`.

| Lot | Contenu | Prérequis | Décisions nécessaires | État |
|-----|---------|-----------|-----------------------|------|
| 01 | Cadrage et décisions métier | Cahier v2.0 | Aucune | Fait le 17 novembre 2026, accepté par le porteur le 18 |
| 02 | Architecture et environnement | 01 | CT-02, CT-06 tranchés ; CT-03 et CT-04 restent ouverts sans bloquer | Fait le 18 novembre 2026, à vérifier par le porteur |
| 03 | Schéma de données et contraintes | 01, 02 | Aucune pour modéliser | Non démarré |
| 04 | Authentification et contrôle des accès | 03 | CT-05 ; BD-07 pour les accès après suspension | Non démarré |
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

Code livré à ce jour : le socle technique du lot 02 et une migration (table des événements
métier). Aucune fonction métier n'existe encore.

## Existant et risques de migration

- **Anciens composants de vente de stock propre** : aucun. Le dossier du projet était vide. Il n'y
  a ni code, ni base, ni documentation antérieure à adapter ou à corriger.
- **Données réelles** : aucune. Aucune migration de données n'est à prévoir à ce stade.
- **Schéma conçu avant les décisions financières** : les réponses à BD-01, BD-02, BD-05 et BD-06
  peuvent demander des colonnes ou des tables supplémentaires. Parade prévue au lot 03 : paramètres
  stockés sans valeur par défaut, instantanés figés sur chaque vente, migrations uniquement
  additives.
- **Environnement local** : Docker absent ; seul le client PostgreSQL 18 est installé. Depuis le
  lot 02, le projet fournit son propre serveur PostgreSQL local (`pnpm db:start`, port 5434).
- **Création de migrations** : `prisma migrate dev` demande un terminal interactif. Sans lui, la
  migration se prépare avec `prisma migrate diff`, se relit, puis s'applique avec `pnpm db:deploy`.
- **pnpm et projets imbriqués** : un projet placé dans un sous-dossier d'un autre projet pnpm
  s'installe dans le projet parent. Le dépôt séparé écarte ce risque.

## Journal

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
