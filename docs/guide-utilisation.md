# Guide d'utilisation et de présentation

Dernière mise à jour : 9 décembre 2026 (après le lot 23).

Ce guide explique la plateforme telle qu'elle fonctionne aujourd'hui : comment la démarrer, se
connecter, s'inscrire, et ce que chaque rôle peut faire. Il sert aussi de fil conducteur pour une
démonstration. Les valeurs métier (taux, durées, moyens de paiement…) ne sont pas écrites ici :
elles sont des décisions (`business-decisions.md`) saisies dans l'administration.

---

## 1. La plateforme en une minute

Une place de marché de véhicules à Djibouti (voitures, pick-up, camions, bus, motos…) avec trois
rôles :

| Rôle | Qui | Ce qu'il fait |
|------|-----|---------------|
| **Client** | Un acheteur | Parcourt le catalogue, pose une question, demande un devis ou une visite, accepte un devis, paie, suit la livraison, réclame. |
| **Vendeur** | Une société admise par l'équipe | Publie ses véhicules (après modération), suit ses ventes, prépare l'enlèvement, reçoit ses reversements. |
| **Administrateur** | L'équipe de la plateforme | Admet les vendeurs, modère les annonces, répond aux clients et envoie les devis, confirme les paiements, organise la livraison, traite les réclamations, rembourse, reverse aux vendeurs, règle la plateforme. |

Le principe : **le client ne paie jamais le vendeur directement.** Il paie la plateforme ; l'équipe
confirme le paiement ; la commission est alors figée ; après la livraison, la part du vendeur
devient reversable et l'équipe lui verse.

Trois règles à dire en présentation :

1. **Rien n'est réécrit.** Une vente, une commission, une écriture, un document ou une trace
   d'audit ne se modifie jamais : une erreur se corrige par une nouvelle opération.
2. **Tout changement sensible a un auteur, une date et un motif**, visibles dans le journal d'audit.
3. **Aucun faux succès.** Si un service manque (e-mail, stockage…), la plateforme le dit au lieu de
   faire semblant.

---

## 2. Démarrer la plateforme en local

### Première installation (une seule fois)

Les étapes détaillées sont dans le `README.md`. En résumé :

```
pnpm install
pnpm db:start        # terminal 1, à laisser ouvert : la base PostgreSQL locale
pnpm db:deploy       # terminal 2 : crée les tables
pnpm db:seed         # données fictives : un client, un vendeur, un véhicule par catégorie
pnpm admin:create    # crée votre compte administrateur (mot de passe saisi masqué)
```

`.env` doit contenir `AUTH_ENCRYPTION_KEY` (sinon pas de double authentification administrateur) et
`SEED_DEMO_PASSWORD` **avant** `pnpm db:seed` (c'est le mot de passe des comptes client et vendeur
fictifs).

### À chaque démonstration : trois terminaux

| Terminal | Commande | Rôle |
|----------|----------|------|
| 1 | `pnpm db:start` | La base de données. |
| 2 | `pnpm dev` | Le site, sur http://localhost:3000 |
| 3 | `pnpm worker` | Les tâches de fond : e-mails, notifications, fin du blocage des commandes non payées. Sans lui, les notifications n'arrivent pas. |

### Comptes de démonstration

| Rôle | Adresse | Mot de passe |
|------|---------|--------------|
| Client | `client@example.test` | La valeur de `SEED_DEMO_PASSWORD` dans `.env` |
| Vendeur | `vendeur@example.test` | La même |
| Administrateur | Celle choisie avec `pnpm admin:create` | Celui choisi à la création, puis le code de l'application d'authentification |

### ⚠️ Les e-mails en local

Aujourd'hui `.env` contient `MAIL_TRANSPORT="disabled"` : **aucun e-mail ne part**. Conséquence :
le code de vérification d'un nouveau client, le lien d'invitation d'un vendeur et le lien « mot de
passe oublié » n'arrivent nulle part (l'échec est visible dans Administration › Envois).

Pour la présentation :

