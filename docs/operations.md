# Exploitation de la plateforme

Dernière mise à jour : 13 décembre 2026 (lot 25 : remise à zéro de la double authentification ; déploiement dans `deployment.md`).

Ce document décrit ce que l'équipe peut faire pour faire tourner la plateforme, ce qu'elle ne doit
jamais faire, et comment réagir à un incident. Il ne fixe aucune valeur métier : les durées, taux,
moyens de paiement, coordonnées et la marque sont des décisions (voir `business-decisions.md`),
saisies dans l'administration.

## 1. Principes

- **Aucun faux succès.** Un service absent ou en échec est montré tel quel : la page
  « Exploitation » de l'administration dit ce qui manque, les envois en échec restent visibles
  dans « Envois », et une commande serveur qui échoue sort avec un code d'erreur et un message.
- **Rien n'est réécrit.** Une opération enregistrée (vente, commission, écriture vendeur, document,
  trace d'audit, historique d'état) ne se modifie ni ne s'efface. Une erreur se corrige par une
  opération nouvelle (correction d'un compte vendeur, remboursement, nouveau taux daté).
- **Un changement sensible a un auteur, une date et un motif.** L'administration demande le motif ;
  le journal d'audit le garde.
- **Les secrets restent sur le serveur.** Mots de passe, clés, accès SMTP et adresses de base de
  données sont dans l'environnement du serveur, jamais dans les paramètres, les pages, le journal
  d'audit ni les exports.

## 2. Actions possibles et actions interdites

| Besoin | Action prévue | Interdit |
|--------|---------------|----------|
| Changer la marque, les coordonnées, les durées d'invitation et de blocage, un moyen de paiement | Administration › Paramètres, avec un motif | Modifier `platform_settings` à la main en base |
| Changer le taux de commission | Administration › Commissions : nouveau taux daté, avec un motif | Modifier un taux passé ou une commission figée |
| Corriger le compte d'un vendeur | Administration › Commissions › vendeur : ligne de correction motivée | Modifier ou supprimer une écriture |
| Arrêter un vendeur | Administration › Vendeurs › fiche : « Suspendre », avec un motif envoyé au vendeur | Supprimer le vendeur, ses annonces ou ses ventes |
| Changer les coordonnées de reversement | Le vendeur les demande ; l'équipe les vérifie par un autre canal que l'e-mail, puis valide ou refuse avec un motif | Saisir des coordonnées à la place du vendeur, payer vers des coordonnées non validées |
| Relancer un e-mail ou une tâche en échec | Administration › Envois : « Relancer » | Marquer un événement comme traité sans l'avoir traité |
| Enquêter | Administration › Journal d'audit (filtres, export Excel) | Effacer ou modifier une trace |
| Sauvegarder, restaurer | `pnpm ops:backup`, `pnpm ops:restore` (section 4) | Restaurer dans la base en service ; laisser une sauvegarde en clair sur un poste |

Une suspension bloque les nouvelles annonces, les nouveaux devis et les nouvelles ventes (le
catalogue ne montre que les vendeurs actifs, et l'acceptation d'un devis vérifie le vendeur). Les
commandes déjà passées continuent : l'équipe confirme les paiements, organise la livraison, traite
les réclamations, rembourse et reverse. Le vendeur suspendu garde une lecture seule (BD-07).

## 3. Surveillance

La page **Administration › Exploitation** montre :

- l'état de la configuration : chaque élément nécessaire, « en place », « manquant » ou
  « provisoire », avec la décision attendue et l'endroit où le corriger ;
- les tâches de fond : événements en attente, en échec, bloqués par une tâche arrêtée, e-mails en
  échec ou envoyés, et l'âge du plus ancien événement en attente ;
- les commandes de sauvegarde.

Le worker (`pnpm worker`) doit tourner en permanence : il envoie les e-mails, termine le blocage des
commandes sans paiement et signale les invitations expirées. S'il s'arrête, les événements
s'accumulent « en attente » ; ils sont repris à son redémarrage, sans perte.

## 4. Sauvegarde et restauration

### Sauvegarder

```
pnpm ops:backup [dossier]
```

Écrit `dossier/sauvegarde-AAAAMMJJ-HHMMSS/` (par défaut `./backups/`, exclu de git) :
`manifest.json`, un fichier compressé par table et, si le stockage est local, une copie des
fichiers privés. Toutes les tables sont lues dans un même instantané : elles concordent entre elles.
Chaque fichier porte son empreinte SHA-256 et chaque table l'empreinte MD5 de ses lignes, calculée
par PostgreSQL.

La sauvegarde contient des données personnelles et des empreintes de mots de passe : la déplacer
aussitôt vers un emplacement chiffré, hors du serveur, lisible des seuls exploitants. Avec un
stockage objet (CT-04, à choisir), les fichiers privés ne sont pas copiés : leur sauvegarde relève
du service de stockage (versions, réplication), à prévoir avec l'hébergement (BD-12).

La fréquence et la durée de garde des sauvegardes dépendent de l'hébergement et de la politique de
conservation, non décidées (BD-10, BD-12). Rien n'est planifié automatiquement aujourd'hui.

### Vérifier une sauvegarde

```
pnpm ops:restore <dossier> --verify
```

Recalcule les empreintes de tous les fichiers. Une sauvegarde altérée ou incomplète est signalée et
la commande sort en erreur.

### Restaurer

1. Créer une base **neuve** (jamais la base en service).
2. Y appliquer les migrations du code qui a fait la sauvegarde : `pnpm db:deploy`, avec
   `DATABASE_URL` pointant sur la base neuve.
3. Restaurer :

   ```
   RESTORE_DATABASE_URL=<base neuve> RESTORE_STORAGE_DIR=<dossier vide> pnpm ops:restore <dossier>
   ```

La commande refuse : une sauvegarde altérée ; une base cible dont les migrations ne sont pas celles
de la sauvegarde ; une base cible qui contient la moindre ligne ; un dossier de fichiers non vide.
Les lignes sont chargées dans une seule transaction, règles de la base suspendues pendant le
chargement (rôle superutilisateur ou équivalent nécessaire) ; chaque table doit redonner son
nombre de lignes et son empreinte **avant** la validation. Sinon rien n'est enregistré.
4. Pointer l'application sur la base restaurée, redémarrer l'application et le worker, contrôler la
   page Exploitation.

### Exercice de restauration hors production

Exécuté par le test `tests/integration/operations/backup.test.ts` à chaque `pnpm check` : la base de
test, avec une vente payée, est sauvegardée, puis restaurée dans une base neuve
`marketplace_restore_test` migrée à la même version ; les empreintes de toutes les tables
concordent, les fichiers privés sont identiques, les règles de la base fonctionnent de nouveau
après le chargement (une trace d'audit reste non modifiable), et une seconde restauration dans la
même base est refusée. Une sauvegarde altérée, une version différente et la base en service comme
cible sont refusées.

À refaire avant la mise en production avec l'hébergement retenu (TEC-06, lot 25) : sauvegarde de
la base réelle, restauration dans une base neuve de cet hébergement, mesure de la durée.

### Retour arrière d'une mise à jour

Les migrations ne se défont pas : un retour arrière est une restauration de la sauvegarde faite
juste avant la mise à jour, avec la version précédente du code. D'où : **sauvegarder et vérifier
avant chaque `pnpm db:deploy` en production.**

## 5. Conservation des données

La durée de conservation n'est pas décidée (BD-10). Aucune donnée n'est effacée automatiquement ;
les traces d'audit, historiques, écritures et documents sont permanents par construction. Une
purge ne sera écrite qu'une fois la politique validée.

## 6. Incidents

Pour chaque incident : constater (page Exploitation, journal d'audit, journaux du serveur),
limiter, corriger, puis noter ce qui s'est passé avec la date et les décisions prises.

| Incident | Signe | Réaction |
|----------|-------|----------|
| Les e-mails ne partent plus | Exploitation : e-mails en échec ; Envois : erreur SMTP | Vérifier la configuration SMTP sur le serveur, puis « Relancer » les événements en échec. Ne pas renvoyer les messages à la main. |
| Le worker est arrêté | Événements en attente qui vieillissent, événements bloqués | Redémarrer `pnpm worker` ; les événements sont repris. |
| Configuration manquante | Exploitation : élément « manquant » | La fonction concernée refuse avec un message clair ; saisir la valeur (Paramètres) ou corriger l'environnement. |
| Base indisponible ou corrompue | Erreurs 500, journaux du serveur | Arrêter l'application, restaurer la dernière sauvegarde vérifiée dans une base neuve (section 4), redémarrer. Les opérations postérieures à la sauvegarde sont à reconstituer depuis les justificatifs. |
| Vendeur suspect | Réclamations, signalements | Suspendre avec un motif ; traiter les commandes en cours ; ne rien supprimer. |
| Demande de changement de coordonnées douteuse | Notification « coordonnées à vérifier » | Contacter le vendeur par un canal connu (pas l'e-mail de la demande) ; refuser avec un motif si le doute demeure. |
| Fuite possible d'un secret | — | Changer le secret sur le serveur (clé, mot de passe SMTP, base), redémarrer ; la clé de chiffrement change aussi les secrets de double authentification, à réenrôler. |
| Accès administrateur perdu | Plus de second facteur | Codes de secours ; à défaut, après vérification de l'identité par un autre canal que l'e-mail, `pnpm admin:reset-2fa <adresse> "<motif>"` sur le serveur (lot 25) : second facteur et codes supprimés, sessions fermées, mot de passe conservé, trace d'audit. La personne reconfigure son application à la connexion suivante. |
