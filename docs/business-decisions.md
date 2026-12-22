# Décisions métier — Marketplace automobile Djibouti

Dernière mise à jour : 22 novembre 2026.

## Règle

Aucun taux, frais, délai de reversement, condition d'acompte, garantie ou règle fiscale n'est
inventé. Une décision ouverte reçoit une **réponse datée** avant l'activation des fonctions
qu'elle conditionne. En attendant, ces fonctions restent désactivées et l'écran explique pourquoi.
Les choix non bloquants restent configurables.

Trois distinctions s'appliquent partout :

- une preuve de paiement n'est pas un encaissement ;
- une annulation n'est pas un remboursement ;
- une approbation de reversement n'est pas son exécution.

## A. Décisions confirmées

Source : cahier des charges v2.0 du 15 novembre 2026, page 1.

| ID | Sujet | Décision |
|----|-------|----------|
| DC-01 | Modèle | Marketplace multivendeur. Le modèle de revente de stock propre est abandonné. |
| DC-02 | Rôles | Client, vendeur, administrateur de la plateforme. Exactement trois. |
| DC-03 | Revenus | Commission sur les ventes. |
| DC-04 | Paiement client | Encaissé par la plateforme. |
| DC-05 | Livraison | Organisée et assurée par l'équipe de la plateforme. |
| DC-06 | Vendeurs | Admission sur demande, avec deux validations administratives. |
| DC-07 | Identité | Marque propre à définir. Couleurs inspirées de l'image fournie, sans logo. Palette : `#0187CE`, `#02122C`, `#DD7C02`, `#FFFFFF`, fond dérivé `#F0F6FA`. |

## B. Propositions à valider

Le cahier les présente comme des propositions de mise en œuvre. Elles ne sont pas figées.

