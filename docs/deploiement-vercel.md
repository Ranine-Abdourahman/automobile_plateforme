# Démonstration en ligne sur Vercel

Ce guide met la plateforme en ligne **pour la montrer** (au chef de projet, à un
partenaire), sans ouvrir le poste local à chaque fois. Ce n'est pas la
production : les données sont fictives, les e-mails ne partent pas et
l'hébergement de production reste à décider (BD-12, CT-03, CT-04 ; voir
[hosting-email-options.md](hosting-email-options.md)).

| Élément | Service | Ce qu'il fait ici |
| --- | --- | --- |
| Site | Vercel | Pages, actions et routes de l'application |
| Base | Neon (PostgreSQL 18) | Base `marketplace_demo`, séparée du poste local |
| Fichiers privés | Vercel Blob, accès **privé** | Photos, justificatifs, preuves, documents PDF |
| Tâches de fond | Appel planifié Vercel + passe après les pages privées | Remplace `pnpm worker` |
| E-mails | Aucun (`MAIL_TRANSPORT=disabled`) | Chaque envoi échoue avec une erreur claire, visible dans le journal des envois |

## 1. Ce qui change par rapport au poste local

- **Pas de worker permanent.** Vercel n'héberge pas de processus qui tourne en
  continu. La route `/api/cron/background` fait une passe du worker : fin des
  réservations échues, signalement des invitations expirées, événements dus et
  les documents PDF qu'ils produisent.
  - Vercel l'appelle selon `vercel.json`. Le plan gratuit (Hobby) ne permet
    qu'**un appel par jour** ; le plan Pro permet un appel par minute.
  - Pour que la démo ne dépende pas de cet appel quotidien, réglez
    `BACKGROUND_ON_REQUEST=on` : chaque page privée (compte, vendeur,
    administration) lance une courte passe **après** avoir répondu. Le
    visiteur n'attend pas ; un document apparaît à la page suivante.
- **Fichiers dans Vercel Blob, en accès privé.** Un fichier n'a pas d'adresse
  publique : le site le lit et le sert par `/api/files/[id]`, après le même
  contrôle d'accès qu'en local. Un fichier n'est jamais écrasé.
- **Taille des envois : 4,5 Mo au plus.** Vercel refuse un corps de requête
  plus lourd (erreur 413), alors que la plateforme accepte 10 Mo par pièce.
  Pour la démo, utilisez des photos et des pièces légères.
- **Aucun e-mail.** Les invitations vendeur, les réinitialisations de mot de
  passe et les avis par e-mail ne partent pas. Les notifications dans
  l'application fonctionnent.

## 2. Comptes à créer (par vous)

1. Un compte **GitHub** avec le dépôt de la plateforme (déjà en place).
2. Un compte **Vercel** (vercel.com), plan Hobby pour commencer. Le plan Hobby
   est réservé à un usage non commercial : une démonstration interne entre
   dans ce cadre, une ouverture au public non.
3. Un compte **Neon** (neon.com), plan gratuit : 0,5 à 1 Go de stockage, mise
   en veille après 5 minutes d'inactivité (la première page après une pause
   met une ou deux secondes de plus).

Les mots de passe et codes de vérification de ces comptes restent les vôtres.

## 3. Base de démonstration (Neon)

1. Créez un projet Neon en **PostgreSQL 18**, région Europe (Francfort, comme
   la région `fra1` de `vercel.json`).
2. Dans *Databases*, créez une base nommée **`marketplace_demo`**. Le suffixe
   `_demo` est exigé par le chargement des données fictives : il refuse toute
   autre base distante.
3. Dans *Connect*, relevez deux adresses de cette base :
   - l'adresse **groupée** (`-pooler` dans le nom d'hôte) → `DATABASE_URL` ;
   - l'adresse **directe** (sans `-pooler`) → `DIRECT_URL`, pour les migrations.
4. Depuis le poste local, dans PowerShell, appliquez les migrations puis
   chargez les données fictives. Les deux variables sont posées **dans la
   fenêtre PowerShell seulement** : le fichier `.env` local n'est pas modifié,
   et elles l'emportent sur lui.

```powershell
$env:DIRECT_URL = Read-Host "Adresse directe Neon"; $env:DATABASE_URL = Read-Host "Adresse groupée Neon"
```

```powershell
pnpm db:deploy
```

```powershell
pnpm db:seed
```

Le compte administrateur fictif ne reçoit jamais de mot de passe. Créez
l'administrateur de la démo, toujours dans la même fenêtre (adresse, nom et
mot de passe vous sont demandés ; le mot de passe n'est pas affiché) :

```powershell
pnpm admin:create
```