- montrez les parcours avec les **comptes de démonstration**, déjà vérifiés ;
- pour montrer une vraie inscription ou une vraie admission de vendeur, il faut un serveur SMTP
  (`MAIL_TRANSPORT="smtp"` et les réglages `SMTP_*`). Le choix est fait (CT-03 : n'importe quel
  fournisseur SMTP), le compte reste à créer : c'est une tâche du lot 25.

### Réglages à faire une fois avant une vente de démonstration

Sans ces réglages, la plateforme refuse proprement l'opération concernée. La page
**Administration › Exploitation** montre ce qui manque.

| Réglage | Où | Nécessaire pour |
|---------|----|-----------------|
| Durées d'invitation et du code | Administration › Paramètres | Admettre un vendeur |
| Durée de blocage d'une commande | Administration › Paramètres | Accepter un devis |
| Au moins un moyen de paiement actif | Administration › Paramètres | Déclarer un paiement |
| Taux de commission en vigueur | Administration › Commissions | Confirmer un paiement |

Chaque réglage demande un **motif**. En démonstration, saisissez des valeurs marquées comme fictives
(« valeur de démonstration ») : elles ne remplacent pas les décisions.

---

## 3. Connexion, inscription, accès

| Besoin | Page | Ce qui se passe |
|--------|------|-----------------|
| Se connecter (tous les rôles) | `/connexion` | Adresse + mot de passe. Chacun arrive dans son espace : client `/compte`, vendeur `/vendeur`, administrateur `/admin`. Trop d'essais ratés bloquent un moment. |
| Créer un compte client | `/inscription` | Nom, adresse e-mail, mot de passe, téléphone facultatif. Un code est envoyé par e-mail ; tant qu'il n'est pas saisi (`/compte/verification`), le client peut naviguer mais ne peut rien engager (ni demande, ni commande). |
| Mot de passe oublié | `/mot-de-passe-oublie` | Un lien à usage unique et limité dans le temps est envoyé par e-mail (`/reinitialisation/…`). La réponse est la même que l'adresse existe ou non. |
| Devenir vendeur | `/devenir-vendeur` | Formulaire de candidature ; pas de compte tout de suite (voir section 5). |
| Double authentification administrateur | `/connexion/double-authentification` puis `/connexion/verification` | Une fois : relier une application d'authentification du téléphone au compte et noter les codes de secours. Ensuite, à chaque connexion : le code à 6 chiffres. Sans ce code, un administrateur ne voit aucune donnée. Pas à pas ci-dessous. |
| Langue | En-tête du site | Français, anglais ou chinois. |

### Double authentification de l'administrateur, pas à pas

Seuls les administrateurs la passent. Les clients et les vendeurs se connectent avec leur e-mail et
leur mot de passe, rien de plus.

**Pourquoi** : un administrateur confirme les paiements, exécute les reversements et valide les
coordonnées bancaires des vendeurs. Avec un mot de passe volé seul, on ne peut rien faire : il
faut aussi le téléphone de l'administrateur.

**Ce qu'il faut** : un téléphone avec une application d'authentification gratuite, au choix :
Google Authenticator, Microsoft Authenticator ou Authy (App Store ou Play Store). Elle fonctionne
sans réseau.

**1. Une seule fois : relier le téléphone au compte**

1. Sur l'ordinateur, se connecter à `/connexion` avec l'e-mail et le mot de passe administrateur.
   La plateforme ouvre « Configurer la double authentification ».
2. Cliquer sur **Commencer la configuration**. Une **clé de configuration** s'affiche : une suite de
   32 lettres et chiffres.
3. Sur le téléphone, ouvrir l'application d'authentification :
   - Google Authenticator : bouton **+**, puis **Saisir une clé de configuration** ;
   - Microsoft Authenticator : **+**, **Autre compte**, puis **Entrer le code manuellement** ;
   - Authy : **+**, puis **Enter key manually**.
4. Nom du compte : par exemple « Marketplace admin ». Clé : recopier la clé affichée à l'écran (les
   espaces ne comptent pas). Type : **basé sur l'heure** (choix par défaut).
5. L'application affiche alors un code à 6 chiffres qui change toutes les 30 secondes. Le taper
   dans « Code affiché par l'application », puis cliquer sur **Activer**.
