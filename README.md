# Marketplace automobile — Djibouti

Plateforme multivendeur : des vendeurs vérifiés publient leurs véhicules, le client paie la
plateforme, la plateforme prélève une commission, reverse le net au vendeur et assure la livraison.

Le projet se construit lot par lot. L'état réel est dans [docs/progress.md](docs/progress.md).

| Document | Contenu |
|----------|---------|
| [docs/requirements.md](docs/requirements.md) | Exigences numérotées, rôle, priorité, preuve attendue |
| [docs/business-decisions.md](docs/business-decisions.md) | Décisions confirmées, propositions, décisions ouvertes |
| [docs/architecture.md](docs/architecture.md) | Pile, structure, règles techniques, services |
| [docs/progress.md](docs/progress.md) | Avancement des 27 lots, vérifications, limites |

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

Démarrer ensuite la base locale dans un terminal dédié, qui doit rester ouvert :

```bash
pnpm db:start
```

Puis, dans un autre terminal :

```bash
pnpm db:deploy   # applique les migrations
pnpm dev         # http://localhost:3000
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
| `pnpm test:integration` | Tests sur la base `marketplace_test` (vidée à chaque test) |
| `pnpm check` | Typecheck, lint, tests et build à la suite |
| `pnpm db:start` | Serveur PostgreSQL local, port 5434 |
| `pnpm db:deploy` | Applique les migrations en attente |
| `pnpm db:status` | État des migrations |
| `pnpm db:migrate` | Crée une migration (terminal interactif uniquement) |
| `pnpm worker` | Délivre les événements métier après validation en base |
| `pnpm worker --once` | Même traitement, une seule passe |
| `pnpm services:check` | État réel de la base, de l'e-mail et du stockage |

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