| ID | Proposition | Section | Décision liée | À valider avant le lot | Réponse | Date |
|----|-------------|---------|---------------|------------------------|---------|------|
| PR-01 | Une commande porte sur un seul véhicule physique. | §1 | BD-09 | 14 | Confirmée | 18 novembre 2026 |
| PR-02 | L'administrateur approuve chaque annonce avant publication. | §7 | BD-08 | 11 | Confirmée et étendue : toute nouvelle annonce et toute modification d'une annonce publiée (texte, prix, photos…) sont examinées avant d'être publiques ; la version approuvée reste visible pendant l'examen | 2 décembre 2026 |
| PR-03 | Catégories de départ : voiture et SUV, pick-up et utilitaire, camion, bus et minibus, moto, engin, avec les champs spécifiques listés. | §7 | BD-08 | 10 | Confirmée : les six catégories ouvrent au lancement | 2 décembre 2026 |
| PR-04 | Dossier vendeur de base : raison sociale, nom commercial, pays et adresse, représentant et fonction, téléphone, e-mail vérifié, activité, catégories, coordonnées de reversement. | §6 | BD-07 | 09 | Confirmée, coordonnées de reversement comprises | 2 décembre 2026 |
| PR-05 | Premier lot de paiement : enregistrement et rapprochement manuels, avec justificatif, référence, montant, devise, validateur. | §9 | BD-03 | 15 | Confirmée : voie manuelle au lancement | 3 décembre 2026 |
| PR-06 | Éligibilité au reversement : paiement client confirmé et livraison acceptée, sans litige ouvert bloquant. Le cahier interdit de l'activer sans validation métier. | §9 | BD-02 | 17 | Confirmée : livraison livrée (état « Livrée ») et aucune réclamation ouverte sur la commande ; le paiement confirmé est acquis puisque la vente n’est écrite qu’à sa confirmation. Les réserves de livraison ne bloquent pas | 5 décembre 2026 |
| PR-07 | États de commande, de reversement, de réclamation et étapes logistiques tels que listés dans `requirements.md`. | §8 à §11 | | 03 | En attente | |
| PR-08 | Français et anglais au lancement. | §2 | BD-11 | 05 | Confirmée, étendue au chinois simplifié | 22 novembre et 22 décembre 2026 |
| PR-09 | Méthode de connexion renforcée pour les administrateurs. | §14 | CT-05 | 04 | Confirmée : application d'authentification (TOTP) obligatoire, avec codes de secours | 22 novembre 2026 |
| PR-10 | Pile technique : Next.js App Router, TypeScript, PostgreSQL, Prisma, Tailwind, composants accessibles, stockage objet privé, traitement asynchrone. | §14 | CT-02 | 02 | Confirmée | 18 novembre 2026 |
| PR-11 | Un compte a un seul rôle, qui ne change pas. Une personne qui vend et qui achète utilise deux comptes. | §3 | | 04 | Confirmée | 22 novembre 2026 |
| PR-12 | Un numéro VIN n'est soumis ou publié qu'une fois sur la plateforme. Un numéro de série présent chez deux vendeurs est seulement signalé à l'administrateur, parce que deux constructeurs peuvent utiliser le même. | §7 | BD-08 | 11 | Confirmée | 2 décembre 2026 |
| PR-13 | Un encaissement n'est confirmé qu'avec une référence de banque ou de prestataire. Une fois confirmé, il ne se modifie plus : une erreur se corrige par un remboursement. | §9 | BD-03 | 15 | Confirmée | 3 décembre 2026 |
| PR-14 | Un remboursement se rattache à un paiement précis et ne peut pas dépasser ce paiement. | §11 | BD-06 | 19 | Confirmée : demandé, vérifié, approuvé puis exécuté par l’équipe avec la référence et la preuve du transfert ; « Remboursé » seulement une fois exécuté ; un remboursement retiré libère son montant | 6 décembre 2026 |
| PR-15 | Une fois un reversement approuvé, la liste des ventes qu'il couvre ne change plus et l'approbation ne se défait pas. Il est payé en entier, ou il échoue en entier ; un reversement échoué le reste, et une nouvelle tentative est un nouveau reversement. Un reversement ne s'approuve que sur des coordonnées validées. | §9 | BD-02 | 17 | Confirmée : approbation par un administrateur ; un reversement non approuvé peut être retiré, ce qui libère ses écritures | 5 décembre 2026 |
| PR-16 | Une annonce n'a qu'une modification en cours à la fois, à côté de sa version approuvée. | §7 | BD-08 | 11 | Confirmée avec PR-02 (toute modification est examinée) | 2 décembre 2026 |

PR-11 à PR-16 sont des choix de modélisation du prompt 03 : la base les applique déjà. Ils ne
fixent ni montant, ni taux, ni délai. Si l'un d'eux ne convient pas, une migration le corrige
avant le lot indiqué, sans perte de données.

PR-07 est dans le même cas : les états proposés par le cahier (commande, reversement, réclamation,
étapes logistiques) sont repris tels quels par la base au prompt 03, alors que la proposition
attend encore sa réponse. Ajouter un état plus tard est simple. En retirer un demande une
migration, facile tant qu'aucune vente réelle n'existe : la réponse à PR-07 est donc attendue
avant le lot 14.

## C. Décisions ouvertes

Source : cahier des charges, section 16. Les douze lignes sont reprises sans ajout.