6. La plateforme affiche **dix codes de secours**. Les noter tout de suite, sur papier ou dans un
   gestionnaire de mots de passe : **ils ne seront plus jamais affichés**. Puis cliquer sur
   **J'ai noté mes codes, continuer**.

Raccourci : si cette page est ouverte sur le téléphone lui-même, le lien « ouvrir directement
l'application » ajoute le compte sans recopier la clé.

**2. À chaque connexion**

1. Se connecter avec l'e-mail et le mot de passe. La page « Double authentification » demande le
   **Code de vérification**.
2. Ouvrir l'application sur le téléphone, lire le code de la ligne de la plateforme, le taper,
   cliquer sur **Valider**. Si le code est sur le point de changer, attendre le suivant.
3. Chaque code ne sert qu'une fois ; trop de codes faux bloquent les essais un moment.

**3. Si le téléphone est perdu ou changé**

- Taper un des **codes de secours** à la place du code de l'application. Chaque code de secours ne
  sert qu'une fois.
- Sans téléphone ni code de secours, l'administrateur ne peut plus entrer. Un exploitant vérifie
  son identité par un autre canal que l'e-mail, puis lance sur le serveur
  `pnpm admin:reset-2fa <adresse> "<motif>"` : le mot de passe reste, les sessions se ferment, et
  l'administrateur reconfigure son application à la connexion suivante. L'opération reste dans le
  journal d'audit. Conseil : avoir au moins deux administrateurs.

**Pour la démonstration** : installer l'application et relier le compte **avant** la présentation,
garder le téléphone à portée de main, et montrer qu'avec le mot de passe seul l'administration
reste fermée.

---

## 4. Le client

### Trouver un véhicule

- **Catalogue** `/vehicules` : recherche par mot, filtres par catégorie, prix, année…, puis la fiche d'un véhicule
  (`/vehicules/<référence>`) avec photos, caractéristiques et prix.
- Seuls les véhicules **approuvés** de vendeurs **actifs** sont visibles.

### Demander

Depuis la fiche, connecté et vérifié, le client envoie une **demande** de trois sortes :
information, **devis** ou visite. Il la suit dans **Mon compte › Demandes** : fil de messages,
réponses de l'équipe, devis reçus.

### Le devis et la commande

1. L'équipe envoie un **devis** : prix, remise éventuelle, frais (par exemple livraison), total.
2. Le client peut demander une modification (nouvelle version) ou **accepter**.
3. Accepter crée une **commande** : le véhicule est **bloqué** pour lui pendant la durée réglée.
   Personne d'autre ne peut l'acheter pendant ce temps.

### Payer

Dans la commande (**Mon compte › Commandes**), le client **déclare son paiement** : moyen de
paiement, référence de l'opération (par exemple la référence du mobile money), justificatif
facultatif. Il n'y a **pas de paiement en ligne** (BD-03) : l'équipe vérifie la réception et
confirme. Sans paiement confirmé à la fin du blocage, la commande est annulée et le véhicule libéré.

### Suivre la livraison

**Mon compte › Livraisons** : étapes (enlevé, en transit, arrivé, rendez-vous), estimations,
incidents, puis remise.

### Documents, réclamations, notifications

- **Documents** : devis, confirmation de commande, reçu de paiement, bon de livraison, reçu de
  remboursement, à télécharger en PDF.
- **Réclamations** : sur une commande payée, le client ouvre une réclamation avec message et pièces ;
  l'équipe l'examine, lui pose des questions, la résout (éventuellement par un remboursement).
- **Notifications** : la cloche de l'en-tête ; les mêmes informations arrivent aussi par e-mail.
- **Profil** : nom, téléphone, langue.

---

## 5. Le vendeur

### Être admis (de la candidature à l'activation)

1. **Candidature** sur `/devenir-vendeur` : société, contact, activité.
2. L'équipe l'examine (**Administration › Candidatures**) : notes internes, puis acceptation ou
   refus motivé.
3. Acceptée : le candidat reçoit un **lien d'invitation** par e-mail (durée limitée), puis un
   **code** par e-mail pour prouver l'adresse.
