# Marketplace automobile — Djibouti

Plateforme multivendeur : des vendeurs vérifiés publient leurs véhicules, le client paie la
plateforme, la plateforme prélève une commission, reverse le net au vendeur et assure la livraison.

Le projet se construit lot par lot. L'état réel est dans [docs/progress.md](docs/progress.md).

| Document | Contenu |
|----------|---------|
| [docs/requirements.md](docs/requirements.md) | Exigences numérotées, rôle, priorité, preuve attendue |
| [docs/business-decisions.md](docs/business-decisions.md) | Décisions confirmées, propositions, décisions ouvertes |
| [docs/architecture.md](docs/architecture.md) | Pile, structure, règles techniques, services |
| [docs/data-model.md](docs/data-model.md) | Relations entre tables, garanties de la base, scénarios concurrents |
| [docs/data-dictionary.md](docs/data-dictionary.md) | Chaque table, chaque colonne, chaque règle |
| [docs/permissions.md](docs/permissions.md) | Qui peut faire quoi, authentification, accès renforcé de l'administration |
| [docs/progress.md](docs/progress.md) | Avancement des 27 lots, vérifications, limites |
| [docs/deploiement-vercel.md](docs/deploiement-vercel.md) | Démonstration en ligne sur Vercel, Neon et Vercel Blob (données fictives, sans e-mail) |

## Où en est le projet

Dernier lot terminé : **lot 04, authentification et contrôle des accès** (22 novembre 2026).

**Au 26 novembre 2026 : le lot 05 (système visuel et navigation) est avancé, pas terminé.** Le site
public, les trois espaces et la bascule de langue (français, anglais, chinois) existent. Une partie des lots 06 et 12 a
été écrite en avance pour une présentation. Ce qui reste est listé dans
[docs/progress.md](docs/progress.md), section « État au 26 novembre 2026 ».

Les lots suivent, dans l'ordre, les prompts du Guide de réalisation v2.0.

| Lot | Contenu | État |
|-----|---------|------|
| 01 | Cadrage et décisions métier | Fait |
| 02 | Architecture et environnement | Fait |
| 03 | Schéma de données et contraintes | Fait, à vérifier par le porteur |
| 04 | Authentification et contrôle des accès | Fait, à vérifier par le porteur |
| 05 | Système visuel et navigation | En cours : écrans et navigation faits, reste à terminer (voir progress.md) |
| 06 | Candidature publique des vendeurs | Partiel, écrit en avance : formulaire et enregistrement seulement |
| 12 | Catalogue public et fiches détaillées | Partiel, écrit en avance : lecture des annonces approuvées |
| Autres | Voir [docs/progress.md](docs/progress.md) | Non démarrés |

Ce qui existe : le socle technique, la base de données (47 tables et les règles qu'elle applique
elle-même), des données fictives, la connexion des trois rôles avec leurs espaces et la matrice
des droits appliquée côté serveur, le site public (accueil, catalogue en lecture, fiches, candidature
vendeur) en français et en anglais. Aucun service de vente (devis, commandes, paiements) n'existe
encore ; les annonces affichées sont les véhicules fictifs de `pnpm db:seed`.

Pour reprendre le projet sur un nouveau poste :

1. suivre l'installation ci-dessous, puis `pnpm db:deploy` et `pnpm db:seed` ;
2. lancer `pnpm check` : tout doit réussir avant de commencer un lot ;
3. lire le dernier compte rendu de [docs/progress.md](docs/progress.md) (changements,
   vérifications, limites, prochaine étape) ;
4. regarder les décisions encore attendues dans
   [docs/business-decisions.md](docs/business-decisions.md) : un lot ne démarre que lorsque ses
   décisions ont une réponse datée.

Chaque lot se termine par la mise à jour de ces documents et de ce tableau.

## Prérequis

- Node.js 22.18 ou plus récent
- pnpm 10
- Aucun Docker ni PostgreSQL à installer : un serveur PostgreSQL local est fourni par le projet

## Installation

```bash
pnpm install
cp .env.example .env
```

Dans `.env`, choisir un mot de passe pour `LOCAL_DB_PASSWORD`, puis le reporter dans les deux URL :

```
DATABASE_URL="postgresql://postgres:MOT_DE_PASSE@localhost:5434/marketplace_dev"
TEST_DATABASE_URL="postgresql://postgres:MOT_DE_PASSE@localhost:5434/marketplace_test"
```

