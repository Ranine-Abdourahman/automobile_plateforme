# Déploiement, retour arrière et reprise

Dernière mise à jour : 13 décembre 2026 (lot 25, partie indépendante de l'hébergement).

Ce document décrit comment installer la plateforme sur un serveur de préproduction ou de
production, comment la mettre à jour, revenir en arrière et repartir après un incident. Il ne
dépend d'aucun hébergeur : **l'hébergement (BD-12), le service d'e-mail (CT-03) et le stockage
objet (CT-04) ne sont pas choisis**. Une fois ces choix faits, leurs réglages se lisent dans la
documentation officielle de chaque service, et la section 8 se complète avec eux. Rien ici n'a été
exécuté sur un serveur réel.

Voir aussi : `operations.md` (actions possibles et interdites, sauvegarde, incidents),
`launch-readiness.md` (bilan avant ouverture), `guide-utilisation.md` (usage par rôle).

## 1. Environnements séparés

Chaque environnement a sa base, son dossier de fichiers, son service d'e-mail, son worker et ses
secrets. Rien n'est partagé entre eux, pas même une clé.

| Environnement | Base | Fichiers privés | E-mails | Paiement | Données |
|---------------|------|-----------------|---------|----------|---------|
| Développement (poste) | `marketplace_dev` locale | `.storage` | désactivés | voie manuelle, références fictives | démonstration (`pnpm db:seed`) |
| Tests automatiques | `*_test` locale | dossiers temporaires | faux transport en mémoire | fictif | créées et effacées par chaque test |
| Recette locale (lot 24) | `marketplace_acceptance` locale | `.acceptance-storage` | désactivés | fictif | `pnpm acceptance:prepare` |
| **Préproduction** | base dédiée | dossier ou service dédié | service de test qui **ne livre pas** aux vraies adresses (à choisir avec CT-03) | voie manuelle, références fictives | comptes fictifs en `@example.test` |
| **Production** | base dédiée, sauvegardée | dossier ou service dédié, sauvegardé | service réel | voie manuelle réelle (BD-03) | aucune donnée fictive |

Le paiement en ligne n'existe pas (BD-03 : mobile money déclaré par le client puis rapproché par
l'équipe). Il n'y a donc ni clé de paiement ni événement de prestataire à régler ; une préproduction
n'a jamais besoin d'argent réel.

## 2. Ce que le serveur doit offrir

- Node.js 22.18 ou plus récent, pnpm 10.14 (fixé par `packageManager`).
- PostgreSQL 18, avec un rôle qui peut appliquer les migrations. La restauration demande en plus un
  rôle superutilisateur ou équivalent (`operations.md`, section 4).
- Deux processus permanents : l'application (`pnpm start`) et le worker (`pnpm worker`), redémarrés
  automatiquement s'ils s'arrêtent. À défaut de processus permanent, `pnpm worker --once` chaque
  minute par une tâche planifiée.
- HTTPS devant l'application, avec le nombre de relais déclaré dans `TRUSTED_PROXY_HOPS`.
- Un dossier persistant pour les fichiers privés (`STORAGE_LOCAL_DIR`), hors du dossier de code,
  qui survit aux redéploiements, tant qu'aucun service de stockage objet n'est choisi.
- Un emplacement chiffré, lisible par les seuls exploitants, pour les sauvegardes.

## 3. Variables d'environnement

Les valeurs sont posées dans l'environnement du serveur ou dans un fichier `.env` lisible par le
seul compte de service. Elles ne sont jamais versionnées, copiées d'un environnement à l'autre ni
écrites dans les paramètres. Un `.env` de développement **ne se copie pas** sur un serveur : il
contient des variables de test (`LOCAL_TEST_*`, `SEED_DEMO_PASSWORD`) que `pnpm launch:check`
refuse en production.

| Variable | Rôle | En préproduction et production |
|----------|------|---------------------------------|
| `NODE_ENV` | Mode d'exécution | `production` dans les deux |
| `DATABASE_URL` | Base de l'environnement | Base dédiée ; jamais un nom en `_test` ni `_acceptance` |
| `DIRECT_URL` | Connexion directe pour sauvegarde et restauration, si `DATABASE_URL` passe par un regroupeur | Selon l'hébergement |
| `APP_URL` | Adresse publique, pour les liens des e-mails | `https://…` du domaine (BD-12) |
| `TRUSTED_PROXY_HOPS` | Relais devant l'application | Obligatoire, même à 0 |
| `AUTH_ENCRYPTION_KEY` | Chiffre les secrets de double authentification | 32 octets aléatoires en base 64, propres à l'environnement |
| `MAIL_TRANSPORT`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Envoi des e-mails | `smtp`, réglages du service retenu (CT-03) ; `SMTP_TLS=none` refusé |
| `STORAGE_DRIVER`, `STORAGE_LOCAL_DIR` | Fichiers privés | `local` et un dossier persistant, en attendant CT-04 |
| `SEARCH_INDEXING` | Indexation par les moteurs | `closed` en préproduction ; `open` en production quand le catalogue réel est prêt |
| `LOG_LEVEL` | Bavardage du journal | `info` (défaut) |

Une clé se génère sur le serveur, sans passer par un poste ni une conversation :

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Changer `AUTH_ENCRYPTION_KEY` rend illisibles les secrets enregistrés : chaque administrateur doit
alors être remis à zéro (`pnpm admin:reset-2fa`) puis reconfigurer son application.

## 4. Première installation

Chaque étape s'exécute sur le serveur, dans le dossier du code, avec l'environnement de la cible.

1. **Code** : récupérer une version étiquetée (`git checkout <étiquette>`), jamais une branche en
   cours.
2. **Dépendances et construction** : `pnpm install --frozen-lockfile`, puis `pnpm build`.
3. **Base** : `pnpm db:deploy` applique les migrations ; `pnpm db:status` doit dire que tout est à
   jour. Ne jamais lancer `pnpm db:migrate` ni `pnpm db:seed` sur un serveur : la première est un
   outil de développement, la seconde refuse de toute façon une base de production.
4. **Référentiel** : `pnpm referential:load` (catégories et champs décidés ; ne modifie rien
   d'existant).
5. **Réglages décidés**, à refaire sur chaque base :
   - `pnpm settings:onboarding 72 10 5 60` (CT-07) ;
   - `pnpm settings:sales 72` (BD-05) ;
   - `pnpm payments:method …` avec les libellés et instructions fournis par les responsables
     (numéro marchand compris) : rien n'est inventé ;
   - la devise de règlement attend BD-11 : aucune commande ni aucun écran ne crée encore une
     devise (limite connue, voir `launch-readiness.md`).
6. **Premier administrateur** : `pnpm admin:create`, puis connexion immédiate et configuration de la
   double authentification. Créer au moins deux administrateurs, pour qu'une perte de téléphone ne
   bloque pas l'équipe.
7. **Paramètres dans l'administration** : marque et coordonnées (BD-12), taux de commission
   (BD-01), chacun avec un motif.
8. **Démarrage** : `pnpm start` et `pnpm worker`, sous un gestionnaire qui les redémarre.
9. **Contrôles** :
   - `GET /api/health` répond 200 (503 si la base ne répond pas) : c'est la sonde à donner à la
     surveillance ;
   - `pnpm launch:check preproduction` (ou `production`) : aucun point « BLOQUANT » ;
   - page Administration › Exploitation : rien de « manquant » ;
   - un premier e-mail réel (un lien « mot de passe oublié » vers l'adresse d'un exploitant) arrive
     et apparaît « envoyé » dans Administration › Envois.
10. **Sauvegarde initiale** : `pnpm ops:backup <dossier>`, puis `pnpm ops:restore <dossier> --verify`
    (`operations.md`, section 4), et un exercice de restauration dans une base neuve de l'hébergement, durée notée.

## 5. Mise à jour

1. Lire les notes de la version : migrations, nouvelles variables, nouveaux réglages.
2. **Sauvegarder et vérifier** la base et les fichiers (`operations.md`, section 4). Sans sauvegarde
   vérifiée, pas de mise à jour qui touche la base.
3. Récupérer l'étiquette, `pnpm install --frozen-lockfile`, `pnpm build`.
4. Arrêter le worker, puis appliquer `pnpm db:deploy`. Les migrations ajoutent et ne détruisent
   rien (vérifié par `tests/unit/migrations.test.ts`) : l'application précédente continue de
   tourner pendant ce temps.
5. Redémarrer l'application, puis le worker.
6. Contrôler `/api/health`, `pnpm launch:check <cible>`, la page Exploitation, un parcours court
   (catalogue, connexion d'un administrateur).

## 6. Retour arrière

| Situation | Retour arrière |
|-----------|----------------|
| La version ne contient **aucune migration** | Revenir à l'étiquette précédente : `git checkout`, `pnpm install --frozen-lockfile`, `pnpm build`, redémarrer l'application et le worker. Aucune donnée n'est perdue. |
| La version contient une migration, **pas encore appliquée** | Même chose : la base n'a pas changé. |
| La migration a **échoué** en cours | `pnpm launch:check` la signale (« migration interrompue »). Ne pas la relancer à l'aveugle : lire l'erreur, puis restaurer la sauvegarde d'avant dans une base neuve et repartir de la version précédente. |
| La migration est **appliquée** et la version doit être retirée | Les migrations ne se défont pas. Restaurer la sauvegarde faite juste avant (`pnpm ops:restore`, dans une base **neuve**), pointer `DATABASE_URL` dessus, redéployer l'étiquette précédente. Les opérations enregistrées entre la sauvegarde et le retour arrière sont perdues dans la base : elles se reconstituent depuis les justificatifs et le journal du serveur. |

`pnpm launch:check` refuse aussi une base plus récente que le code (migration inconnue du code) :
c'est le signe d'un retour arrière du code sans retour arrière de la base.

## 7. Reprise après incident

Les incidents courants (e-mails, worker, configuration, vendeur suspect, secret exposé) sont
traités dans `operations.md`, section 6. Pour une reprise complète :

1. **Constater** : `/api/health`, journaux du serveur, page Exploitation ; noter l'heure.
2. **Limiter** : arrêter l'application et le worker si des données peuvent être abîmées.
3. **Reconstruire** si le serveur est perdu : nouveau serveur (section 2), variables depuis
   l'emplacement des secrets, code de l'étiquette en service, `pnpm install`, `pnpm build`.
4. **Restaurer** la dernière sauvegarde vérifiée dans une base neuve, avec les fichiers privés,
   en suivant `operations.md`, section 4 (« Restaurer »), puis `pnpm launch:check production`.
5. **Rouvrir** : application, worker, contrôles de la section 4 étape 9.
6. **Rattraper** : paiements déclarés, remises et reversements postérieurs à la sauvegarde, depuis
   les justificatifs (relevés de l'opérateur, bons signés) ; chaque correction est une opération
   nouvelle avec un motif, jamais une écriture directe en base.
7. **Noter** l'incident : date, cause, durée, données reconstituées, décision prise.

Accès administrateur perdu (téléphone et codes de secours) : après vérification de l'identité par
un autre canal que l'e-mail, sur le serveur,
`pnpm admin:reset-2fa <adresse> "<motif>"`. Le mot de passe reste, les sessions se ferment, la
personne reconfigure son application à la connexion suivante ; la remise à zéro et son motif
restent dans le journal d'audit.

Mot de passe administrateur oublié : `pnpm admin:reset-password`, sur le serveur. La commande affiche
la base visée, puis demande l'adresse et le nouveau mot de passe, masqué. La double authentification
reste demandée.

## 8. À compléter avec les choix d'hébergement (BD-12, CT-03, CT-04)

- Service d'hébergement, manière d'y lancer les deux processus, journaux et alertes.
- Service SMTP et son mode « test » pour la préproduction (aucune livraison aux vraies adresses).
- Stockage des fichiers privés : dossier persistant ou service objet. Un adaptateur Vercel Blob
  (accès privé, `STORAGE_DRIVER=vercel-blob`) existe pour la démonstration en ligne
  ([deploiement-vercel.md](deploiement-vercel.md)) ; il n'engage pas le choix de production.
- Hébergement sans processus permanent : la route `/api/cron/background` (protégée par `CRON_SECRET`)
  fait une passe du worker, et `BACKGROUND_ON_REQUEST=on` en lance une après chaque page privée.
- Sauvegardes automatiques de la base par l'hébergeur, en plus de `pnpm ops:backup` : fréquence,
  durée de garde (BD-10), emplacement chiffré.
- Alertes : sonde `/api/health`, événements en attente qui vieillissent, e-mails en échec.
- Durée mesurée d'une restauration réelle sur cet hébergement.