4. Il crée son accès (mot de passe), puis remplit son **dossier** : société, catégories de
   véhicules, **coordonnées de reversement**, pièces justificatives.
5. Il **soumet** le dossier. L'équipe (**Administration › Vendeurs**) **active** le vendeur, lui
   **demande des corrections** (il corrige et resoumet) ou **refuse**, avec un motif envoyé par
   e-mail.

### Publier un véhicule

1. **Mes annonces › Nouvelle annonce** : catégorie, identifiant du véhicule (numéro de châssis…),
   marque, modèle, année, prix, caractéristiques propres à la catégorie.
2. Ajouter les **photos** (la première est la vignette du catalogue) et éventuellement un rapport
   d'inspection.
3. **Soumettre** : l'annonce part en **modération**. L'équipe l'approuve (elle devient publique) ou
   la refuse / demande des corrections avec un motif.
4. Modifier une annonce publiée crée une **nouvelle version** à modérer ; l'ancienne reste en ligne
   en attendant. Le vendeur peut aussi **masquer** puis remettre une annonce. Rien n'est supprimé.
5. Un même véhicule ne peut pas être publié deux fois.

### Vendre

- Le vendeur **ne négocie pas** : c'est l'équipe qui répond aux clients et envoie les devis.
- **Mes ventes** : commandes de ses véhicules, montant, commission, net.
- À l'ouverture de la livraison, il **confirme que le véhicule est prêt** pour l'enlèvement.
- **Réclamations** : il voit celles qui concernent ses ventes et peut y répondre.

### Être payé

- **Reversements** : relevé (sommes en attente, reversables, versées), détail de chaque reversement
  avec son justificatif de virement.
- **Coordonnées de reversement** : un vendeur actif peut **demander un changement** ; il est
  appliqué seulement après vérification et validation par l'équipe. En attendant, les reversements
  partent sur les anciennes coordonnées.
- **Documents** (relevés) et **Rapports** (tableau de bord de ses ventes, export Excel/PDF).

### Vendeur suspendu

L'équipe peut **suspendre** un vendeur avec un motif : ses annonces disparaissent du catalogue, il
ne peut plus rien créer ni vendre, mais il garde la **lecture** de son historique, et l'équipe
termine ses commandes en cours (paiement, livraison, reversement). L'équipe peut le **réactiver**.

---

## 6. L'administrateur

Menu de gauche de `/admin`, dans l'ordre du travail quotidien.

| Écran | Ce qu'on y fait |
|-------|-----------------|
| **Accueil** | Ce qui attend l'équipe : candidatures, dossiers, annonces à modérer, demandes, paiements à vérifier, livraisons, réclamations. |
| **Candidatures** | Examiner, annoter, accepter (envoie l'invitation), refuser ; renvoyer ou révoquer un lien. |
| **Vendeurs** | Dossier complet ; activer, demander des corrections, refuser ; **suspendre / réactiver** ; **valider ou refuser un changement de coordonnées de reversement** (après vérification par téléphone ou autre canal connu). |
| **Annonces** | File de modération : comparer avec la version publiée, approuver, refuser, demander des corrections. |
| **Demandes** | Répondre aux clients, **envoyer un devis** (prix, remise, frais), clore une demande. |
| **Commandes** | Voir toutes les commandes ; annuler avec un motif. Avant le paiement, le véhicule est libéré aussitôt ; après le paiement et avant la remise, l'argent est rendu par un remboursement et le véhicule revient en vente après contrôle ; après la remise, c'est une réclamation. |
| **Paiements** | Rapprocher : **confirmer** (la commission est figée, la vente est acquise) ou **rejeter** avec un motif. |
| **Livraisons** | Ouvrir la livraison d'une commande payée, planifier, enregistrer les étapes, signaler un incident, **confirmer la remise** avec destinataire et preuve. |
| **Réclamations** | Examiner, demander une réponse, résoudre, clore. |
| **Remboursements** | Demander, examiner, approuver ou refuser, enregistrer l'exécution (ou l'échec). La part du vendeur est corrigée automatiquement. |
| **Commissions** | Enregistrer un **nouveau taux daté** (jamais rétroactif), consulter le compte de chaque vendeur, ajouter une correction motivée. |
| **Reversements** | Préparer un reversement pour un vendeur, l'approuver, le lancer, enregistrer l'exécution avec la référence et le justificatif du virement ; le mettre en attente ou en échec. Un reversement ne paie que des ventes livrées, sans litige bloquant. |
| **Rapports** | Tableaux de bord par période, exports Excel et PDF. |
| **Envois** | Journal des e-mails et des tâches ; **relancer** ce qui a échoué. |
| **Notifications** | Les notifications de l'équipe. |
| **Référentiels** | Catégories et champs des véhicules. |
| **Paramètres** | Marque et coordonnées, invitation et code, durée de blocage, moyens de paiement, devises, langues, modèles d'e-mail ; chaque changement avec un motif. |
| **Journal d'audit** | Qui a fait quoi, quand et pourquoi ; filtres et export Excel. Les secrets n'y figurent jamais. |
| **Exploitation** | État de la configuration (en place / manquant / provisoire), tâches de fond, commandes de sauvegarde. |