Mot de passe oublié en ligne (le site n'envoie pas encore d'e-mail) : dans la
même fenêtre, `pnpm admin:reset-password`. La ligne « Base visée » doit citer
neon.tech.

Puis rendez la fenêtre au poste local :

```powershell
Remove-Item Env:DIRECT_URL, Env:DATABASE_URL
```

`pnpm db:seed` reprend `SEED_DEMO_PASSWORD` du `.env` : le client et le
vendeur fictifs auront le même mot de passe qu'en local. Tant que la dernière
commande n'est pas lancée (ou la fenêtre fermée), les commandes de cette
fenêtre visent Neon, pas la base locale.

Les réglages de vente (commission, délais, moyens de paiement…) ne sont pas
dans les données fictives : sans eux, la commande reste bloquée avec un
message clair. L'administrateur les saisit dans *Administration → Paramètres*,
avec des valeurs marquées fictives tant que les décisions ne sont pas prises.

## 4. Projet Vercel

1. *Add New → Project*, importez le dépôt GitHub. Vercel reconnaît Next.js et
   pnpm ; ne changez ni la commande de build ni le dossier de sortie.
2. *Storage → Create → Blob*, nommez-le (par exemple `marketplace-demo`) et
   reliez-le au projet. Cochez l'ajout de la variable `BLOB_READ_WRITE_TOKEN`
   si Vercel le propose ; sinon le jeton du projet (OIDC) suffit.
3. *Settings → Environment Variables*, environnement **Production** seulement :

| Variable | Valeur |
| --- | --- |
| `DATABASE_URL` | Adresse groupée Neon (`-pooler`) |
| `DIRECT_URL` | Adresse directe Neon |
| `APP_URL` | L'adresse du projet, par exemple `https://<projet>.vercel.app` |
| `AUTH_ENCRYPTION_KEY` | Une clé **nouvelle**, différente du poste local (`openssl rand -base64 32`, ou la commande ci-dessous) |
| `TRUSTED_PROXY_HOPS` | `1` (Vercel remplace l'en-tête `X-Forwarded-For` par l'adresse du visiteur) |
| `STORAGE_DRIVER` | `vercel-blob` |
| `CRON_SECRET` | Une chaîne aléatoire de 32 caractères ou plus (commande ci-dessous) |
| `BACKGROUND_ON_REQUEST` | `on` |
| `MAIL_TRANSPORT` | `disabled` |
| `SEARCH_INDEXING` | `closed` |
| `LOG_LEVEL` | `info` |

Pour tirer une clé ou un secret sans l'afficher ailleurs que dans votre
fenêtre :

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Ne mettez **pas** sur Vercel les variables de test du poste local
(`LOCAL_TEST_*`, `ACCEPTANCE_*`, `SEED_DEMO_PASSWORD`).

4. *Deploy*. Chaque envoi sur la branche `main` redéploie ensuite le site.

## 5. Vérifier après le premier déploiement

1. Ouvrez l'adresse du projet : l'accueil et le catalogue s'affichent.
2. Connectez-vous en client et en vendeur fictifs, puis avec l'administrateur
   créé à l'étape 3 : à sa première connexion, la plateforme demande
   d'enregistrer la double authentification (application
   d'authentification, clé saisie à la main). Faites-le aussitôt après la
   création du compte.
3. Envoyez une photo légère depuis l'espace vendeur et rouvrez l'annonce : la
   photo vient de Vercel Blob.
4. *Settings → Cron Jobs* (ou *Schedules*) : la tâche `/api/cron/background`
   est listée ; *Run* la lance à la main. Une réponse 401 signifie que
   `CRON_SECRET` manque ou diffère.
5. En cas de page d'erreur, *Logs* du projet Vercel : le journal JSON dit
   quelle variable manque ou quel service ne répond pas, sans afficher de
   valeur secrète.

## 6. Limites assumées de la démonstration

- Données fictives seulement ; ne saisissez pas de vraies pièces d'identité.
- Pas d'e-mail : ce qui passe par un lien envoyé (invitation vendeur,
  réinitialisation de mot de passe) ne peut pas être montré de bout en bout.
- Les fichiers de Vercel Blob ne sont pas dans `pnpm ops:backup`.
- Le plan Hobby est non commercial et limité (1 Go de fichiers, appels
  planifiés quotidiens). Pour une démonstration plus suivie, le plan Pro
  (20 $ par mois) permet l'appel planifié chaque minute : remplacez alors
  `"0 5 * * *"` par `"* * * * *"` dans `vercel.json` et passez
  `BACKGROUND_ON_REQUEST` à `off`.
- Rien de cette configuration n'engage le choix de production.