| ID | Sujet | Décision attendue | Impact : ce qui reste désactivé en attendant | Lots concernés | Réponse | Date |
|----|-------|-------------------|----------------------------------------------|----------------|---------|------|
| BD-01 | Commission | Taux, base, frais inclus ou exclus, exceptions par vendeur, arrondi | Les exceptions par vendeur (aucun écran pour les saisir) ; tout reversement relève de BD-02. Aucun taux n'est livré : l'équipe l'enregistre dans « Commissions » et aucun paiement ne se confirme sans lui. | 16, 17, 22 | Partielle (3 décembre 2026) : base = prix du véhicule après remise, frais du devis exclus ; les frais du devis reviennent à la plateforme ; commission figée à la confirmation du paiement (aucune écriture pour une commande annulée) ; arrondi à l’unité la plus proche, la moitié vers le haut. Taux : saisi par l’équipe, non fixé ici. Exceptions par vendeur : en attente | 3 décembre 2026 |
| BD-02 | Reversement | Déclencheur, délai, validation, retenues, traitement des litiges | Le délai avant reversement et toute retenue de garantie (aucun n’est appliqué) ; le blocage lié aux incidents de livraison au-delà des réclamations (lots 18-19) | 17, 18, 19 | Partielle (5 décembre 2026) : déclencheur = livraison acceptée sans réclamation ouverte ; validation par un administrateur ; ce que le vendeur doit après un versement est déduit des reversements suivants, jamais réclamé. Délai et retenue : en attente | 5 décembre 2026 |
| BD-03 | Paiement | Prestataire, moyens disponibles, paiement total ou acompte, rapprochement | Intégration d’un prestataire en ligne ; tout autre moyen que le mobile money | 15 | Partielle (3 décembre 2026) : voie manuelle (le client paie hors du site, déclare son paiement avec la référence de l’opérateur et un justificatif facultatif ; l’équipe confirme après rapprochement) ; un seul moyen, le mobile money ; un seul paiement, égal au total de la commande. Prestataire en ligne et numéro marchand : en attente | 3 décembre 2026 |
| BD-04 | Livraison | Zones couvertes, frais, assurance, importation, responsabilités opérationnelles | Calcul des frais par zone et choix de zone (les frais restent saisis dans chaque devis) ; tout parcours d’importation ; assurance et partage des responsabilités en cas de dommage | 13, 18 | Partielle (5 décembre 2026) : aucune importation au lancement ; la remise exige un fichier de preuve (bon signé) ou, à défaut, une justification écrite ; jamais de remise d’une commande non payée en totalité ; zones et frais comme aujourd’hui (frais saisis par l’équipe dans le devis, aucune grille). L’équipe de la plateforme organise l’enlèvement, le transport et la remise ; le vendeur confirme seulement la disponibilité. Assurance et responsabilités : en attente | 5 décembre 2026 |
| BD-05 | Réservation | Durée, acompte éventuel, expiration, paiement tardif | Plus rien pour le lot 14 : décision prise. La durée est un paramètre à enregistrer sur chaque base (`pnpm settings:sales 72`) | 14 | Confirmée : l’acceptation d’un devis crée la commande « en attente de paiement » et bloque le véhicule 72 heures, sans acompte. Sans paiement déclaré à temps, la commande est annulée et le véhicule libéré. Un paiement arrivé après l’annulation est traité à part (remboursement), jamais par une seconde vente | 2 décembre 2026 |
| BD-06 | Remboursement | Conditions, frais, ajustement de commission, vendeur déjà payé | Plus rien pour le lot 19 : décision prise | 19 | Confirmée (6 décembre 2026) : seule l’équipe annule une commande payée, jusqu’à la remise ; après la remise, seulement un remboursement à la suite d’une réclamation. La commission est rendue au prorata du montant remboursé. Une somme déjà reversée au vendeur devient une ligne négative de son compte, déduite des reversements suivants, avec une alerte à l’équipe ; jamais de prélèvement automatique. Aucun frais retenu : le montant rendu est net | 6 décembre 2026 |
| BD-07 | Vendeur | Pièces requises, conditions d'admission, accès après suspension | Liste des pièces obligatoires du dossier. L'accès après suspension est tranché. | 04, 09 | Partielle : un vendeur suspendu ou refusé garde une lecture seule de son dossier, de ses ventes passées, de ses reversements et de ses documents ; il ne peut plus rien créer ni modifier. Pièces obligatoires (2 décembre 2026) : extrait du registre du commerce (ou équivalent) et pièce d'identité du représentant ; les autres pièces sont facultatives. Conditions d'admission : appréciation de l'équipe, sans règle écrite. | 22 novembre 2026, 2 décembre 2026 |
| BD-08 | Catalogue | Catégories initiales, règle de modération, champs obligatoires par type | Publication d'annonces tant que la règle de modération et les champs obligatoires ne sont pas arrêtés | 10, 11 | Partielle (2 décembre 2026) : six catégories ouvertes (PR-03) ; champs obligatoires = socle commun (catégorie, marque, modèle, année, état, prix, devise, localisation, description, VIN ou numéro de série) ; champs propres à la catégorie facultatifs. Règle de modération (PR-02) : tout est examiné avant publication. | 2 décembre 2026 |
| BD-09 | Commande | Validation de la proposition « une unité par commande » | Plus rien : décision prise | 14 | Confirmé : une commande porte sur une seule unité physique | 18 novembre 2026 |
| BD-10 | Documents | Émetteur des factures, mentions, conservation, conditions contractuelles | Génération de factures et d'avoirs ; texte des conditions à accepter ; durée de conservation des documents | 09, 20 | Partielle (7 décembre 2026) : pas de facture ni d’avoir pour l’instant ; les documents émis (devis, confirmation de commande, reçus d’encaissement et de remboursement, bon de livraison, relevé de reversement) portent la mention « Ce document n’est pas une facture » et ne désignent pas de vendeur légal. Chaque document est émis une fois, au moment de l’opération, dans la langue de son destinataire, puis réimprimé à l’identique ; un relevé par reversement exécuté. Émetteur, mentions légales, conservation et conditions contractuelles : en attente | 7 décembre 2026 |
| BD-11 | Localisation | Devise de règlement, langues initiales, éventuelle conversion | Conversion entre devises, totaux multi-devises. Les langues sont tranchées. | 05, 13, 22 | Partielle : le site est en français, en anglais et en chinois simplifié (site, messages, e-mails, exports et documents PDF). Devise de règlement et conversion : en attente. | 22 novembre et 22 décembre 2026 |
| BD-12 | Exploitation | Nom de marque, domaine, hébergement, volumétrie, budget | Identité de marque définitive, mise en production, objectifs chiffrés de performance | 05, 20, 25 | En attente | |