---

## 7. Scénario de démonstration de bout en bout (≈ 20 minutes)

Préparation : les trois terminaux tournent, les réglages de la section 2 sont faits. Utilisez deux
navigateurs (ou une fenêtre privée) pour être client et administrateur en même temps.

1. **Visiteur** : page d'accueil, catalogue, filtres, fiche d'un véhicule. Changer de langue.
2. **Vendeur** (`vendeur@example.test`) : tableau de bord, créer une annonce avec photo, la
   soumettre.
3. **Administrateur** : connexion + code à 6 chiffres. Annonces › approuver l'annonce. Elle
   apparaît dans le catalogue.
4. **Client** (`client@example.test`) : sur la fiche, **demander un devis**.
5. **Administrateur** : Demandes › envoyer un devis avec des frais de livraison.
6. **Client** : accepter le devis → commande bloquée ; **déclarer le paiement**.
7. **Administrateur** : Paiements › **confirmer**. Montrer la commission figée (Commissions).
8. **Administrateur** : Livraisons › ouvrir, avancer les étapes ; **Vendeur** : confirmer que le
   véhicule est prêt ; **Administrateur** : confirmer la remise.
9. **Client** : documents PDF (devis, confirmation, reçu, bon de livraison) et notifications.
10. **Administrateur** : Reversements › préparer, approuver, lancer, enregistrer l'exécution ;
    **Vendeur** : voir le reversement et son justificatif.
11. **Administrateur** : Rapports (export Excel), Journal d'audit (toutes les actions de la démo
    avec leur auteur), Exploitation (ce qui reste à configurer).

Variantes si le temps le permet : réclamation et remboursement ; suspension d'un vendeur (son annonce
disparaît, la commande en cours continue) ; demande de changement de coordonnées de reversement.

---

## 8. Ce qui n'est pas encore là (à dire honnêtement)

| Sujet | État |
|-------|------|
| Paiement en ligne | Non : paiement déclaré par le client et confirmé par l'équipe (BD-03). |
| E-mails réels | Le fournisseur SMTP reste à configurer (lot 25). En local, aucun e-mail ne part. |
| Stockage des fichiers | Dossier local ; le stockage objet de production reste à choisir (CT-04). |
| Marque, domaine, hébergement | Non décidés (BD-12) : nom provisoire, page Contact « à venir ». |
| Factures et avoirs | Non émis tant que l'émetteur et les mentions ne sont pas décidés (BD-10). |
| Frais de livraison par zone | Saisis à la main dans chaque devis (BD-04). |
| Conservation des données | Durée non décidée (BD-10) : rien n'est effacé. |
| Recette (lot 24) | Faite en local : REC01 à REC12 conformes (`acceptance-report.md`). Aucun service réel testé. |
| Préproduction et lancement (lot 25) | Préparés : déploiement et retour arrière (`deployment.md`), contrôle `pnpm launch:check`, bilan (`launch-readiness.md`). Pas de serveur tant que l'hébergement, l'e-mail, le stockage et la marque ne sont pas choisis. |