Générer aussi la clé `AUTH_ENCRYPTION_KEY` (la commande est dans `.env.example`) : sans elle, un
administrateur ne peut pas configurer sa double authentification. Pour se connecter avec le
client et le vendeur fictifs, choisir un `SEED_DEMO_PASSWORD` avant `pnpm db:seed`. Le compte
administrateur fictif ne reçoit pas de mot de passe : un administrateur se crée avec
`pnpm admin:create`.

Démarrer ensuite la base locale dans un terminal dédié, qui doit rester ouvert :

```bash
pnpm db:start
```

Puis, dans un autre terminal :

```bash
pnpm db:deploy     # applique les migrations
pnpm db:seed       # facultatif : données fictives de démonstration
pnpm admin:create  # crée un administrateur (aucun n'existe par défaut)
pnpm dev           # http://localhost:3000
```

## Commandes

| Commande | Rôle |
|----------|------|
| `pnpm dev` | Serveur de développement |
| `pnpm build` puis `pnpm start` | Build et serveur de production |
| `pnpm typecheck` | Génération des types de routes, puis contrôle TypeScript |
| `pnpm lint` | ESLint, y compris les frontières entre modules |
| `pnpm test` | Tous les tests |
| `pnpm test:unit` | Tests unitaires, sans base de données |
| `pnpm test:integration` | Tests sur la base `marketplace_test` (vidée à chaque test ; l’utilisateur de cette base doit être superutilisateur, ce qui est le cas du serveur local) |
| `pnpm check` | Typecheck, lint, tests et build à la suite |
| `pnpm db:start` | Serveur PostgreSQL local, port 5434 |
| `pnpm db:deploy` | Applique les migrations en attente |
| `pnpm db:status` | État des migrations |
| `pnpm db:seed` | Charge les données fictives dans la base locale, ou dans une base distante nommée `*_demo`. Refuse la production et toute autre base |
| `pnpm db:migrate` | Crée une migration (terminal interactif uniquement) |
| `pnpm worker` | Délivre les événements métier après validation en base |
| `pnpm worker --once` | Même traitement, une seule passe |
| `pnpm services:check` | État réel de la base, de l'e-mail et du stockage |
| `pnpm admin:create` | Crée un administrateur depuis le serveur. Le mot de passe est saisi, masqué, jamais passé en argument |
| `pnpm admin:reset-password` | Donne un nouveau mot de passe à un administrateur qui l'a oublié (saisi, masqué ; sessions fermées, double authentification conservée, trace d'audit) |
| `pnpm admin:reset-2fa <adresse> "<motif>"` | Remet à zéro la double authentification d'un administrateur qui a perdu téléphone et codes de secours (mot de passe conservé, sessions fermées, trace d'audit) |
| `pnpm ops:backup [dossier]` | Sauvegarde la base et les fichiers privés (voir `docs/operations.md`) |
| `pnpm ops:restore <dossier> [--verify]` | Vérifie une sauvegarde, ou la restaure dans une base neuve (voir `docs/operations.md`) |
| `pnpm launch:check preproduction\|production` | Contrôle un serveur avant ouverture : environnement, migrations, réglages, comptes fictifs, worker ; sort en erreur s'il reste un point bloquant (voir `docs/deployment.md`, `docs/launch-readiness.md`) |
| `pnpm acceptance:prepare` | Crée et remplit la base de recette `marketplace_acceptance` (données fictives ; refuse toute autre base) |
| `pnpm acceptance:serve` | Démarre l'application construite sur la base de recette, port 3100 |
| `pnpm acceptance:http` | Contrôles d'accès, en-têtes et temps de réponse sur l'application de recette (voir `docs/acceptance-report.md`) |

## Services externes

Un service absent est signalé comme tel. Rien n'est simulé.

| Service | État actuel |
|---------|-------------|
| Base de données | PostgreSQL local fourni par `pnpm db:start` |
| E-mail | Non configuré : le fournisseur n'est pas choisi. Tout envoi échoue avec une erreur explicite |
| Stockage de fichiers | Dossier local privé `.storage` en développement. Service de production non choisi |
| Paiement | Aucun. Dépend de la décision BD-03 |

`pnpm services:check` affiche cet état à tout moment.

## Secrets

Le fichier `.env` n'est jamais commité. Seul `.env.example` l'est, sans aucune valeur réelle. Le
build ne demande aucun secret ; le serveur, lui, refuse de répondre si sa configuration est
invalide et l'écrit dans ses journaux de démarrage.