Ce qui avance sans ces réponses : les lots 02 à 13. Le cahier le prévoit explicitement pour
l'admission vendeur et le catalogue (§16). Pour le catalogue, les catégories et champs proposés
sont construits comme un référentiel modifiable, sans figer BD-08. Le premier arrêt réel est le
lot 14, qui exige BD-05.

## D. Points de cadrage technique

Ce ne sont pas des règles commerciales, mais ils conditionnent le démarrage ou la mise en service.

| ID | Point | Pourquoi | Lots concernés | Réponse | Date |
|----|-------|----------|----------------|---------|------|
| CT-01 | Emplacement du dépôt | Le dossier d'origine était vide et placé dans le dépôt Git d'un autre projet. | 02 | Dépôt Git séparé, hors du projet `gestion_colis` | 17 novembre 2026 |
| CT-02 | Pile et versions | Le cahier propose une pile sans l'imposer ; les versions se vérifient dans les documentations officielles. | 02 | Next.js 16.4.6, React 19.3.1, TypeScript 5.9.3, PostgreSQL 18, Prisma 7.10.1, Tailwind 4.3. Détail et versions écartées dans `architecture.md`. | 18 novembre 2026 |
| CT-03 | Fournisseur d'e-mails transactionnels | Accusés de réception, invitations, OTP, notifications | 02, 06, 07, 21 | Partielle : envoi par SMTP générique, réglé dans l'environnement (`MAIL_TRANSPORT=smtp`, hôte, port, chiffrement, identifiants, expéditeur) ; tout fournisseur qui offre le SMTP convient. Le fournisseur lui-même, son compte et l'adresse d'expédition restent à choisir ; tant que rien n'est réglé, aucun e-mail ne part et chaque échec est visible dans Administration > Envois. | 9 décembre 2026 |
| CT-04 | Stockage objet privé | Justificatifs, médias privés, preuves de livraison, documents | 02, 09, 11, 20 | Partielle : dossier local privé pour le développement et les tests. Service de production en attente. | 18 novembre 2026 |
| CT-05 | Authentification et renforcement admin | Sessions, récupération d'accès, création sûre du premier administrateur, méthode renforcée proposée | 04 | Connexion par e-mail et mot de passe ; sessions en base, révocables ; récupération par lien envoyé par e-mail ; premier administrateur créé par une commande du serveur ; double authentification des administrateurs. Détail dans `permissions.md`. | 22 novembre 2026 |
| CT-06 | Traitement asynchrone et tâches planifiées | E-mails, expiration des réservations, reprise des envois | 02, 21 | File d'événements en base et worker, sans service tiers. Tâches planifiées du worker (chaque minute) : fin du blocage des commandes sans paiement, signalement à l'équipe des invitations expirées sans avoir servi. Aucune relance automatique (9 décembre 2026). Mode d'exécution en production à fixer avec l'hébergement (BD-12). | 9 décembre 2026 |
| CT-07 | Paramètres de sécurité de l'invitation et de l'OTP | Durée du lien, durée du code, nombre de tentatives, délai entre renvois. Le cahier les veut configurables et n'en fixe aucune valeur. | 07, 08, 23 | Confirmée : lien valable 72 heures ; code valable 10 minutes ; 5 essais par code ; 60 secondes entre deux codes. Valeurs stockées dans `platform_settings` (aucune dans le code), enregistrées par `pnpm settings:onboarding 72 10 5 60` ; à refaire sur chaque base (test, préproduction, production) | 2 décembre 2026 |
| CT-08 | Image de référence des couleurs | Non transmise. La palette utilisée est celle écrite dans le cahier et dans le guide. | 05 | Sans objet tant que la palette écrite suffit | |

## Journal des réponses

| Date | ID | Réponse | Auteur |
|------|----|---------|--------|
| 17 novembre 2026 | CT-01 | La marketplace vit dans son propre dépôt Git, en dehors du projet `gestion_colis`. | Porteur du projet |
| 18 novembre 2026 | BD-09 | Une commande porte sur une seule unité physique. Le panier multivéhicule reste une évolution ultérieure. | Porteur du projet |
| 18 novembre 2026 | CT-02, CT-06 | Architecture du prompt 02 validée : pile, structure en modules, file d'événements en base avec worker. | Porteur du projet |
| 18 novembre 2026 | CT-04 | Stockage local accepté pour le développement. Le service de production reste à choisir. | Porteur du projet |
| 22 novembre 2026 | CT-05 | Connexion par e-mail et mot de passe, sessions en base. | Porteur du projet |
| 22 novembre 2026 | PR-09 | Double authentification obligatoire pour les administrateurs, par application d'authentification. | Porteur du projet |
| 22 novembre 2026 | PR-11 | Un compte a un seul rôle. | Porteur du projet |
| 22 novembre 2026 | BD-07 | Accès après suspension ou refus : lecture seule. Le reste de BD-07 reste ouvert. | Porteur du projet |
| 22 novembre 2026 | BD-11, PR-08 | Le site est bilingue au lancement : français et anglais. La devise de règlement et la conversion restent ouvertes. | Porteur du projet |
| 2 décembre 2026 | PR-04 | Dossier vendeur : la liste du cahier, coordonnées de reversement comprises. | Porteur du projet |
| 2 décembre 2026 | BD-07 | Pièces obligatoires : registre du commerce (ou équivalent) et pièce d'identité du représentant ; les autres facultatives. | Porteur du projet |
| 2 décembre 2026 | PR-03 | Les six catégories du cahier ouvrent au lancement. | Porteur du projet |
| 2 décembre 2026 | BD-08 (partie) | Socle commun obligatoire ; champs propres à la catégorie facultatifs. La règle de modération reste ouverte. | Porteur du projet |
| 2 décembre 2026 | PR-02, PR-16 | Toute nouvelle annonce et toute modification d'une annonce publiée sont examinées avant publication ; la version approuvée reste visible pendant l'examen. | Porteur du projet |
| 2 décembre 2026 | PR-12 | Un VIN n'est soumis ou publié qu'une fois ; un numéro de série partagé est seulement signalé au modérateur. | Porteur du projet |
| 2 décembre 2026 | CT-07 | Valeurs « standard » choisies parmi deux propositions : lien valable 72 heures, code valable 10 minutes, 5 essais par code, 60 secondes entre deux codes. Enregistrées dans `marketplace_dev` le jour même. | Porteur du projet |
| 2 décembre 2026 | BD-05 | Choisie parmi trois propositions : l’acceptation d’un devis crée la commande et bloque le véhicule 72 heures, sans acompte ; à l’échéance sans paiement déclaré, annulation et libération ; paiement tardif traité à part (remboursement), sans vente concurrente. | Porteur du projet |
| 2 décembre 2026 | CLI-06 | La demande de visite ou d’essai est proposée au lancement, sur demande : le client propose ses disponibilités, l’équipe organise et répond ; rien n’est réservé et le véhicule reste disponible. | Porteur du projet |
| 2 décembre 2026 | CT-07 (client) | Le code de vérification de l’adresse d’un nouveau client suit les valeurs de CT-07 : 10 minutes, 5 essais, 60 secondes entre deux codes (mêmes paramètres enregistrés). | Porteur du projet |
| 3 décembre 2026 | BD-03, PR-05, PR-13 | Paiements manuels au lancement : le client déclare son paiement, l’équipe confirme après rapprochement avec la référence de l’opérateur ; un paiement confirmé ne se modifie plus. Moyen unique : mobile money. Un seul paiement par commande, égal au total. | Porteur du projet |
| 3 décembre 2026 | BD-01 (partie) | Choisie parmi des propositions : base après remise, frais exclus ; frais du devis à la plateforme ; commission figée à la confirmation du paiement ; arrondi au plus proche. Le taux reste à saisir par l’équipe ; les exceptions par vendeur restent ouvertes. | Porteur du projet |
| 5 décembre 2026 | BD-02 (partie), PR-06, PR-15 | Choisie parmi des propositions : reversement déclenché par la livraison acceptée sans réclamation ouverte ; approbation par un administrateur ; une somme due par le vendeur après un versement est déduite des suivants. Délai et retenue restent ouverts. | Porteur du projet |
| 5 décembre 2026 | BD-04 (partie) | Choisie parmi des propositions : pas d’importation ; preuve de remise par fichier ou, à défaut, justification écrite ; jamais de remise sans paiement complet confirmé ; zones et frais inchangés (frais saisis dans le devis). Assurance et responsabilités restent ouvertes. | Porteur du projet |
| 6 décembre 2026 | BD-06, PR-14 | Choisie parmi des propositions : annulation d’une commande payée par l’équipe seulement, jusqu’à la remise ; commission rendue au prorata ; somme déjà reversée déduite des reversements suivants, avec alerte, sans prélèvement ; aucun frais retenu sur un remboursement. | Porteur du projet |
| 7 décembre 2026 | BD-10 (partie) | Choisie parmi des propositions : pas de facture pour l’instant ; documents émis à chaque événement et réimprimés à l’identique ; un relevé par reversement exécuté ; langue du destinataire, figée à l’émission. Émetteur, mentions légales, conservation et conditions contractuelles restent ouverts. | Porteur du projet |
| 9 décembre 2026 | CT-03 (partie), CT-06 | Choisie parmi des propositions : e-mails par SMTP générique, réglé dans l'environnement (le fournisseur reste à choisir) ; aucune relance automatique pour l'instant, seules les échéances déjà réglées sont traitées (fin du blocage des commandes, invitation expirée signalée à l'équipe). | Porteur du projet |
| 22 décembre 2026 | BD-11 (langues), PR-08 | Ajout du chinois simplifié partout : site, messages d'erreur, e-mails, exports et documents PDF. | Porteur du projet |
| 22 décembre 2026 | Numéro de commande | Chaque commande porte un numéro : pays du véhicule, compteur commun sur cinq chiffres, deux premières lettres de la marque (exemple : `DJ00001TO`). Les commandes déjà passées gardent leur référence. | Porteur du projet |

Chaque nouvelle réponse est ajoutée ici avec sa date et son auteur, puis reportée dans le tableau
correspondant.
