# Avancement — Marketplace automobile Djibouti

Dernière mise à jour : 22 décembre 2026 (numéros de commande et chinois ; auparavant, lot 25, préparation : contrôle avant ouverture, déploiement et retour arrière documentés, bilan à examiner ; aucun serveur, les décisions bloquantes restent ouvertes).

## État au 22 décembre 2026 — numéros de commande et chinois

- **Numéro de commande.** Une nouvelle commande porte un numéro comme `DJ00001TO` : pays du
  véhicule, compteur commun, deux premières lettres de la marque. Il apparaît partout où la référence
  apparaissait (espaces, e-mails, documents, exports). Les commandes existantes gardent `CMD-…`.
- **Chinois simplifié.** Troisième langue du site : interface, messages d'erreur, e-mails, exports
  et documents PDF. Les libellés du catalogue sont ajoutés aux lignes existantes par une migration.
  Les PDF qui contiennent du chinois utilisent la police libre Noto Sans SC ; les autres ne changent
  pas.
- **Trois migrations** : `20261222090000_order_numbers`, `20261222093000_chinese_locale`,
  `20261222094000_chinese_labels`. Elles s'appliquent **avant** de mettre le nouveau code en ligne :
  sans elles, aucune commande ne peut être créée.
- **Limites.** Les traductions n'ont pas été relues par une personne de langue chinoise. Ce que les
  personnes saisissent (descriptions, messages, frais, conditions) n'est pas traduit. Les
  instructions de paiement en chinois se saisissent dans « Paramètres » ; sans elles, l'anglais
  s'affiche. Le détail d'un export d'audit reste technique.

## État au 13 décembre 2026 — lot 25 (préparation)

Le lot 25 suppose les décisions bloquantes résolues : elles ne le sont pas (hébergement, domaine et
marque BD-12, e-mail CT-03, stockage CT-04, devise BD-11, mentions BD-10, responsables, autorisations
sur les fonds des vendeurs). La partie qui n'en dépend pas est faite. Une commande contrôle un
serveur avant ouverture (`pnpm launch:check`). Une autre remet à zéro la double authentification d'un
administrateur (`pnpm admin:reset-2fa`). Le déploiement, la mise à jour, le retour arrière et la
reprise sont décrits dans `docs/deployment.md`. Le bilan à examiner est `docs/launch-readiness.md`.
Aucune préproduction n'existe. Détail dans le journal (« Prompt 25 »).

## État au 13 décembre 2026 — lot 24

La recette REC01 à REC12 est conforme (rapport : `docs/acceptance-report.md`). Un parcours complet,
de la demande vendeur au reversement, passe par les vraies fonctions ; les doubles actions
(confirmation de paiement, reversement, remboursement, même VIN) sont lancées réellement en même
temps et n'aboutissent qu'une fois. L'application construite a été contrôlée par HTTP sur une base
de recette de 2 000 annonces : 30 contrôles d'accès conformes, temps mesurés. Une anomalie a été
trouvée et corrigée : les espaces privés répondaient 200 avant de refuser ; ils répondent maintenant
par une vraie redirection ou un 404. Ni e-mail, ni stockage objet, ni paiement réels n'ont été
testés : aucun n'est choisi. Détail dans le journal (« Prompt 24 »).

## État au 9 décembre 2026 — lot 23

L’équipe règle la plateforme depuis une page « Paramètres » : marque et coordonnées (vides tant que
BD-12 n’est pas tranchée), invitation et code des vendeurs, blocage d’une commande, moyens de
paiement ; chaque changement demande un motif et reste dans le journal d’audit, que l’équipe filtre
et exporte. Une page « Exploitation » dit ce qui est configuré, ce qui manque et ce qui a échoué.
L’équipe suspend et réactive un vendeur, et vérifie les changements de coordonnées de reversement
demandés par un vendeur actif. La base et les fichiers privés se sauvegardent et se restaurent par
deux commandes ; la restauration est exercée par les tests. Détail dans le journal (« Prompt 23 »).

## État au 9 décembre 2026 — lot 22

L’équipe et chaque vendeur ont un tableau de bord par période (jour, intervalle, mois, année), avec
des filtres (vendeur pour l’équipe, catégorie, moyen de paiement, état de la commande). Ventes,
encaissements, commissions et versements y sont distincts, chacun avec sa définition et sa date de
référence, et séparés par devise. Chaque total s’accompagne des lignes qui le composent, d’un
graphique doublé d’un tableau, et d’exports Excel et PDF faits du même calcul. Un vendeur ne voit que
sa société, quelle que soit l’adresse. Le client voit en plus ce qui lui reste à payer et ses
réclamations ouvertes. Détail dans le journal (« Prompt 22 »).

## État au 9 décembre 2026 — lot 21

Chaque événement métier passe par un seul chemin : notifications internes d’abord, puis e-mails,
chacun inscrit dans un journal des envois. Un événement rejoué, repris après l’arrêt d’un worker
ou relancé par l’équipe n’envoie rien deux fois. Une panne du service d’e-mails ne touche jamais
l’opération : l’événement est retenté avec ses limites, puis signalé dans Administration > Envois,
d’où l’équipe le relance. Les codes, invitations et liens ne passent jamais par le centre de
notifications et n’apparaissent dans aucun journal. Une cloche avec le compteur de non-lues figure
dans les trois espaces ; ouvrir la liste ne marque rien. Les e-mails partent par SMTP dès que
l’environnement le règle (CT-03). Détail dans le journal (« Prompt 21 »).

## État au 7 décembre 2026 — lot 20

Chaque opération produit son document, une seule fois, au moment où elle a lieu : le devis envoyé,
la confirmation de commande, le reçu d’encaissement, le reçu de remboursement (partiel compris),
le bon de livraison pour le client ; le relevé de chaque reversement exécuté pour le vendeur. Le
document est rédigé dans la langue du destinataire, à partir des instantanés de l’opération, et ce
contenu est gardé : une réimpression donne le même fichier, une réémission par l’équipe reprend
le même texte sous une nouvelle version. Les fichiers PDF sont privés et se téléchargent depuis
« Documents » ; aucun n’est une facture (BD-10). Détail dans le journal (« Prompt 20 »).

## État au 6 décembre 2026 — lot 19

Seule l’équipe annule une commande payée, jusqu’à la remise ; le véhicule reste vendu jusqu’à sa
remise en vente après contrôle. Le client ouvre une réclamation sur une commande payée et échange
avec l’équipe ; le vendeur aussi, sur son propre canal ; l’équipe laisse des notes internes, pose
des questions, propose une résolution et clôt. Un remboursement est demandé, vérifié, approuvé,
puis enregistré avec la référence et la preuve du transfert ; le client ne lit « Remboursé »
qu’après. La part du vendeur est retirée au prorata, commission rendue comprise ; déjà reversée,
elle se déduit des reversements suivants avec une alerte à l’équipe (BD-06). Détail dans le
journal (« Prompt 19 »).

## État au 5 décembre 2026 — lot 18

L’équipe de la plateforme organise la livraison d’une commande payée en totalité : elle l’ouvre,
complète l’enlèvement et la destination, saisit les étapes (prise en charge avec l’état au départ,
transit, arrivée, rendez-vous), les incidents et la remise avec un bon signé ou, à défaut, une
justification. Le vendeur confirme seulement que le véhicule est disponible et où l’enlever. Le
client suit les étapes, l’estimation (présentée comme une estimation), le rendez-vous et la
preuve ; chacun est prévenu par e-mail. Une livraison « Livrée » rend la vente reversable (lot 17).
Pas d’importation ; assurance et responsabilités restent ouvertes (BD-04). Détail dans le journal
(« Prompt 18 »).

## État au 5 décembre 2026 — lot 17

Les ventes deviennent reversables quand leur livraison est « Livrée » et qu’aucune réclamation
n’est ouverte sur la commande ; ce que le vendeur doit est déduit des reversements suivants.
L’équipe voit les sommes de chaque vendeur par devise (en attente, reversable, en cours, versé),
prépare un reversement, le suspend, le retire, l’approuve sur des coordonnées validées, puis
enregistre le virement avec sa référence, son montant et sa preuve, ou son échec. Le vendeur voit
ses sommes, les écritures pas encore reversées et pourquoi, et ses reversements ; il est prévenu
par e-mail d’un versement ou d’un échec. Délai et retenue restent ouverts (BD-02). Détail dans le
journal (« Prompt 17 »).

## État au 3 décembre 2026 — lot 16

Quand l'équipe confirme un paiement, la commission de la vente est figée avec le taux en vigueur :
base = prix du véhicule après remise, frais du devis exclus (ils restent à la plateforme), arrondi
au plus proche. Le compte du vendeur reçoit deux lignes, la vente et la commission retenue. Le
vendeur voit, par vente, le taux, la base, la commission et son net ; l'équipe voit les totaux par
vendeur et par devise, la répartition des encaissements et corrige un compte par une ligne
d'ajustement motivée. Aucun taux n'est livré : tant que l'équipe n'en a pas enregistré, aucun
paiement ne peut être confirmé. Les reversements sont le lot 17 (BD-02). Détail dans le journal
(« Prompt 16 »).

## État au 3 décembre 2026 — lot 15

Le client paie sa commande par mobile money hors du site, puis la déclare dans son espace avec la
référence de la transaction et, s'il le souhaite, un justificatif. L'équipe retrouve la
transaction sur le relevé de l'opérateur et confirme : la commande est alors confirmée et le
véhicule vendu. Une déclaration n'est jamais comptée comme argent reçu. Le vendeur voit l'état de
ses ventes, sans rien à confirmer. Reste à enregistrer le numéro marchand réel. Détail dans le
journal (« Prompt 15 »).

## État au 3 décembre 2026 — lots 13 et 14

Un client crée son compte, confirme son adresse par un code, pose une question ou demande un devis
ou une visite depuis la fiche d'un véhicule. L'équipe répond et envoie des versions de devis ; le
client accepte une version ou demande une modification. Accepter crée la commande « en attente de
paiement » et réserve le véhicule 72 heures (BD-05) ; sans paiement déclaré à temps, la commande est
annulée et le véhicule libéré par la tâche du worker. L'équipe peut annuler une commande en
attente. Le paiement lui-même est le lot 15 (BD-03). Détail dans le journal (« Prompts 13 et 14 »).

## État au 2 décembre 2026 — lots 11 et 12

Les annonces ont maintenant leur cycle complet : photos et rapport d'inspection, soumission,
examen par l'administration (approuver, demander des corrections, refuser), retrait du catalogue
par le vendeur et modification d'une annonce publiée, examinée elle aussi pendant que la version
approuvée reste en ligne. Le catalogue public montre les photos, filtre par année, prix (dans une
devise), ville, disponibilité et champs de la catégorie, avec un compteur par choix. L'indexation
par les moteurs de recherche existe mais reste fermée tant que l'exploitant ne l'ouvre pas.
Détail dans le journal (« Prompts 11 et 12 »).

## État au 2 décembre 2026 — lots 07 et 08

Acceptation, invitation par lien, code de vérification et session restreinte d'inscription sont
écrits et couverts par les tests. CT-07 a été fixée par le porteur le 2 décembre 2026 (lien 72 h,
code 10 min, 5 essais, 60 s entre deux codes) et enregistrée dans `marketplace_dev` par
`pnpm settings:onboarding 72 10 5 60` : les fonctions sont actives sur cette base. Chaque autre base
(préproduction, production) devra recevoir la même commande. Restent : la vérification au
navigateur, et l'envoi réel des e-mails (CT-03). Détail dans le journal (« Prompts 07 et 08 »).

## État au 2 décembre 2026 — lot 06

Le lot 06, candidature publique des vendeurs, est fait : accusé de réception et notification des
administrateurs placés en file avec la demande, écran d'administration des candidatures (recherche,
filtres, fiche, notes internes, historique, état des e-mails), passage en vérification, demande de
compléments et refus avec motif. Détail dans le journal (« 2 décembre 2026 — Prompt 06 »).
L'acceptation et l'invitation sont le lot 07. Aucun e-mail ne part tant que CT-03 est ouvert.

## État au 2 décembre 2026 — suite du lot 05

Le travail a repris là où s'arrêtait l'état du 26 novembre, sur les points restants du lot 05.
Détail dans le journal ci-dessous (« 2 décembre 2026 »).

| Point restant au 26 novembre | Fait le 2 décembre 2026 |
|------------------------------|-------------------------|
| Messages d'erreur du serveur en français seulement | Traduits à l'affichage : les modules écrivent en français, `src/app/_i18n/server-messages.ts` donne l'anglais. Un test lit les sources et échoue si une phrase française n'a pas d'anglais |
| E-mail de réinitialisation en français | En anglais pour un compte qui a choisi l'anglais, en français sinon |
| `users.locale` jamais renseignée | Renseignée à la connexion (langue choisie sur le navigateur) et par le sélecteur de langue ; règle `users_locale_check` (`fr` ou `en`) |
| Formulaires à étapes et brouillons (UI-06) | Composant `StepForm` : étapes, erreurs près des champs, brouillon sur l'appareil (jamais les champs sensibles), confirmation avant l'envoi ; `ConfirmDialog` réutilisable |
| Durcissement de la politique de contenu | Jeton par requête (nonce) ; plus aucun script ni style en ligne en production |
| Page de démonstration des composants (prompt 05) | `/composants`, absente en production |

**Restent ouverts pour clore le lot 05** : les choix techniques ci-dessous à confirmer par le porteur ;
un parcours complet au clavier de toutes les pages (seuls le formulaire à étapes, la boîte de
confirmation et la connexion ont été faits au clavier) ; un navigateur autre que Chromium.

## État au 26 novembre 2026

Le porteur a demandé, pour une présentation le jour même, tous les écrans du site. Le travail a
repris au lot 05 et a pris de l'avance sur deux lots pour que les écrans montrent de vraies données.
**Aucun lot n'est déclaré terminé par ce travail.**

| Lot | Ce qui est fait | Ce qui reste |
|-----|-----------------|--------------|
| 05, système visuel et navigation | Jetons de couleur dérivés et mesurés ; composants (boutons, champs, cartes, étiquettes, icônes, cadres public, connexion et espaces) ; en-tête, pied de page, menu de chaque espace ; français et anglais par un cookie ; pages d'attente, d'erreur et 404 ; textes de tous les écrans dans deux dictionnaires | Messages d'erreur du serveur encore en français seulement (`src/core/errors/`, `src/modules/identity/`, `src/app/_auth/actions.ts`) ; e-mail de réinitialisation en français ; `users.locale` toujours non renseignée ; formulaires à étapes et brouillons (UI-06) ; durcissement de la politique de contenu ; parcours au clavier non refait ; choix à faire confirmer par le porteur (voir plus bas) |
| 06, candidature publique des vendeurs | Page « Devenir vendeur », trois champs, validation, limite de demandes répétées, pas de doublon actif, message exact du cahier, 10 tests | Accusé de réception par e-mail, notification des administrateurs, écran d'administration des candidatures, notes internes, décision (VEN-04 en partie, VEN-05) |
| 12, catalogue public et fiches | Lecture des annonces approuvées de vendeurs actifs ; filtres catégorie, texte, état ; tris ; pagination ; fiche détaillée ; 8 tests | Photos (lot 11), filtres restants de CLI-02 (année, prix, devise, énergie, transmission, localisation, disponibilité, attributs), inspection (CLI-04), délai estimatif, ouverture à l'indexation |
| 13, compte client | Tableau de bord vide : aucun chiffre affiché | Tout le lot |
| Espace vendeur | Tableau de bord et liste « Mes annonces » en lecture seule | Création et modification d'annonces (lots 10 et 11), dossier (lot 09) |
| Administration | Vue d'ensemble : cinq compteurs lus en base et dernières candidatures | Chaque file de travail, avec son lot |

Choix techniques pris pour avancer, **à confirmer par le porteur** (le point d'arrêt du 24 novembre
les laissait ouverts) :

- **Langue** : portée par un cookie (`locale`), pas par l'adresse. Les adresses existantes ne
  changent pas. Conséquence : une page n'a qu'une adresse pour les deux langues.
- **Bibliothèque de composants** : aucune. Composants écrits pour le projet avec Tailwind ; aucune
  dépendance ajoutée.
- **Police** : celle du système (Segoe UI sous Windows). Aucune police téléchargée.
- **Marque** : un signe dessiné pour le projet (deux bandes inclinées, bleu et orange, sur fond bleu
  marine), sans rapport avec l'image de référence (UI-02). Le nom reste `APP_NAME`.
- **Photos** : aucune n'existe. Chaque annonce montre un dessin de sa catégorie, et la fiche le dit.

Les rubriques qui n'existent pas encore apparaissent dans les menus avec la mention « À venir » et
ne mènent nulle part. Aucun écran n'affiche de donnée inventée : les six véhicules sont ceux de
`pnpm db:seed`, marqués « Démo ».

Fichiers : `src/app/globals.css`, `src/app/_i18n/`, `src/app/_ui/`, `src/app/(public)/`,
`src/app/vendeur/annonces/`, les pages existantes de `src/app/`, `src/modules/catalog/`,
`src/modules/admissions/`, `tests/integration/catalog/`, `tests/integration/admissions/`. Aucune
migration, aucune dépendance ajoutée.

Vérifications du 26 novembre 2026 : `pnpm check` (typecheck, lint, tests, build) se termine avec le
code de sortie 0 ; 698 tests réussis dans 41 fichiers, soit les 680 du lot 04 et 18 nouveaux
(catalogue public et candidature vendeur) ; le build liste les 16 routes. Une retouche de mise en
forme de la fiche véhicule a suivi, vérifiée par typecheck et lint seulement.

Vu dans le navigateur de l'application (Chromium), en développement (`next dev`) : accueil,
catalogue filtré par catégorie et trié, fiche d'un véhicule, référence inconnue (404), « Devenir
vendeur » (deux refus avec message près du champ et saisie conservée, puis une demande acceptée),
connexion du vendeur fictif, tableau de bord et annonces du vendeur, `/admin` refusé au vendeur
(404), sécurité du compte, connexion du client fictif et son tableau de bord, bascule en anglais,
largeur de téléphone (375 px) sans défilement horizontal sur l'accueil, l'espace vendeur et une
fiche. **Non vu** : le tableau de bord de l'administration (il faut un administrateur avec son
application d'authentification ; ses trois lectures en base ont été exécutées à part), les pages
de récupération d'accès et de double authentification dans leur nouvelle mise en forme, la largeur
tablette, le build de production dans le navigateur, un autre navigateur.

Poste de travail : sur ce poste, les dépendances étaient incomplètes (serveur PostgreSQL local
absent) ; `pnpm install --frozen-lockfile` les a rétablies, puis `pnpm db:start`, `pnpm db:deploy`
et `pnpm db:seed` ont préparé une base neuve. `SEED_DEMO_PASSWORD` a été ajouté au fichier `.env`
local pour pouvoir se connecter avec les comptes fictifs. Node est en 22.17.1, sous la version
demandée (22.18.0) : avertissement seulement. Un fichier `package-lock.json` non suivi traîne à la
racine ; le projet utilise pnpm. La base de développement contient une candidature d'essai,
« Auto Test SARL ».


## Point d'arrêt — 24 novembre 2026 (historique)

Le travail s'arrête ici après le lot 04. La suite est reprise par la collaboratrice du porteur.

- **Dernier lot terminé** : lot 04, authentification et contrôle des accès, vérifié le
  22 novembre 2026 (commit `bc3df86`). Son compte rendu est plus bas dans ce fichier.
- **Lot 05, système visuel et navigation** : non commencé. Aucun code de ce lot n'est écrit. Le
  dépôt contient exactement l'état de fin du lot 04.
- **Reprise** : prompt 05 du Guide de réalisation v2.0, après les étapes « Pour reprendre le
  projet sur un nouveau poste » du `README.md`.
- **Décisions déjà prises pour le lot 05** : le site est en français et en anglais (BD-11,
  22 novembre 2026). Le nom de marque reste un paramètre, `APP_NAME` ; BD-12 reste ouverte.
- **Aucun choix technique n'est arrêté pour le lot 05** : la bibliothèque de composants, la police
  et la façon de porter la langue dans l'adresse restent à proposer au porteur.

Ce que le lot 05 trouvera en place :

- Les textes des écrans, les messages d'erreur et l'e-mail de réinitialisation sont écrits en
  français dans le code : pages sous `src/app/`, erreurs dans `src/core/errors/` et
  `src/modules/identity/`, e-mail dans `src/modules/identity/passwords.ts`. Les rendre
  traduisibles fait partie du lot 05 (exigence UI-08).
- Les cinq couleurs de référence sont déjà des jetons dans `src/app/globals.css`. Les contrastes
  mesurés sont dans `docs/requirements.md`, section 2.
- `src/app/_ui/` contient trois composants provisoires du lot 04 (deux cadres de page et un
  formulaire), à remplacer par le système visuel.
- La colonne `users.locale` existe, mais rien ne la renseigne encore.
- Next.js 16 diffère des versions précédentes (voir `AGENTS.md`). Son guide sur les langues est
  dans `node_modules/next/dist/docs/01-app/02-guides/internationalization.md`.

## État des lots

Les numéros sont ceux des prompts du Guide de réalisation v2.0. Un lot ne démarre que lorsque ses
prérequis sont réellement livrés. Les décisions listées sont celles de `business-decisions.md`.

| Lot | Contenu | Prérequis | Décisions nécessaires | État |
|-----|---------|-----------|-----------------------|------|
| 01 | Cadrage et décisions métier | Cahier v2.0 | Aucune | Fait le 17 novembre 2026, accepté par le porteur le 18 |
| 02 | Architecture et environnement | 01 | CT-02, CT-06 tranchés ; CT-03 et CT-04 restent ouverts sans bloquer | Fait le 18 novembre 2026, à vérifier par le porteur |
| 03 | Schéma de données et contraintes | 01, 02 | Aucune pour modéliser ; PR-07 et PR-11 à PR-16 à confirmer | Fait le 19 novembre 2026, à vérifier par le porteur |
| 04 | Authentification et contrôle des accès | 03 | CT-05, PR-09 et PR-11 tranchés le 22 novembre 2026 ; BD-07 tranchée pour les accès après suspension | Fait le 22 novembre 2026, à vérifier par le porteur |
| 05 | Système visuel et navigation | 02, 04 | BD-11 tranchée pour les langues le 22 novembre 2026 (français et anglais) ; BD-12 : le nom de marque reste un paramètre | En cours depuis le 26 novembre 2026 ; points restants faits le 2 décembre 2026, reste à faire valider (voir « État au 2 décembre 2026 ») |
| 06 | Candidature publique des vendeurs | 04, 05 | Aucune | Fait le 2 décembre 2026, à vérifier par le porteur ; les e-mails attendent CT-03 |
| 07 | Acceptation et invitation par e-mail | 06 | CT-03, CT-07 | Écrit et testé le 2 décembre 2026 ; CT-07 fixée le même jour ; non vu au navigateur ; envoi réel attend CT-03 |
| 08 | Vérification OTP et accès au formulaire | 07 | CT-07 | Écrit et testé le 2 décembre 2026 ; CT-07 fixée le même jour ; non vu au navigateur |
| 09 | Dossier vendeur et validation finale | 08 | BD-07 pour les pièces ; CT-04 | Écrit et testé le 2 décembre 2026 (BD-07 et PR-04 tranchées le même jour) ; stockage de production attend CT-04 |
| 10 | Référentiels et formulaires véhicules | 03, 05 | BD-08 pour figer les catégories | Écrit et testé le 2 décembre 2026 (PR-03 et BD-08 en partie tranchées le même jour) |
| 11 | Annonces vendeur, médias et modération | 09, 10 | BD-08 pour la règle de modération ; CT-04 | Écrit, testé et vu au navigateur le 2 décembre 2026 (PR-02, PR-12, PR-16 tranchées le même jour) ; stockage de production attend CT-04 ; e-mails attendent CT-03 |
| 12 | Catalogue public et fiches détaillées | 11 | Aucune | Écrit, testé et vu au navigateur le 2 décembre 2026 ; indexation fermée par défaut ; délai estimatif non fait (aucune donnée ne le fixe) |
| 13 | Compte client, demandes et devis | 04, 12 | BD-04 et BD-11 pour un total définitif | Écrit, testé et vu au navigateur le 3 décembre 2026 ; frais de livraison saisis à la main tant que BD-04 est ouverte ; e-mails attendent CT-03 |
| 14 | Réservations et commandes concurrentes | 13 | BD-05 | BD-05 tranchée le 2 décembre 2026 ; écrit, testé et vu au navigateur le 3 décembre 2026 ; confirmation de la commande attend le paiement (lot 15, BD-03) |
| 15 | Encaissements de la plateforme | 14 | BD-03 | BD-03 tranchée en partie le 3 décembre 2026 (voie manuelle, mobile money, un seul paiement) ; écrit, testé et vu au navigateur le même jour ; numéro marchand à enregistrer ; prestataire en ligne non retenu |
| 16 | Commissions et écritures vendeurs | 15 | BD-01 | BD-01 tranchée en partie le 3 décembre 2026 (base, frais, moment, arrondi) ; écrit, testé et vu au navigateur le même jour ; taux à saisir par l'équipe sur chaque base ; exceptions par vendeur ouvertes |
| 17 | Reversements aux vendeurs | 16 | BD-02 | BD-02 tranchée en partie le 5 décembre 2026 (déclencheur, validation, sommes dues) ; écrit, testé et vu au navigateur le même jour ; délai et retenue ouverts ; livraison saisie à la main en attendant le lot 18 |
| 18 | Enlèvement, transport et livraison | 14, 15 | BD-04 | BD-04 tranchée en partie le 5 décembre 2026 (pas d’importation, preuve, paiement complet, frais inchangés) ; écrit et testé le même jour ; écrans pas encore vus au navigateur ; assurance et responsabilités ouvertes |
| 19 | Annulations, litiges et remboursements | 15 à 18 | BD-06 | BD-06 tranchée le 6 décembre 2026 (annulation par l’équipe avant remise, commission au prorata, somme déjà reversée déduite des suivants, montant rendu net) ; écrit et testé le même jour ; écrans pas encore vus au navigateur |
| 20 | Documents et téléchargements | 13 à 19 | BD-10, BD-12 | BD-10 tranchée en partie le 7 décembre 2026 (pas de facture pour l’instant, document à chaque événement, un relevé par reversement, langue du destinataire) ; écrit et testé le même jour ; PDF contrôlés à l’œil ; écrans pas encore vus au navigateur ; factures, mentions légales et marque définitive (BD-12) ouvertes |
| 21 | Notifications fiables et tâches de fond | 06 à 20 | CT-03, CT-06 | CT-03 tranchée en partie et CT-06 complétée le 9 décembre 2026 (SMTP générique, aucune relance) ; écrit et testé le même jour ; envoi SMTP vérifié contre un serveur local ; écrans pas encore vus au navigateur ; fournisseur d’e-mails à choisir |
| 22 | Tableaux de bord et exports | 16 à 21 | BD-11 pour toute conversion | Écrit et testé le 9 décembre 2026 ; totaux, listes et exports rapprochés par les tests ; écrans pas encore vus au navigateur ; devises jamais additionnées (BD-11 ouverte) |
| 23 | Paramètres, audit et exploitation | 04 et modules métier | Aucune | Écrit et testé le 9 décembre 2026 ; restauration exercée hors production ; écrans pas encore vus au navigateur ; marque, coordonnées et conservation en attente (BD-12, BD-10) |
| 24 | Recette fonctionnelle et sécurité | 01 à 23 | Aucune | Passé le 13 décembre 2026 : REC01 à REC12 conformes, 30 contrôles HTTP conformes, une anomalie de statut corrigée et rejouée ; services réels non testés (absents) ; rapport `docs/acceptance-report.md` |
| 25 | Préproduction et préparation du lancement | 24 | Toutes les décisions bloquantes | Préparé le 13 décembre 2026 : `pnpm launch:check`, `pnpm admin:reset-2fa`, `docs/deployment.md`, `docs/launch-readiness.md` ; préproduction non installée, en attente de BD-12, CT-03, CT-04, BD-11, BD-10 et des responsables |
| 26 | Extensions et intégrations optionnelles | Version initiale validée | Extension choisie | Hors première version |
| 27 | Reprise du projet et correction ciblée | À toute reprise | Aucune | Utilisable à tout moment |

Les lots 02 à 13 peuvent avancer sans réponse aux décisions financières. Le lot 14 est le premier
à exiger une décision commerciale (BD-05).

Code livré à ce jour : le socle technique du lot 02 ; le modèle de données du lot 03 (41 tables,
les règles que la base applique elle-même, des données fictives) ; l'authentification et le
contrôle des accès du lot 04 (6 tables de plus, connexion, sessions, récupération d'accès, double
authentification des administrateurs, matrice des droits). Les seuls écrans sont ceux de la
connexion et trois pages d'accueil vides, une par rôle. Aucune fonction de vente n'existe encore.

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

### 13 décembre 2026 — Prompt 25, préproduction et préparation du lancement (partie préparatoire)

**Prérequis** : lot 24 passé. Les décisions bloquantes ne sont pas résolues ; seule la partie qui
n'en dépend pas est faite. Aucun hébergement, aucun service réel, aucune mise en production.

**Décisions** : aucune nouvelle. Le 13 décembre 2026, le porteur du projet a fait remettre à zéro
la double authentification de son compte administrateur dans la base locale, après un changement
d'adresse e-mail. Cela a montré qu'il manquait une commande pour cette remise à zéro.

**Changements**

- Aucune migration.
- `src/modules/operations/launch-readiness.ts` et `pnpm launch:check preproduction|production` :
  - environnement lu avec les règles de production, `NODE_ENV`, base qui n'est ni de test ni de
    recette, `APP_URL` en https et publique, e-mail, stockage, clé de chiffrement, indexation ;
  - variables de test (`LOCAL_TEST_*`, `ACCEPTANCE_*`, `SEED_DEMO_PASSWORD`) : bloquant en
    production, avertissement en préproduction ;
  - migrations comparées au code (en attente, interrompues, inconnues du code) ;
  - réglages : nom de marque et coordonnées bloquants seulement en production ;
  - comptes à adresse fictive : bloquants en production ;
  - événements en attente depuis plus de 15 minutes, signe d'un worker arrêté ;
  - à la fin, la liste des confirmations humaines exigées par le cahier.
  - Aucune valeur n'est affichée. Code de sortie 1 s'il reste un point bloquant.
- `readConfigurationStatus` : les états de la page Exploitation, lisibles sans session
  administrateur, pour les commandes du serveur.
- `resetAdministratorSecondFactor` et `pnpm admin:reset-2fa <adresse> "<motif>"` : supprime le second
  facteur et les codes de secours, ferme les sessions, vide le compteur d'essais et garde le mot de
  passe. Le motif est obligatoire. La trace `identity.second_factor.reset` ne porte aucun secret.
- `docs/deployment.md` : environnements séparés, exigences du serveur, variables, première
  installation, mise à jour, retour arrière (avec ou sans migration), reprise après incident, et
  ce qui reste à compléter avec l'hébergement.
- `docs/launch-readiness.md` : verdict, confirmations à obtenir avant activation, avec qui tranche ;
  choix techniques attendus ; déroulé de la préproduction avec parcours de recette fictif ;
  conditions d'ouverture de la production.
- `docs/operations.md`, `docs/guide-utilisation.md`, `README.md` : remise à zéro de la double
  authentification, nouvelles commandes, état de la recette et du lancement.

**Vérifications exécutées et résultats réels**

- `pnpm launch:check preproduction` puis `production` sur la base de développement, exit 1 dans les
  deux cas, comme attendu.
  - En préproduction : un point bloquant, `TRUSTED_PROXY_HOPS` absent ; avertissements pour les
    variables de test, la marque, les coordonnées et le worker arrêté.
  - En production : variables de test, `NODE_ENV`, `APP_URL` en http, e-mail désactivé, marque,
    coordonnées et 5 comptes fictifs, tous bloquants.
  - Aucune valeur affichée.
- Nouveaux tests : `tests/unit/launch-readiness.test.ts` (14), `tests/integration/operations/launch-readiness.test.ts` (5), `tests/integration/operations/admin-second-factor-reset.test.ts` (2), tous passés.
- `pnpm check` : exit 0, en trois passages.
  - Typecheck et lint sans erreur. Le premier passage a buté sur un fichier de script sans
    `export {}`, corrigé ; une erreur restante venait du cache incrémental de TypeScript, périmé,
    effacé puis reconstruit.
  - **1122 tests sur 80 fichiers, tous passés.** Au deuxième passage, le test des messages en
    anglais a relevé les phrases des deux nouvelles commandes. Elles ne s'affichent sur aucune
    page : elles sont déclarées comme réservées à l'exploitant.
  - Build réussi (58 pages).
  - L'avertissement de dépréciation de `pg` déjà noté au lot 24 apparaît 13 fois ; son origine
    n'est toujours pas identifiée.
- `pnpm admin:reset-2fa` sans argument : usage, exit 2. Avec une adresse inconnue : refus, exit 1,
  rien de modifié.

**Incident pendant le lot** : vers 11 h 05, Windows a refusé de lancer de nouveaux processus.
PostgreSQL local s'est arrêté (erreur 0xC000026B) et les commandes ont échoué (code 107). Tout est
reparti sans intervention. La base a été relancée, aucune donnée n'a été touchée.

**Limites**

- Aucune préproduction installée, aucun service réel testé : hébergement, e-mail, stockage non choisis.
- Aucune commande ni écran ne crée une devise (BD-11) ; aucun adaptateur de stockage objet (CT-04).
- Les points humains (décisions, responsables, autorisations sur les fonds) ne se vérifient pas par
  une commande : `launch:check` les rappelle sans jamais les déclarer acquis.

**Prochaine étape** : obtenir les réponses de `docs/launch-readiness.md`, sections 2 et 3. Ensuite,
installer la préproduction selon `docs/deployment.md` et y dérouler le parcours de recette fictif.

### 13 décembre 2026 — Prompt 24, recette fonctionnelle et sécurité

**Fait**
- `tests/integration/acceptance/journey.test.ts` : parcours complet par les vraies fonctions et de
  vraies connexions : demande vendeur, accord, lien et code (autre adresse refusée, code rejoué
  refusé), dossier, compte en attente (création d'annonce refusée), activation, annonce approuvée,
  inscription client avec code, devis, acceptation, preuve (commande toujours non payée),
  confirmation, commission (47 500 sur 950 000 à 5 % fictifs), livraison avec preuve, reversement
  exécuté vers les coordonnées validées, traces d'audit.
- `tests/integration/acceptance/concurrency.test.ts` (8 tests, 3 tours chacun) : deux confirmations
  simultanées d'un paiement, confirmation contre refus, approbation, lancement et exécution d'un
  reversement envoyés 4 fois à la fois, deux remboursements qui dépassent ensemble le payé,
  exécution d'un remboursement répétée, même VIN soumis par deux vendeurs, isolation entre clients,
  vendeur en attente, annonce masquée absente d'une recherche par mot.
- Base de recette séparée (`marketplace_acceptance`, refus de toute autre base) :
  `pnpm acceptance:prepare` (40 vendeurs, 2 000 annonces, 150 commandes en 69 s),
  `pnpm acceptance:serve` (build de production, port 3100), `pnpm acceptance:http` (30 contrôles
  d'accès avec de vrais comptes et un administrateur vérifié par un vrai code, en-têtes, temps et
  rafales).
- Navigateur, 375 px : pages publiques, espace client et espace vendeur sans débordement, champs
  étiquetés, images avec texte alternatif, lien d'évitement et focus visible au clavier, menu mobile
  au clavier, bascule FR/EN complète.

**Anomalie corrigée**
- Un écran de chargement unique à la racine faisait répondre 200 aux espaces privés avant le
  contrôle d'accès (redirection et 404 appliqués ensuite par le navigateur ; aucune donnée servie).
  Correction : un layout par espace (`compte`, `vendeur`, `admin`) fait le contrôle avant toute
  diffusion et l'écran de chargement est placé sous ces layouts. Rejoué : 307 ou 404 réels.

**Résultats**
- `pnpm check` : typecheck et lint sans erreur, 1 101 tests (77 fichiers) passés, build réussi (58 pages).
- `pnpm acceptance:http` : 30 contrôles conformes sur 30 ; pages entre 5 et 80 ms en médiane ;
  100 visites simultanées servies en 2,6 s sans erreur (un processus, poste de développement).

**Limites**
- Pages de détail d'un autre compte et annonce masquée : page introuvable servie en 200 (diffusion
  déjà commencée), vérifiée sans aucune donnée protégée.
- Non testé faute de service : e-mail réel, stockage objet, paiement, TLS et domaine, sauvegarde
  sur l'hébergement. Administration non parcourue au navigateur ; reconnexion réseau non testée.
- Volume de recette et performances sans valeur cible (BD-12).

**Prochaine étape** : lot 25, préproduction et préparation du lancement, qui attend les décisions bloquantes
(hébergement, e-mail, stockage, marque, BD-12).

### 9 décembre 2026 — Prompt 23, paramètres, audit et exploitation

**Décisions** : aucune nouvelle. Les valeurs restent celles des décisions déjà prises ; la marque,
les coordonnées (BD-12) et la durée de conservation (BD-10) restent ouvertes : rien n’est inventé,
les paramètres existent et sont vides.

**Changements**

- Aucune migration : les paramètres sont des lignes de `platform_settings`, les changements de
  coordonnées et les suspensions utilisent les tables et états existants.
- Nouveau module `src/modules/operations` : identité et coordonnées de la plateforme (motif
  obligatoire, valeurs avant et après dans l’audit), état de la configuration (treize éléments,
  états seulement, aucune valeur du serveur), journal d’audit filtré par période, action, objet,
  identifiant et auteur, export Excel avec période, filtres, date de génération et droits ; clés
  secrètes éventuelles masquées à la lecture.
- Motif obligatoire et auteur pour : durées d’invitation et de code, durée de blocage, moyens de
  paiement (désormais modifiables depuis l’administration, instructions dans les deux langues ou
  aucune), nouveau taux de commission. Un changement vaut pour les opérations suivantes.
- Admissions : suspension et réactivation d’un vendeur (historique, audit, e-mail et notification
  au vendeur avec le motif) ; demande de changement de coordonnées de reversement par un vendeur
  actif, notification à l’équipe, validation ou refus motivé, e-mail au vendeur. Les reversements
  utilisent la version validée jusqu’à la décision.
- Marque : le nom vient du paramètre (repli sur `APP_NAME`) dans les pages, les documents émis
  ensuite, les rapports et l’émetteur de la double authentification ; la page Contact affiche les
  coordonnées dès qu’elles sont saisies.
- Sauvegarde et restauration logiques (`src/core/backup`, `pnpm ops:backup`, `pnpm ops:restore`,
  `--verify`), sans pg_dump : instantané cohérent, empreintes par fichier et par table, base cible
  neuve et à la même version, vérification avant validation.
- Écrans : `/admin/parametres`, `/admin/journal` (et `/admin/journal/export`), `/admin/exploitation`,
  suspension et vérification des coordonnées sur la fiche vendeur, coordonnées de reversement sur
  `/vendeur/reversements`.
- `docs/operations.md` : actions possibles et interdites, surveillance, sauvegarde, restauration,
  retour arrière, conservation, incidents.

**Vérifications exécutées et résultats réels**

- `pnpm check` : typecheck et lint sans erreur ; tests 1080 sur 74 fichiers passés, mais la commande a échoué sur un délai de démarrage d’un processus de test (machine chargée, aucun test en échec).
- Relance `pnpm test && pnpm build` : **1092 tests sur 75 fichiers, tous passés** ; build Next réussi (58 pages).
- Nouveaux tests : `tests/integration/operations/settings.test.ts` (8), `sellers.test.ts` (5), `backup.test.ts` (2, restauration réelle dans une base neuve `marketplace_restore_test`).
- Guide d’utilisation et de démonstration : `docs/guide-utilisation.md`.

**Pas encore vu au navigateur** : même raison qu’aux lots 18 à 22 (identifiants de test non lus en
mode automatique).

**Limites**

- Marque, coordonnées et durée de conservation non décidées (BD-12, BD-10) : titre provisoire,
  page Contact « à venir », aucune purge.
- Les textes des e-mails sont écrits dans le code : la page des paramètres liste les modèles
  utilisés, sans les modifier.
- Aucun écran ni commande ne crée une devise : seules les données de démonstration en créent. La devise de règlement attend BD-11 ; il faudra une commande serveur ou un écran avant la mise en production.
- La sauvegarde garde chaque table en mémoire pendant l’écriture et la restauration demande un
  rôle superutilisateur (ou le droit de `session_replication_role`) : à revoir avec l’hébergement
  et la volumétrie (BD-12). Rien n’est planifié automatiquement ; les fichiers d’un stockage objet
  ne sont pas copiés.
- La comparaison des migrations à la restauration se fait sur les noms, pas sur les sommes de
  contrôle (une fin de ligne différente change la somme d’un même fichier).
- Aucun écran ne désactive un compte administrateur.
- Le changement de coordonnées n’est pas encore dans la vue de travail de l’accueil
  administrateur : l’équipe est prévenue par une notification.

**Prochaine étape** : lot 24, recette fonctionnelle et sécurité.

### 9 décembre 2026 — Prompt 22, tableaux de bord et exports

**Décisions** : aucune nouvelle. Les définitions suivent les décisions déjà prises : une vente et sa
commission comptent à la confirmation du paiement (BD-01), un paiement couvre la commande entière
(BD-03, donc ni acompte ni solde), la commission rendue suit le prorata de BD-06, les sommes payables
suivent BD-02. Aucune conversion de devise (BD-11 ouverte).

**Changements**

- Aucune migration : tout se calcule à partir des tables existantes.
- Nouveau module `src/modules/reports` :
  - périodes en jours calendaires de Djibouti, en intervalle semi-ouvert ; regroupement par jour
    jusqu’à 31 jours, par mois au-delà ;
  - un seul calcul (`getReport`) pour la page et les exports : ventes, frais, encaissements,
    remboursements, commissions retenues, rendues et nettes, remboursements imputés aux vendeurs,
    corrections, net acquis par les vendeurs, net versé ; situation à la date de génération (net
    éligible, dettes des vendeurs, en cours de versement, en attente) ; candidatures, annonces,
    unités, livraisons ; série par jour ou par mois ; lignes de chaque total ;
  - filtres vérifiés (un vendeur, une catégorie, un moyen ou un état inconnus sont refusés) ;
  - une définition et une date de référence par indicateur, en français et en anglais ;
  - rapport du vendeur : sa société seulement, quel que soit le paramètre `vendeur`, et sans
    encaissements, frais ni montants rendus au client (lot 15) ;
  - exports Excel (synthèse avec période, portée, filtres, date de génération, droits et
    définitions, puis une feuille par liste avec ses totaux par devise) et PDF (même contenu).
- `src/core/export/xlsx.ts` : écriture de fichiers .xlsx sans dépendance, octet pour octet
  identique pour un même contenu, sans formule.
- Finance : `getSellerStatements` donne les soldes de tous les vendeurs (ou d’un seul) avec la règle
  d’éligibilité du lot 17. Documents : le PDF accepte un document sans numéro de version.
- Écrans : `/admin/rapports` et `/vendeur/rapports` (entrées « Rapports » des menus), exports par
  `/admin/rapports/export` et `/vendeur/rapports/export` (`format=xlsx` ou `pdf`, mêmes paramètres
  que la page) ; graphique en barres dessiné sur le serveur, avec son tableau ; tableau de bord client
  complété (reste à payer par devise, réclamations ouvertes).

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 ; 1077 tests réussis, 72 fichiers ; build réussi (pages `/admin/rapports`, `/vendeur/rapports`, routes d’export) |
| Jeu de référence | Trois ventes de deux vendeurs, changement de taux entre elles (5 % puis 8 %, valeurs fictives), une livraison, un remboursement partiel (un cinquième), une correction, un reversement exécuté. Totaux attendus calculés à la main et retrouvés : ventes 2 850 000, frais 90 000, encaissements 2 940 000 (= ventes + frais), commissions retenues 171 000, rendues 9 500, nettes 161 500, remboursements imputés −180 500, net acquis par les vendeurs 2 493 500 (= somme des écritures vendeurs), net versé 902 500 |
| Nouveaux tests | 12 d’intégration (totaux distincts ; rapprochement de chaque total avec ses lignes et avec les comptes vendeurs ; situation présente ; filtres vendeur, catégorie, moyen, état et refus des valeurs inconnues ; période sans opération ; rapport du vendeur limité à sa société même avec un autre vendeur demandé ; égalité avec le rapport de l’équipe filtré ; refus au client, au visiteur, à l’administrateur sans second facteur et au vendeur sans accès ; export Excel avec période, portée, filtres, date, droits, définitions et mêmes totaux ; export d’un vendeur sans les lignes d’un autre ; PDF en français et en anglais ; reste à payer et réclamations du client) et 10 unitaires (périodes en heure de Djibouti, fichier Excel relu, sans formule, noms de feuilles, octets identiques) |

**Pas encore vu au navigateur** : même raison qu’aux lots 18 à 21 (identifiants de test non lus
en mode automatique). Les fichiers Excel n’ont pas été ouverts dans Excel ou LibreOffice (absents
de cette machine) : leur structure est vérifiée par les tests, en relisant l’archive.

**Limites**

- Aucune conversion de devise : chaque devise a ses propres totaux (BD-11).
- Pas d’acompte ni de solde : un paiement couvre la commande (BD-03).
- Les chiffres « à la date de génération » ne se recalculent pas pour une date passée : ils
  décrivent l’état présent, quelle que soit la période.
- Les filtres catégorie, moyen de paiement et état de la commande ne s’appliquent qu’aux ventes,
  encaissements, remboursements, annonces et livraisons ; les corrections, versements et soldes
  suivent seulement le filtre vendeur.
- L’état de la commande filtré est son état présent, pas celui de la date de l’opération.
- La page montre les 100 premières lignes de chaque liste ; les exports les contiennent toutes.
  Un rapport est calculé à chaque demande, sans cache : sur un très grand volume, il faudra
  des agrégats en base.
- Les sommes en attente ou éligibles sont lues comme les reversements du lot 17 les lisent :
  un vendeur sans ligne n’apparaît pas.

**Prochaine étape** : lot 23, paramètres, audit et exploitation.

### 9 décembre 2026 — Prompt 21, notifications fiables et tâches de fond

**Décisions du porteur, prises le 9 décembre 2026** (CT-03 en partie et CT-06, détail dans
`business-decisions.md`) : e-mails par SMTP générique, réglé dans l’environnement, le fournisseur
restant à choisir ; aucune relance automatique pour l’instant, seules les échéances déjà réglées
sont traitées.

**Changements**

- Migration `20261209090000_email_deliveries` : table `email_deliveries` (journal des e-mails, sans
  objet ni texte), énumérations `mail_category` et `email_delivery_status` ; règles de contenu,
  d’état (`SENT` définitif), d’écriture unique et de conservation. Règles nommées dans les tests de
  schéma.
- Configuration : `MAIL_TRANSPORT=smtp` avec `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS` (`starttls` par
  défaut ; `none` refusé en production), `SMTP_USER` et `SMTP_PASSWORD` ensemble ou absents,
  `MAIL_FROM` ; erreurs explicites sans valeur. Dépendance `nodemailer` 10.6.5 (licence MIT-0) ;
  `smtp-server` 3.21.9 pour les tests seulement. `.env.example` complété.
- Transport SMTP (`src/core/mail/mail-transport.ts`) : délais de connexion et d’inactivité, aucun
  journal du contenu ; une erreur ne garde que le code, la commande et la réponse du serveur.
- `deliverMail` (`src/core/mail/deliveries.ts`) : ligne écrite avant l’essai, réglée après ; un
  e-mail `SENT` ne repart jamais.
- Boîte d’envoi : à la livraison, les champs `sealed…` de l’événement (jeton d’invitation, code
  chiffrés) sont effacés.
- Nouveau module `src/modules/notifications` : `announce` (notifications internes, puis chaque
  e-mail ; toutes les adresses essayées, erreur relancée à la fin) ; centre de notifications par
  lecteur (compteur, liste filtrable, lecture d’une ou de toutes, jamais celles d’un autre) ;
  vue des envois de l’équipe (compteurs, verrous anciens, événements en échec, journal filtrable)
  et relance d’un événement en échec, tracée au journal d’audit.
- Tous les gestionnaires d’événements (candidatures, invitations, codes, demandes et devis,
  commandes, paiements, livraisons, réclamations et remboursements, reversements, modération)
  passent par `announce`, avec la catégorie sécurité ou opération. Nouveaux événements :
  `catalog.listing.submitted` (annonce à examiner, pour l’équipe) et
  `admissions.invitation.expired` (invitation expirée sans avoir servi, pour l’équipe). Le paiement
  confirmé prévient aussi le vendeur. Le lien de réinitialisation du mot de passe est inscrit au
  journal, en catégorie sécurité, sans le lien.
- Worker : tâches planifiées chaque minute (fin du blocage des commandes non payées, invitations
  expirées) ; plusieurs workers peuvent tourner ensemble.
- Écrans : cloche avec compteur dans les trois espaces (chargée avec la page, mise à jour toutes
  les 30 secondes quand l’onglet est visible, au retour sur l’onglet, au retour du réseau, et
  partagée entre onglets) ; pages `/compte/notifications`, `/vendeur/notifications`,
  `/admin/notifications` ; page `/admin/envois` (entrée « Envois » du menu de l’équipe) ; route
  `GET /api/notifications/unread` sans cache.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 ; 1055 tests réussis, 69 fichiers ; build réussi (pages `/admin/envois`, `/admin/notifications`, `/compte/notifications`, `/vendeur/notifications`, route `/api/notifications/unread`) |
| Nouveaux tests | 11 d’intégration sur les notifications (panne du fournisseur : opération conservée, notifications internes déposées, e-mail en échec, événement en échec après le nombre d’essais, relance tracée, envoi unique au retour ; événement rejoué sans doublon ; reprise d’un worker arrêté après l’envoi, sans second e-mail ; échec d’une adresse sans bloquer les autres ; compteur et lecture par lecteur ; notifications des autres introuvables ; visiteur, administrateur sans second facteur et session d’inscription refusés ; code à usage unique absent des notifications, du journal et de l’événement livré ; journal réservé à l’équipe ; journal non modifiable et non supprimable ; invitation expirée signalée une fois), 3 sur le transport SMTP contre un serveur SMTP local (envoi, refus 550 décrit sans le message, serveur arrêté), 7 de schéma et 6 unitaires (réglages SMTP, clés et erreurs du journal) |

**Pas encore vu au navigateur** : même raison qu’aux lots 18 à 20 (identifiants de test non lus
en mode automatique).

**Limites**

- Fournisseur d’e-mails non choisi : sans réglage SMTP, aucun e-mail ne part ; chaque événement
  concerné finit en échec, visible et relançable dans Administration > Envois.
- Livraison au moins une fois : si le processus s’arrête entre l’acceptation d’un e-mail par le
  service SMTP et l’écriture de `SENT`, la reprise le renvoie.
- Un lien de réinitialisation dont l’e-mail échoue n’est pas renvoyé automatiquement (le jeton
  n’est pas gardé en clair) : la personne refait la demande.
- La relance d’un événement par l’équipe remet son compteur d’essais à zéro.
- Compteur par interrogation toutes les 30 secondes, pas par envoi du serveur.
- Pas de préférences de notification ni de désinscription ; SMS et WhatsApp désactivés.
- Journal des e-mails et notifications gardés sans limite : durée de conservation au lot 23.
- Aucune relance automatique (décision du 9 décembre 2026).
- La langue d’un vendeur est celle du plus ancien membre actif de la société.

**Prochaine étape** : lot 22, tableaux de bord et exports.

### 7 décembre 2026 — Prompt 20, documents et téléchargements

**Décisions du porteur, prises le 7 décembre 2026** (BD-10 en partie, détail dans
`business-decisions.md`) : pas de facture ni d’avoir pour l’instant, les autres documents portent
la mention « Ce document n’est pas une facture » ; un document est créé une fois, au moment de
l’opération, puis réimprimé à l’identique ; un relevé par reversement exécuté ; la langue est celle
du compte destinataire, figée à l’émission.

**Changements**

- Migration `20261207090000_document_rules` : colonnes `locale`, `version` et `content` de
  `documents` ; règles `documents_locale_check`, `documents_version_check`,
  `documents_content_check` et `documents_one_per_source` (un document par type, destinataire,
  opération et version). Règles nommées dans les tests de schéma.
- Dépendance `pdfkit` 0.21.0 (licence MIT), exclue du bundle de Next
  (`serverExternalPackages`) ; polices standard du PDF, sans fichier de police ajouté.
- Nouveau module `src/modules/documents` :
  - contenu de chaque document, rédigé en français ou en anglais à partir des instantanés (commande,
    frais, conditions acceptées, parties) et des opérations (devis envoyé, paiement confirmé,
    remboursement exécuté, livraison remise, reversement exécuté) ;
  - rendu A4 : marque configurée (`APP_NAME`) et couleurs de référence, sans logo ; titre,
    lignes d’identification, référence et version du document ; parties côte à côte ; tableaux qui
    passent à la ligne et à la page en répétant leurs titres de colonnes, sans couper une ligne ni
    laisser un total seul ; textes longs sur plusieurs pages ; « Page x sur y » ; mention finale ;
    même contenu, même fichier, octet pour octet ;
  - émission idempotente (un second passage de l’événement retrouve le document ; deux passages
    simultanés n’en laissent qu’un, le fichier du perdant est supprimé) ; fichier rangé dans le
    stockage privé, ligne du fichier et du document écrites dans une transaction ;
  - réémission par un administrateur : nouvelle version rendue à partir du contenu gardé, jamais
    des données du jour, tracée au journal d’audit ;
  - relevé de reversement : lignes couvertes (ventes, commissions, remboursements, corrections),
    total, montant viré, titulaire et établissement ; seule la fin du numéro de compte est écrite.
- Événements : `customers.quote.sent`, `sales.order.created`, `sales.payment.confirmed`,
  `aftersales.refund.executed`, `sales.delivery.delivered` et `finance.payout.executed` émettent
  d’abord leur document, puis leur e-mail (`withDocuments` dans `event-handlers.ts`).
- Écrans : `/compte/documents` et `/vendeur/documents` (entrées de menu ouvertes) ; panneau
  « Documents » sur la commande du client et sur celle de l’équipe (avec la réémission) ; relevé
  sur la page d’un reversement exécuté du vendeur.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 ; 1025 tests réussis, 65 fichiers ; build réussi |
| Nouveaux tests | 12 d’intégration (devis, confirmation et reçu émis une fois chacun, dans le stockage privé, rejeu sans doublon ; montants et conditions figés et mention ; document en anglais ; noms et conditions longs sur plusieurs pages et réimpression octet pour octet ; frais à confirmer ; remboursement partiel et cumul ; refus pour un remboursement non exécuté ; bon de livraison ; relevé au seul vendeur, numéro de compte masqué ; relevé refusé au client, à un autre vendeur et au visiteur ; document du client refusé à un autre client et au vendeur ; réémission à l’identique), 4 de schéma et 4 unitaires (caractères, plusieurs pages, rendu identique) |
| Contrôle visuel des PDF | Fait sur un exemple de 5 pages (60 lignes, noms et textes longs, caractères français, anglais et hors police) et sur les documents réels des tests (devis de 2 pages, relevé de reversement, reçu en anglais). Deux défauts vus et corrigés : un signe moins rendu « ? » et un texte suivant le saut de page dans la couleur du bandeau ; puis un total seul en haut de page, désormais gardé avec la dernière ligne |

**Pas encore vu au navigateur** : même raison qu’aux lots 18 et 19 (identifiants de test non lus
en mode automatique).

**Limites**

- Pas de facture ni d’avoir (BD-10) ; aucun document n’indique de vendeur légal ni de mention
  légale. La durée de conservation n’est pas fixée.
- Marque provisoire (`APP_NAME`, BD-12) : elle est écrite dans chaque document émis et y reste.
- Polices standard du PDF : français et anglais complets ; une lettre hors de leur jeu prend la
  lettre la plus proche (« ł » devient « l ») ou, à défaut, « ? » (écritures non latines).
- Le devis reprend la marque, le modèle et la ville de l’annonce au moment où l’événement est
  traité, qui suit de près l’envoi ; la commande, elle, lit ses instantanés.
- Les opérations antérieures au lot 20 n’ont pas de document : seuls les événements nouveaux en
  produisent.
- Un document est émis avant l’e-mail de son événement : si le stockage est indisponible, l’e-mail
  attend aussi, et l’événement est repris par le worker jusqu’à son nombre maximal d’essais.
- La langue d’un vendeur est celle du plus ancien membre actif de la société.
- Pas de relevé périodique ni de lien de téléchargement limité dans le temps : le fichier se lit
  par `/api/files/<id>`, qui vérifie le lecteur à chaque demande.

**Prochaine étape** : lot 21, notifications fiables et tâches de fond.

### 6 décembre 2026 — Prompt 19, annulations, litiges et remboursements

**Décisions du porteur, prises le 6 décembre 2026** (BD-06 et PR-14, détail dans
`business-decisions.md`) : seule l’équipe annule une commande payée, jusqu’à la remise ; après
la remise, seulement un remboursement à la suite d’une réclamation ; commission rendue au
prorata ; une somme déjà reversée devient une ligne négative déduite des reversements suivants,
avec une alerte, jamais un prélèvement ; aucun frais retenu sur un remboursement.

**Changements**

- Migration `20261206090000_after_sales` : canal des messages (`claim_channel`), table
  `claim_messages` (auteur vérifié par canal, messages permanents), partie attendue d’une
  réclamation, une seule réclamation en cours par commande, états de la réclamation et du
  remboursement, preuve du transfert (écrite une fois), ligne de remboursement au compte du
  vendeur seulement après l’exécution, annulation d’une commande « En livraison ». Règles nommées
  dans les tests de schéma.
- Ventes : `cancelOrder` annule aussi une commande payée (confirmée, en préparation ou en
  livraison) sans libérer le véhicule ; refus pour une commande livrée ;
  `releaseVehicleAfterCheck` remet en vente le véhicule d’une commande annulée, avec le contrôle
  noté ; une livraison d’une commande annulée est arrêtée.
- Finance : `recordRefundShare` (une ligne `REFUND`, part nette au prorata, arrondie à la moitié
  vers le haut) et `isSalePaidOut` ; les lignes d’une vente avec un remboursement en cours, ou
  annulée sans être entièrement remboursée, restent hors reversement (nouveaux états
  « Remboursement en cours » et « Vente annulée, remboursement à terminer »).
- Nouveau module `src/modules/aftersales` : réclamations (ouverture par le client vérifié d’une
  commande payée, messages par canal, question à une partie, examen, résolution, clôture) ;
  remboursements (demande idempotente, vérification, approbation, échec noté au journal, retrait,
  exécution du montant approuvé avec référence et preuve) ; e-mails (fr/en) au client et au
  vendeur, notifications aux administrateurs (réclamation ouverte, réponse d’une partie,
  remboursement après reversement).
- Fichiers : une pièce jointe de réclamation est lisible par la partie de son canal ; la preuve
  d’un remboursement, par le client.
- Client : `/compte/reclamations` et `/compte/reclamations/<référence>` (fil, réponse avec
  fichier) ; panneau « Réclamation » et liste des remboursements sur la page de commande.
- Vendeur : `/vendeur/reclamations` et sa page de détail (son canal seulement, sans contact du
  client ni remboursement).
- Équipe : `/admin/reclamations` (filtre par état) et sa page (tous les canaux, note interne,
  question, résolution, clôture, remboursements et demande) ; `/admin/remboursements` et sa page
  (étapes, échec, envoi, part du vendeur) ; page de commande : annulation d’une commande payée,
  remboursements et demande, remise en vente après contrôle ; formulaires de livraison masqués
  pour une commande annulée. Entrées de menu ouvertes.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 ; 1002 tests réussis, 62 fichiers |
| Nouveaux tests | 12 d’intégration (annulation sans paiement ; annulation après paiement, remise en vente et remboursement total ; commande livrée ; remboursement partiel au prorata et plafond ; rejeu idempotent ; exécution, échec et preuve ; retrait ; sommes bloquées ; remboursement après reversement avec alerte ; réclamation sur commande payée ; canaux et fichiers ; parcours complet avec e-mails) et 12 de schéma |

**Pas encore vu au navigateur** : même raison qu’au lot 18 (identifiants de test non lus en mode
automatique).

**Limites**

- Les notifications aux administrateurs sont écrites en base ; aucun écran ne les affiche encore.
- Un seul paiement par commande (BD-03) : un remboursement porte sur ce paiement.
- Aucun avoir ni justificatif de remboursement généré (BD-10, lot 20).
- En développement, la migration a été corrigée après son application (règle d’écriture unique
  des remboursements) : la correction a été appliquée à la main à `marketplace_dev` et à la base
  de test, avec la nouvelle empreinte.

**Prochaine étape** : lot 20, documents.

### 5 décembre 2026 — Prompt 18, enlèvement, transport et livraison

**Décisions du porteur, prises le 5 décembre 2026** (BD-04 en partie, détail dans
`business-decisions.md`) : aucune importation au lancement ; la remise exige un fichier de preuve
ou, à défaut, une justification écrite ; jamais de remise d’une commande non payée en totalité ;
zones et frais comme aujourd’hui (frais saisis dans le devis). Assurance et responsabilités
restent ouvertes.

**Changements**

- Migration `20261205090000_delivery_rules` : confirmation du vendeur (`seller_ready_at`,
  `seller_ready_by_id`, écrite une fois), pièce jointe d’une étape (`attachment_file_id`),
  livraison « Livrée » définitive, et aucune remise sans paiement confirmé
  (`deliveries_paid_before_handover`). Règles nommées dans les tests de schéma.
- Module (`src/modules/sales/deliveries.ts`, `delivery-events.ts`) : ouverture (commande
  confirmée et payée → « En préparation »), enlèvement et destination modifiables jusqu’à la
  remise, étapes qui avancent (une étape peut être sautée ; après un incident, toute étape
  reprend), prise en charge avec constat obligatoire (commande → « En livraison »), rendez-vous
  futur obligatoire pour « Livraison planifiée », dates ni futures ni antérieures à l’ouverture,
  incidents avec explication, remise (après la prise en charge, paiement complet vérifié, preuve
  ou justification, commande → « Livrée »). Chaque action : verrou, audit, transition de commande ;
  deux remises simultanées : une seule passe. E-mails (fr/en) au client à chaque étape et au
  vendeur à l’ouverture et à la remise.
- Fichiers : contrôle commun des preuves (`src/core/storage/proof-file.ts`, PDF, JPEG, PNG,
  10 Mo) repris par les paiements et les reversements ; les pièces jointes d’étape sont lisibles
  par le client, et par le vendeur pour la seule prise en charge.
- Équipe : `/admin/livraisons` (commandes payées à livrer avec « Ouvrir la livraison », liste
  filtrable par étape, réponse du vendeur) et `/admin/livraisons/<commande>` (vendeur et client,
  modalités du devis, enlèvement et destination, étape, incident, remise, historique) ; panneau
  « Livraison » sur la page de commande. `FieldsForm` gagne la date et l’heure et les valeurs
  initiales ; `toDisplayDateTimeInput` et `fromDisplayDateTimeInput` (heure de Djibouti).
- Client : panneau « Livraison » sur `/compte/commandes/<référence>`, page `/compte/livraisons`,
  entrée de menu ouverte, carte « Livraisons » de l’accueil chiffrée.
- Vendeur : panneau « Enlèvement et livraison » sur `/vendeur/ventes/<référence>` avec la
  confirmation de disponibilité ; colonne « Livraison » (et « À confirmer ») dans `/vendeur/ventes`.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 ; 975 tests réussis, 60 fichiers ; lint sans avertissement après correction |
| Nouveaux tests | 6 d’intégration (ouverture ; parcours complet avec e-mails et vente reversable de 902 500 ; absence, incident et remise sur justification ; deux remises simultanées ; droits ; vues vendeur et client et accès aux fichiers), règles de schéma du lot, conversions de date et heure |

**Pas encore vu au navigateur** : la lecture des identifiants de test administrateur dans `.env`
a été refusée par le mode automatique ; les écrans sont couverts par le typage, le build et les
tests du module. En développement, CMD-JY5JHN0H (confirmée, payée, sans livraison) se prête à la
vérification de l’ouverture et du parcours complet.

**Limites**

- Pas d’importation (BD-04) ; assurance et responsabilités en cas de dommage : ouvertes.
- Frais de livraison toujours saisis dans chaque devis ; aucune grille par zone.
- Les e-mails restent en file dans `marketplace_dev` (envoi désactivé) ; leur contenu est vérifié
  par les tests.
- Les pages vendeur ne sont pas vues au navigateur (mot de passe de Garage Démo inconnu).
- En développement, CMD-BKMXFKH8 garde une livraison fictive « Livrée » écrite au lot 17 alors que
  la commande est restée « Confirmée » ; elle précède les règles du lot 18.

**Prochaine étape** : lot 19, annulations, litiges et remboursements, qui attend BD-06.

### 5 décembre 2026 — Prompt 17, reversements aux vendeurs

**Décisions du porteur, prises le 5 décembre 2026** (BD-02 en partie, PR-06 et PR-15, détail dans
`business-decisions.md`) : un reversement est déclenché par la livraison acceptée sans
réclamation ouverte ; un administrateur l’approuve ; une somme due par le vendeur après un
versement est déduite des reversements suivants. Délai avant reversement et retenue de garantie
restent ouverts : aucun n’est appliqué.

**Changements** (`src/modules/finance/payouts.ts`, `payout-events.ts`)

- Situation d’une écriture : la vente et sa commission attendent ensemble la livraison
  « Livrée » et la fin des réclamations (ouverte, en examen, en attente de réponse) ; les réserves
  de livraison ne bloquent pas ; toute autre somme due par le vendeur est déduite tout de suite.
- Relevé par vendeur et devise : en attente, reversable (net de ce qu’il doit), dans un
  reversement en cours, versé.
- Circuit : préparé (`ELIGIBLE`, sous verrou du vendeur, refusé si le total n’est pas positif),
  en attente d’examen, repris, retiré avant l’approbation (`NOT_ELIGIBLE`, écritures libérées),
  approuvé (coordonnées validées exigées et figées ; refus si une écriture n’est plus payable),
  virement en cours (facultatif), versé (référence unique, montant égal au montant approuvé, preuve
  JPEG, PNG ou PDF de 10 Mo), échec (écritures libérées). Chaque étape : transition, audit ; un
  changement d’état simultané est refusé. Versé et échec préviennent les membres du vendeur par
  e-mail (fr/en).
- Équipe : `/admin/reversements` (sommes par vendeur, « Préparer » avec confirmation du montant,
  liste filtrable par état) et `/admin/reversements/<référence>` (résumé, étapes, formulaire du
  virement avec la preuve, écritures, historique). `FieldsForm` accepte un champ fichier.
- Vendeur : `/vendeur/reversements` et `/vendeur/reversements/<référence>` (résumé, preuve,
  écritures, historique sans motif interne, sauf celui d’un échec). Les entrées « Reversements »
  des deux menus sont ouvertes ; la note de `/vendeur/ventes` renvoie aux reversements.
- Aucune migration : les règles existantes empêchent qu’une écriture soit dans deux reversements
  vivants, qu’un reversement approuvé change de contenu et qu’un versement soit incomplet.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 ; 961 tests réussis, 59 fichiers |
| Nouveaux tests | 10 d’intégration (vente non livrée ; réclamation ouverte puis résolue ; circuit complet avec montant faux, preuve absente, e-mail ; deux préparations simultanées ; approbation sans coordonnées ; échec puis nouveau reversement ; réclamation après préparation, attente, reprise refusée, retrait ; référence de virement en double ; somme due déduite du reversement suivant ; droits et isolement) |

**Vu dans le navigateur de l’application (Chromium), le 5 décembre 2026**, sur le build de
production et `marketplace_dev`, avec l’administrateur de test. Une livraison fictive « Livrée »
de CMD-BKMXFKH8 et des coordonnées fictives validées de Garage Démo ont été écrites par des scripts
temporaires, supprimés ensuite.

| Parcours | Constat |
|----------|---------|
| Avant la livraison | Garage Démo DJF : en attente 902 500, reversable -2 500 (la correction), aucun bouton « Préparer » |
| Après la livraison | Reversable 900 000 ; « Préparer » confirme le montant ; REV-6CBWCSX5 avec vente, commission et correction |
| Approbation sans coordonnées | Refus avec le message attendu ; l’état reste « Préparé » |
| Approbation avec coordonnées | « Approuvé », coordonnées affichées |
| Virement de 899 000 | Refus près du champ montant |
| Virement de 900 000 avec preuve PNG | « Versé », référence, montant, preuve lisible (200, image/png) ; relevé : versé 900 000 |
| Page en anglais | Libellés, montants et dates en anglais |

**Défaut trouvé et corrigé** : la commission d’une vente non livrée était comptée comme
« reversable » (toute ligne négative l’était) ; elle suit désormais sa vente. Le message « validez
les coordonnées dans sa fiche » renvoyait à un écran qui ne le permet pas ; il est reformulé.

**Limites**

- Coordonnées de reversement : validées seulement à l’activation du dossier. Un vendeur actif sans
  coordonnées validées, ou qui en change, n’a pas encore de parcours de revalidation (lot 23).
- Livraisons : aucun écran avant le lot 18 ; en développement, la livraison de CMD-BKMXFKH8 est
  fictive, comme les coordonnées de Garage Démo et le reversement REV-6CBWCSX5 (permanents).
- L’e-mail de versement reste en file dans `marketplace_dev` (envoi désactivé) ; son contenu est
  vérifié par les tests.
- Les pages vendeur n’ont pas été ouvertes au navigateur (mot de passe de Garage Démo inconnu) ;
  elles sont couvertes par le typage, le build et les tests du module.
- Délai avant reversement et retenue de garantie : ouverts (BD-02).

**Prochaine étape** : lot 18, enlèvement, transport et livraison, qui attend BD-04.

### 3 décembre 2026 — Prompt 16, commissions et écritures vendeurs

**Décisions du porteur, prises le 3 décembre 2026** (BD-01 en partie, détail dans
`business-decisions.md`) : base = prix après remise, frais du devis exclus ; les frais du devis
reviennent à la plateforme ; commission figée à la confirmation du paiement ; arrondi à l'unité la
plus proche, la moitié vers le haut. Le taux n'est pas une décision du code : l'équipe l'enregistre.
Les exceptions par vendeur restent ouvertes.

**Changements** (nouveau module `src/modules/finance`)

- Calcul exact (`commission-math.ts`) : montants en unités entières, taux en dix-millièmes de
  pour cent, une seule division arrondie selon la règle ; aucun nombre à virgule flottante.
- Règles (`commission-rules.ts`) : `/admin/commissions`, taux de 0 à 100 avec quatre décimales,
  dès maintenant ou à partir d'une date à venir (0 h, heure de Djibouti) ; une date passée est
  refusée. Les termes de BD-01 sont écrits avec chaque règle. Une règle ne se modifie jamais.
  Historique des taux et taux à venir affichés.
- Gel (`ledger.ts`, appelé par `confirmPayment` dans sa transaction) : copie de la règle en vigueur
  dans `commission_snapshots`, ligne « vente » (prix après remise) et ligne « commission » au compte
  du vendeur ; rien à 0 % pour la commission. Sans taux, la confirmation est refusée et le
  paiement reste à vérifier. Confirmer deux fois n'écrit rien de plus.
- Vendeur : `/vendeur/ventes` montre le solde par devise (ventes, commissions, corrections, net en
  sa faveur, avec la mention qu'une vente n'est pas un reversement), la commission et le net de
  chaque vente, et ses corrections ; `/vendeur/ventes/<référence>` détaille le calcul et les
  écritures. Toujours aucune donnée du client.
- Équipe : `/admin/commissions` (taux ; encaissé, part des ventes, frais, commissions, revenu de
  la plateforme, dû aux vendeurs, écart de rapprochement, par devise ; comptes par vendeur et
  devise) ; `/admin/commissions/<vendeur>` (solde, lignes, correction avec sens, montant, motif et
  commande facultative, après confirmation ; une même correction répétée dans la minute est
  refusée) ; bloc « Commission de la vente » sur la fiche de commande.
- Base : migration `20261203140000_commission_rules` (`commission_snapshots_rule_match`,
  `seller_ledger_entries_commission_amount`), vérifiées après les règles propres à la ligne.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 ; 951 tests réussis, 58 fichiers |
| Nouveaux tests | 14 d'intégration (exemple fictif 1 000 000 DJF à 5 % avec remise de 50 000 et livraison de 30 000 hors base : commission 47 500, net 902 500 ; rapprochement ; sans taux ; double confirmation ; 0 % ; taux modifié après une vente ; taux à venir ; exception d'un vendeur ; saisies refusées ; droits ; remboursement puis corrections ; isolement des vendeurs), 24 unitaires (lecture des taux, arrondis, calcul), 2 règles de base |
| Tests anciens touchés | Les tests de paiement enregistrent désormais un taux fictif avant de confirmer |

**Vu dans le navigateur de l'application (Chromium), le 3 décembre 2026**, sur le build de
production et `marketplace_dev`, avec l'administrateur et le vendeur de test. Une commande fictive
CMD-BKMXFKH8 (VEH-DEMO0001, Garage Démo : 1 000 000 DJF, remise 50 000, livraison fictive 30 000) et
sa déclaration ont été créées par un script temporaire, supprimé ensuite.

| Parcours | Constat |
|----------|---------|
| `/admin/commissions` en vendeur | 404 |
| Confirmation du paiement sans taux | Refus « Aucun taux de commission n'est en vigueur… » ; la commande reste en attente |
| Taux « 100,5 » | Refus près du champ |
| Taux fictif de 5 % | « Taux en vigueur : 5 % depuis le 3 décembre 2026 » (valeur de test dans `marketplace_dev` seulement) |
| Confirmation | Bloc « Commission de la vente » : 950 000, base 950 000, 5 %, 47 500, net 902 500 |
| Compte de Garage Démo | Vente +950 000, commission -47 500 (« 5 % × 950 000 DJF »), net 902 500 |
| Correction de 2 500 à la charge du vendeur, sur CMD-BKMXFKH8 | Ligne avec motif et auteur ; net 900 000 ; formulaire vidé |
| Répartition DJF | Encaissé 2 430 000 = ventes 950 000 + frais 40 000 + 1 440 000 de CMD-JY5JHN0H, payée avant le lot 16 et signalée en écart |
| `/vendeur/ventes` du vendeur de test (Garage Lot Neuf) | CMD-JY5JHN0H « Non enregistrée », et son détail explique pourquoi |

**Défauts trouvés au navigateur et corrigés** : une vente payée avant le lot 16 affichait au
vendeur « Calculée au paiement » ; la fiche de compte de l'administration employait les mots du
vendeur (« Votre compte », « Net en votre faveur ») ; deux signes moins différents ; la note
d'écart laissait croire qu'une correction le faisait disparaître. Les deux premiers sont vérifiés
après reconstruction, les deux derniers par le typage et les tests.

**Limites**

- Aucun taux réel : à enregistrer par l'équipe dans `/admin/commissions` sur chaque base. La base
  de développement garde le taux fictif de 5 % et la correction fictive (les règles et les
  écritures sont permanentes).
- Exceptions par vendeur : appliquées par le calcul si une règle existe, mais aucun écran pour en
  créer, tant que la décision est ouverte. Une exception ne se termine qu'en en créant une autre.
- Les pages de Garage Démo côté vendeur n'ont pas été ouvertes au navigateur (mot de passe de ce
  compte inconnu) ; elles sont couvertes par les tests.
- Remboursements : aucune ligne « remboursement » n'est écrite (lot 19, BD-06) ; d'ici là l'équipe
  corrige par un ajustement.
- Les ventes confirmées avant le lot 16 n'ont pas d'écritures ; elles apparaissent en écart.
- Rien n'est encore « éligible » au reversement : c'est BD-02 (lot 17).

**Prochaine étape** : lot 17, reversements aux vendeurs, qui attend BD-02 (déclencheur, délai,
validation, retenues, litiges).

### 3 décembre 2026 — Prompt 15, encaissements de la plateforme

**Décisions du porteur, prises le 3 décembre 2026** (détail dans `business-decisions.md`) : BD-03
en partie, PR-05 et PR-13 : voie manuelle ; un seul moyen, le mobile money ; un seul paiement par
commande, égal à son total. Un paiement confirmé ne se modifie plus ; une erreur se corrige par un
remboursement. Le prestataire en ligne n'est pas retenu pour le lancement.

**Changements** (`src/modules/sales/payments.ts`, `payment-events.ts`)

- Déclaration par le client (`/compte/commandes/<référence>`) : moyen, référence de la transaction
  (obligatoire), justificatif facultatif (JPEG, PNG ou PDF reconnus à leurs octets, 10 Mo, privé :
  le client et l'équipe seulement). Le montant est le total de la commande, jamais saisi.
- Une seule déclaration vivante par commande : chaque déclaration, la fin de réservation et
  l'annulation prennent d'abord le verrou de la ligne de commande, puis comptent les paiements.
  Une même référence de transaction n'est pas enregistrée deux fois (règle `payments_method_external_reference_key`
  du lot 03). Une commande annulée refuse la déclaration et invite à contacter l'équipe
  (remboursement, lot 19).
- Rapprochement (`/admin/paiements`, file des paiements à vérifier ; fiche de commande) :
  confirmation, après un dialogue qui rappelle la transaction et le montant ; la
  commande passe « confirmée », la réservation « convertie », le véhicule « vendu ». Confirmer deux
  fois ne change rien. Refus avec motif envoyé au client, qui peut déclarer de nouveau ; si la
  réservation est échue, la tâche annule ensuite la commande.
- Montants séparés sur chaque commande : total, reçu (paiements confirmés seulement),
  remboursé (remboursements exécutés), reste à payer.
- Vendeur : `/vendeur/ventes`, commande, véhicule, prix du véhicule, état et date de réception du
  paiement ; aucune donnée du client, aucun justificatif, rien à confirmer.
- Moyen de paiement : `pnpm payments:method mobile_money "Mobile money" "Mobile money"`,
  enregistré dans `marketplace_dev` ; les instructions (numéro marchand) se donnent par
  `--instructions-fr` et `--instructions-en` quand elles seront connues. Sans elles, le client lit
  que l'équipe lui communique le numéro.
- Base : migration `20261203120000_payment_rules` (colonne `payment_methods.instructions` et sa
  règle, `payments_final_status`).

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 ; 908 tests réussis, 56 fichiers |
| Nouveaux tests | 8 (déclaration, doublons, concurrence, confirmation, refus, fin de réservation, vendeur), 2 règles de base |
| Deux déclarations simultanées sur la même commande | Une seule enregistrée |
| Test ancien touché | « un paiement confirmé le reste » : refusé désormais par `payments_final_status`, plus tôt que par `payments_confirmation_check`, qui reste testée ailleurs |

**Vu dans le navigateur de l'application (Chromium), le 3 décembre 2026**, sur le build de
production et `marketplace_dev`, avec le client, le vendeur et l'administrateur de test.

| Parcours | Constat |
|----------|---------|
| Nouvelle demande, devis à 1 450 000 DJF, acceptation | Commande CMD-JY5JHN0H ; bloc « Paiement » : total, reçu 0 DJF, reste 1 450 000 DJF ; mobile money, « notre équipe vous communique le numéro marchand » |
| Déclaration avec une référence « x » | Refus près du champ |
| Déclaration correcte avec un reçu PNG | « Déclaré, en cours de vérification » ; reçu toujours 0 DJF ; formulaire retiré ; reçu lisible par le client, 404 sans session |
| File `/admin/paiements` | Le paiement, sa commande, le client, la transaction, le montant |
| Confirmation | Dialogue avec la transaction et le montant ; commande « Confirmée », reçu 1 450 000 DJF, reste 0 DJF ; fiche publique « Vendu » |
| `/vendeur/ventes` | Deux ventes, état et date de réception, sans donnée du client |

**Défauts trouvés au navigateur et corrigés** (vérifiés après reconstruction pour le second ; le
premier par le typage et le test des textes) : la fiche de commande de l'administration affichait
la phrase destinée au client (« Votre paiement … est déclaré ») ; une vente annulée indiquait au
vendeur « Pas encore reçu ».

**Limites**

- Numéro marchand du mobile money inconnu : à enregistrer avec `pnpm payments:method`.
- Pas de saisie d'un paiement par l'équipe pour le compte du client (paiement reçu par téléphone,
  par exemple) : seul le client déclare.
- Un paiement tardif sur une commande annulée n'est pas enregistré : le client contacte l'équipe et
  le remboursement relève du lot 19 (BD-06).
- Le refus n'a pas été rejoué dans le navigateur (il utilise le même formulaire que l'annulation,
  vérifié la veille) ; il est couvert par les tests.
- Pas de rapprochement automatique avec un relevé de l'opérateur : la vérification est humaine.

**Prochaine étape** : lot 16, commissions et écritures vendeurs, qui attend BD-01 (taux, base,
frais inclus ou non, arrondi).

### 2 et 3 décembre 2026 — Prompts 13 et 14, compte client, devis et commandes

**Décisions du porteur, prises le 2 décembre 2026** (détail dans `business-decisions.md`) :
BD-05 (l'acceptation d'un devis crée la commande et réserve le véhicule 72 heures, sans acompte ;
sans paiement déclaré à temps, annulation et libération ; paiement tardif traité à part, jamais par
une seconde vente) ; CLI-06 (visite ou essai proposés, sur demande) ; code client selon CT-07.

**Lot 13 — changements** (`src/modules/customers/`, `src/modules/identity/customer-accounts.ts`)

- Compte client (`/inscription`) : nom, adresse, téléphone facultatif, mot de passe ; le compte et
  le premier code partent dans la même transaction. Code à six chiffres (10 min, 5 essais, 60 s
  entre deux codes : les paramètres de CT-07), page `/compte/verification`. Sans adresse confirmée,
  ni demande ni acceptation. Une adresse déjà utilisée est refusée par un message (voir limites).
- Profil `/compte/profil` : nom, téléphone, facturation, livraison. Une commande garde sa propre
  copie des coordonnées.
- Demandes (`/compte/demandes`) depuis la fiche d'un véhicule public : question, devis, visite ou
  essai (disponibilités obligatoires). Aucune ne réserve le véhicule. Fil d'échanges permanent.
- Administration `/admin/demandes` : filtres par état et type, fiche avec client, véhicule, fil,
  réponse, clôture avec message, et envoi d'une version de devis (prix, devise, remise, jusqu'à
  quatre frais dont le montant peut rester « à confirmer », validité, modalités de règlement et de
  livraison, message). Chaque envoi crée une version ; celle qui attendait est remplacée.
- Côté client : chaque version avec ses composantes ; pas de total définitif tant qu'un frais est à
  confirmer (et pas d'acceptation) ; demande de modification liée à la version, qui passe
  « modification demandée ».
- Tableau de bord client : devis à étudier, commandes en attente de paiement avec la fin de la
  réservation, demandes en cours.
- Base : migrations `20261203100000_customer_requests` (2 tables, 2 types, lien devis → demande)
  et `20261203100100_customer_sales_rules`.

**Lot 14 — changements** (`src/modules/sales/`)

- `acceptQuote` : dans une transaction, nouveau contrôle de la version (envoyée, valable, frais
  connus), du vendeur actif, de l'annonce publique et de la disponibilité (COM-09) ; puis version
  acceptée, réservation de 72 h, commande « en attente de paiement » qui fige véhicule, vendeur,
  client, prix, devise, frais et conditions (COM-02), véhicule « réservé », historique, audit,
  e-mail et notification en file. Une acceptation répétée rend la même commande.
- Au plus une vente active par unité : index uniques partiels et déclencheur d'attribution du lot 03,
  plus deux règles nouvelles (`reservations_final_status`, `orders_status_transition` qui suit
  l'ordre des états de COM-07).
- Fin de réservation : `expireOrderHolds`, lancée par le worker au plus une fois par minute ;
  rejouable sans effet ; une commande avec un paiement en cours n'est jamais libérée.
- Annulation par l'équipe (`/admin/commandes/<référence>`) tant que la commande attend, sans
  paiement en cours, avec motif envoyé au client ; le véhicule redevient disponible.
- Durée de réservation : `pnpm settings:sales 72`, enregistrée dans `marketplace_dev` le 3 décembre
  2026. À refaire sur chaque base ; sans elle, aucune acceptation n'est possible.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 ; 895 tests réussis, 55 fichiers |
| Nouveaux tests | 11 (compte, demandes, devis), 12 (commandes, réservation, concurrence, expiration), 10 (règles de la base) |
| Deux clients acceptent en même temps le même véhicule | Une seule commande ; la version du perdant reste « à étudier » |
| Double acceptation simultanée par le même client | Une seule commande, même référence |
| Tests anciens touchés | « conversion et expiration simultanées » : la seconde écriture est désormais refusée par `reservations_final_status` au lieu d'écraser l'état final, et l'achat est annulé en entier ; « livraisons » : la commande passe par « en attente de paiement » avant « confirmée » |

**Vu dans le navigateur de l'application (Chromium), les 2 et 3 décembre 2026**, sur le build de
production et `marketplace_dev`, avec un client de test créé pour l'occasion (son mot de passe est
dans le `.env` local, `LOCAL_TEST_CUSTOMER_*`) et l'administrateur de test. Les codes ont été lus
par des outils locaux temporaires, supprimés ensuite (aucun fournisseur d'e-mails).

| Parcours | Constat |
|----------|---------|
| Inscription avec un téléphone incomplet | Erreur près du champ, saisie conservée |
| Inscription correcte | Compte connecté, page du code avec sa fin de validité |
| Code faux, puis juste | « Essais restants : 4 », puis tableau de bord sans avertissement |
| Demande de devis depuis la fiche | Demande créée, fil affiché ; véhicule toujours « Disponible » |
| Devis sans date de validité | Refus près du champ, saisie conservée |
| Version 1 avec livraison « à confirmer » | « Pas de total définitif » |
| Version 2 complète | Version 1 « Remplacé » ; total 1 460 000 DJF ; message lié à la version 2 |
| Acceptation par le client | Confirmation (focus sur « Annuler », 72 heures annoncées) ; commande CMD-P525DSNA, réservée jusqu'au 6 décembre 09:10 ; fiche publique « Réservé » ; tableau de bord à jour |
| Annulation sans motif, puis avec | Refus, puis « Annulée » avec le motif et l'auteur dans l'historique ; véhicule « Disponible » |

**Défaut trouvé au navigateur et corrigé** (vérifié après reconstruction) : la fiche de commande de
l'administration parlait au client (« réservé pour vous », « vos coordonnées ») ; elle a désormais
ses propres textes, et le bloc s'appelle « Montants et conditions » des deux côtés.

**Limites**

- Inscription : une adresse déjà utilisée est signalée comme telle, ce qui révèle qu'un compte
  existe. La table `otp_challenges` exige un compte pour un code ; un parcours qui ne révèle rien
  demanderait de vérifier l'adresse avant de créer le compte. À trancher.
- Le paiement n'existe pas encore (lot 15, BD-03) : la commande reste « en attente de paiement »
  jusqu'à l'annulation ou l'expiration. Le cas « paiement en cours » est respecté par la tâche mais
  le verrouillage face à une déclaration de paiement simultanée sera posé avec le lot 15.
- Après l'annulation d'une commande, la demande garde sa version acceptée et ne reçoit plus de
  nouvelle version : le client fait une nouvelle demande.
- Le vendeur ne voit pas encore les commandes de ses véhicules (seulement « Réservé ») : écran
  « Ventes » à venir.
- Frais de livraison saisis à la main dans chaque devis : BD-04 (zones, tarifs) reste ouverte.
- Pas de rendez-vous planifié : la visite est organisée par messages.
- Une page introuvable répond toujours 200 (voir lots 11 et 12).

**Prochaine étape** : lot 15, encaissements de la plateforme, qui attend BD-03 (prestataire,
moyens de paiement, paiement total ou acompte) et PR-05, PR-13.

### 2 décembre 2026 — Prompts 11 et 12, annonces, modération et catalogue public

**Décisions du porteur, prises le 2 décembre 2026** (détail dans `business-decisions.md`) :
PR-02 et PR-16 (tout est examiné : chaque nouvelle annonce et chaque modification d'une annonce
publiée ; la version approuvée reste visible pendant l'examen ; une seule modification à la fois) ;
PR-12 (un VIN n'est soumis ou publié qu'une fois ; un numéro de série présent chez deux vendeurs est
seulement signalé au modérateur).

**Lot 11 — changements** (`src/modules/catalog/listing-workflow.ts`, `events.ts`)

- Médias du brouillon : photos JPEG, PNG ou WebP (20 au plus), rapports d'inspection PDF (3 au
  plus), 10 Mo par fichier, type reconnu par les premiers octets ; ordre des photos, la première
  est celle du catalogue ; retrait. Stockage privé tant que la version n'est pas publique.
- Soumission : socle complet (BD-08) et au moins une photo ; une première version passe « En
  examen » ; une annonce publiée le reste pendant l'examen de sa modification. Un VIN déjà soumis
  ou publié ailleurs est refusé par la base (index unique `vehicles_published_vin_key`).
- Modification d'une annonce publiée : copie de la version approuvée (champs, caractéristiques,
  photos) dans un nouveau brouillon. Retrait du catalogue et remise par le vendeur.
- Modération (`/admin/annonces`, `/admin/annonces/<version>`) : file des versions soumises, les
  plus anciennes d'abord, nature (nouvelle ou modification) et identifiant partagé signalé ; fiche
  qui compare la version soumise à la version publiée, champ par champ (« modifié » écrit, pas
  seulement coloré), photos et rapports des deux versions. Décisions : approuver (devient la
  version publique ; une annonce retirée par son vendeur le reste), demander des corrections
  (nouveau brouillon à partir de la version soumise), refuser (une première version est archivée,
  une modification refusée laisse la version publiée). Chaque décision : historique, audit,
  e-mail au vendeur en file (français ou anglais selon son compte).
- Écran vendeur `/vendeur/annonces/<référence>` : état de publication, dernière décision et son
  motif, médias, soumission avec confirmation, modification, retrait. Chaque annonce de la liste
  mène à cet écran.
- Fichiers : les photos et rapports de la version approuvée d'une annonce publique (catégorie
  ouverte, vendeur actif) sont lisibles par tous ; tout le reste suit les droits existants.

**Lot 12 — changements** (`src/modules/catalog/public-catalog.ts`, `src/app/(public)/vehicules/`)

- Photos sur les cartes et galerie sur la fiche (sans script) ; rapport d'inspection affiché
  seulement s'il existe (CLI-04) ; sinon le dessin de la catégorie, comme avant.
- Filtres : année (de, à), prix dans une devise choisie (deux devises ne sont jamais comparées),
  ville, disponibilité, et les champs à liste de la catégorie marqués filtrables, chacun avec le
  nombre d'annonces de chaque choix (compté sur les autres filtres). Tout passe par l'adresse
  (formulaire GET) ; une valeur inconnue est ignorée.
- Référencement : titre, description et image de partage par fiche ; adresse canonique.
  `SEARCH_INDEXING` (`closed` par défaut, ou `open`) : fermé, toutes les pages portent `noindex`
  et `robots.txt` interdit tout ; ouvert, `robots.txt` exclut les espaces privés, la connexion, la
  récupération d'accès, l'inscription par lien, `/composants` et `/api`, et `sitemap.xml` liste
  les pages publiques et les fiches. Ces chemins reçoivent aussi `X-Robots-Tag: noindex` dans tous
  les cas.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 ; 854 tests réussis, 52 fichiers |
| Nouveaux tests | 19 pour les annonces et la modération, 3 pour la lecture des filtres, 1 pour le réglage d'indexation |
| Garde « déjà examinée » retirée exprès dans `decideListingRevision` | Aucun test n'échoue : la base refuse déjà une seconde décision (statut final figé, une seule décision par version). Garde remise : elle donne un message clair au lieu d'une erreur de base |
| Après les corrections ci-dessous | Typecheck, lint et build réussis |

**Vu dans le navigateur de l'application (Chromium), le 2 décembre 2026**, sur le build de
production (`next start`, `TRUSTED_PROXY_HOPS=0`) et `marketplace_dev`, avec le vendeur de test
« Garage Lot Neuf SARL » et l'administrateur de test. La photo a été créée par la page et posée
dans le champ de fichier, faute de sélecteur de fichiers, puis envoyée par le vrai formulaire.

| Parcours | Constat |
|----------|---------|
| `robots.txt` | `Disallow: /` (indexation fermée) |
| Catalogue, catégorie voiture | Filtres année, prix, ville, disponibilité, carrosserie, énergie, transmission, avec compteurs |
| Prix ≤ 1 000 000 DJF ; année ≥ 2030 ; option inconnue | 1 résultat (la moto à 280 000 DJF) ; 0 ; option ignorée |
| Soumission d'un brouillon incomplet | « L’annonce est incomplète. » ; liste de ce qui manque, photo comprise |
| Ajout d'une photo, puis du socle | Photo affichée, marquée « Photo du catalogue » ; « socle complet » |
| Soumission | Confirmation ; « En examen », plus modifiable |
| File de modération | L'annonce, « Nouvelle annonce » |
| Corrections demandées sans texte | Refus près du champ |
| Approbation | Confirmation ; « Décidée : Approuvée par Admin Test » ; file vide |
| Fiche publique sans session | Photo servie (200, `public, max-age=300`), sur la carte et la fiche ; description et image de partage ; `noindex` |
| Retrait puis remise au catalogue | Fiche introuvable et absente du catalogue, puis de retour |
| Modification de l'annonce publiée | Brouillon avec la photo copiée ; la version publique reste en ligne |
| Bascule en anglais | Aucun texte français restant sur l'écran vendeur |

**Défauts trouvés au navigateur et corrigés le jour même** (vérifiés après reconstruction) : le
badge « Photo du catalogue » occupait toute la largeur ; le refus « annonce incomplète » restait
affiché après que le brouillon a été complété ; le titre « Brouillon d’annonce » restait pendant
l'examen et après publication (désormais « Mon annonce »).

**Limites**

- Une page introuvable répond avec le code 200, et non 404, parce que la page d'attente racine
  (`loading.tsx`) commence l'envoi avant la réponse ; le contenu est bien celui de la page
  introuvable. Antérieur à ces lots ; à revoir avec l'ouverture de l'indexation.
- Les fichiers servis par `/api/files` reçoivent la politique de contenu de l'API
  (`next.config.ts`) au lieu de `sandbox` posé par la route. Le risque est faible (seuls JPEG, PNG,
  WebP et PDF sont acceptés, reconnus à leurs octets) ; antérieur ; à harmoniser.
- Images servies telles quelles, sans redimensionnement ni optimiseur ; pas d'antivirus.
- Stockage de production non choisi (CT-04) ; e-mails non envoyés (CT-03).
- Le délai estimatif de la fiche n'est pas affiché : aucune donnée ne le fixe.
- Le lien canonique et l'image de partage utilisent `APP_URL` (`http://localhost:3000` en local).
- L'annonce de test « Yamaha Ténéré 700 » (`VEH-Y8XRD66Z`) est publiée dans `marketplace_dev`, avec
  une modification ouverte.

**Prochaine étape** : lot 13, compte client, demandes et devis (BD-04 et BD-11 pour un total
définitif).

### 2 décembre 2026 — Prompts 09 et 10, dossier vendeur et référentiels

**Décisions du porteur, prises le 2 décembre 2026** (détail dans `business-decisions.md`) :
PR-04 (champs du dossier, coordonnées de reversement comprises) ; BD-07 (pièces obligatoires :
registre du commerce et pièce d'identité du représentant) ; PR-03 (les six catégories ouvrent) ;
BD-08 en partie (socle commun obligatoire, champs de catégorie facultatifs ; règle de modération
toujours ouverte).

**Lot 09 — changements**

- Dossier (`src/modules/admissions/dossier.ts`) atteint par la session restreinte de sa candidature
  ou par le compte vendeur de sa société, jamais par l'adresse. Étape 1 : création de l'accès
  (nom, mot de passe), pour reprendre plus tard en se connectant. Brouillon enregistré en base ;
  formats vérifiés à l'enregistrement, complétude à la soumission.
- Coordonnées de reversement en versions : un changement crée une version, la précédente passe à
  `REPLACED` ; chaque changement laisse une trace d'audit sans les coordonnées.
- Pièces : type reconnu par les premiers octets (PDF, JPEG, PNG), 10 Mo au plus, stockage privé ;
  un retrait garde la ligne et le fichier. Lecture du fichier par un administrateur seulement.
- Soumission : statut « En attente de validation », phrase exacte du cahier, e-mail et notification
  des administrateurs en file. Validation finale (`dossier-review.ts`) : activer (une seule fois,
  valide aussi les coordonnées de reversement), demander des corrections (le dossier se rouvre,
  garde son contenu), refuser ; chaque décision écrite dans l'historique et l'audit, e-mail en file.
- Écrans : `/inscription-vendeur/dossier` et `/vendeur/dossier` (même vue), `/admin/vendeurs` et
  `/admin/vendeurs/<id>`. Limite des actions serveur portée à 11 Mo pour les pièces.
- Base : migrations `20261202140000_seller_dossier` (2 tables, 1 type) et
  `20261202140100_seller_dossier_rules` (pièce figée, retrait définitif, jamais supprimée).

**Lot 10 — changements**

- Référentiel du lancement (`src/modules/catalog/launch-referential.ts`) : six catégories, 18
  champs, tous facultatifs ; installé par `pnpm referential:load` sur toute base (crée ce qui
  manque, ne modifie rien). Les données fictives l'utilisent désormais au lieu de leur propre copie.
- Formulaire d'annonce (`listing-drafts.ts`) : brouillon d'un véhicule par un vendeur actif ;
  chaque valeur vérifiée côté serveur (année, prix exact dans l'unité de sa devise, VIN de 17
  caractères pour les catégories qui en ont un, numéro de série pour les engins, type et unité de
  chaque champ). Changement de catégorie : les champs qui ne s'appliquent plus sont nommés et non
  conservés. Même véhicule deux fois chez un vendeur : refusé ; chez un autre vendeur : signalé
  (PR-12 ouverte). Ce qui manque au socle est listé ; la soumission est le lot 11.
- Administration `/admin/referentiels` : fermer ou rouvrir une catégorie, retirer ou remettre un
  champ ; rien n'est supprimé, les valeurs déjà saisies restent lisibles.
- Écrans vendeur : « Nouvelle annonce », `/vendeur/annonces/nouvelle` et
  `/vendeur/annonces/<référence>`.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 après correction ci-dessous |
| Tests | 831 réussis, 50 fichiers (dont 20 pour le dossier, 13 pour les annonces) |
| Garde « une seule activation » retirée exprès | Le test des deux décisions simultanées échoue ; garde remise |
| Premier `pnpm check` | Échec d'un test : la migration générée avait des fins de ligne Windows. Convertie en LF ; son empreinte a été mise à jour dans `marketplace_dev`, où elle venait d'être appliquée ; `pnpm db:status` : à jour |
| `pnpm db:deploy` puis `pnpm referential:load` sur `marketplace_dev` | 2 migrations appliquées ; « 6 catégories, 18 champs » |

**Vu dans le navigateur de l'application (Chromium), le 2 décembre 2026**, sur le build de
production (`next start`, `TRUSTED_PROXY_HOPS=0`) et `marketplace_dev`, avec le vendeur fictif,
l'administrateur de test et un parcours complet sur une candidature de test « Garage Lot Neuf
SARL ». Le lien et le code ont été lus dans la file d'événements par un outil local temporaire
(aucun fournisseur d'e-mails), supprimé ensuite. Les pièces ont été jointes au champ de fichier
par la page, faute de sélecteur de fichiers dans ce navigateur, puis envoyées par le vrai
formulaire.

| Parcours | Constat |
|----------|---------|
| Annonce : année 1800, VIN « ABC123 », prix « 1500,50 » DJF | Trois erreurs près de leurs champs ; saisie conservée |
| Annonce corrigée puis enregistrée | Brouillon créé, socle complet, renvoi au lot 11 pour la soumission |
| Changement de catégorie (voiture vers moto) | Avant l'enregistrement : « Portes » annoncé comme non conservé ; champs de la moto seuls |
| Candidature, acceptation par l'administrateur | Invitation « Envoyée », valable jusqu'au 5 décembre 11:53 (72 h, CT-07) |
| Lien : mauvaise adresse, puis bonne adresse | Refus près du champ ; code « valable 10 minutes » |
| Code faux, puis juste | « Essais restants : 4 » ; puis page du dossier |
| Accès, dossier, catégorie, reversement | Accès créé ; brouillon enregistré ; seules les deux pièces manquent |
| Pièce HTML nommée `.pdf` | « Formats acceptés : PDF, JPEG ou PNG. » |
| Registre (PDF) et identité (PNG) | Ajoutées ; « Votre dossier est complet » |
| Soumission | Confirmation (focus sur « Annuler ») ; état « En attente de validation » et phrase du cahier ; champs verrouillés |
| Fiche administrateur | Société, compte, catégorie, coordonnées « À valider », deux pièces ; le PDF s'ouvre (`private, no-store`) |
| Activation | Confirmation ; « Compte actif », coordonnées « Validées », historique complet, e-mail en file |
| Référentiels | Six catégories ; « Portes » retiré puis remis |
| Vendeur activé | « Nouvelle annonce » disponible ; sa propre pièce : 404 |

**Défauts trouvés au navigateur et corrigés le jour même** (vérifiés après reconstruction, sauf
le dernier, un texte) : le message après changement de catégorie nommait le champ par son code
(`doors`) ; l'avertissement des champs non conservés restait affiché après l'enregistrement ; le
titre masqué du bloc de complétude disait « il manque » même quand rien ne manquait ; le message
« Brouillon enregistré » restait affiché après la soumission du dossier ; l'introduction de la page
du dossier ne changeait pas une fois le dossier soumis, et son texte de lecture seule parlait
d'examen même pour un compte actif. `pnpm check` relancé ensuite : 831 tests réussis, build réussi.

**Limites**

- Le tableau de bord du vendeur actif indique « Modifier mon dossier : Autorisé » (matrice du lot
  04), alors que le dossier ne se modifie plus après la soumission : les changements après
  activation (coordonnées de reversement comprises) sont prévus au lot 23. À harmoniser.
- Le clic sur le nom d'une société dans la liste des dossiers, en largeur réduite où le tableau
  défile, n'a pas ouvert la fiche lors de l'essai ; l'adresse directe fonctionne. À revoir.
- Stockage de production non choisi (CT-04) : les pièces vont dans le dossier local privé.
- Pas d'antivirus sur les pièces ; le contrôle porte sur le type réel et la taille.
- Un changement de coordonnées de reversement après activation (lot 23) n'a pas encore d'écran.
- Marques et modèles restent du texte libre : pas de référentiel de marques à ce stade.
- Les filtres publics par champ de catégorie restent à faire (reste du lot 12).
- Les devises proposées sont celles de la table `currencies` ; BD-11 (devise de règlement) reste
  ouverte.

**Prochaine étape** : vérifier ces parcours au navigateur, puis le lot 11 (photos, soumission et
modération des annonces), qui attend la règle de modération (PR-02, BD-08).

### 2 décembre 2026 — Prompts 07 et 08, invitation et code de vérification

**Décision CT-07** : demandée au porteur le 2 décembre 2026, sans réponse (« pas de préférence »).
Aucune valeur n'est donc écrite. Les quatre paramètres (durée du lien en heures, durée du code en
minutes, essais par code, secondes entre deux codes) se lisent dans `platform_settings` ; tant que
l'un manque, l'acceptation, l'invitation et le code sont refusés avec un message, et la fiche de la
candidature le dit. Ils s'enregistrent par `pnpm settings:onboarding <h> <min> <essais> <s>`
(bornes techniques contre les fautes de frappe : 1-720 h, 1-60 min, 1-10 essais, 0-3600 s), avec
une trace d'audit. L'écran de réglage est le lot 23.

**Changements**

- Lot 07 (`src/modules/admissions/invitations.ts`) : premier accord (`ACCEPTED`, auteur et date),
  qui crée une invitation et la place en file d'envoi ; aucune société ni compte vendeur n'est
  créé. Nouveau lien (révoque le précédent et son code ; possible tant que le dossier n'est pas
  soumis) ; révocation. Le jeton n'est jamais stocké : son empreinte en base, et une copie chiffrée
  (AES-GCM, liée à l'invitation) dans l'événement, que le gestionnaire déchiffre au moment de
  l'envoi. Un lien révoqué avant son envoi n'est pas envoyé.
- Page du lien `/inscription-vendeur/<jeton>` : un lien inconnu, expiré, révoqué ou déjà utilisé
  affiche la même page, avec la démarche pour en obtenir un nouveau. Adresse et référent non
  transmis (`noindex`, `no-referrer`).
- Lot 08 : ressaisie de l'adresse de la demande (une autre est refusée), puis code à six chiffres
  envoyé à cette adresse. Empreinte HMAC du code avec la clé du serveur ; copie chiffrée dans
  l'événement seulement. Délai entre deux codes ; un nouveau code invalide l'ancien ; essais
  comptés et plafonnés ; expiration. Essais limités par adresse réseau et par lien.
- Code juste : consommé dans l'écriture même qui vérifie qu'il est encore valable, lien utilisé,
  société créée au statut « Inscription en cours » si elle n'existe pas, session restreinte ouverte
  (cookie `inscription`, propre à elle). Ni l'OTP ni le lien n'activent un vendeur.
- Page `/inscription-vendeur/dossier` : la candidature vient de la session, jamais de l'adresse ;
  le formulaire complet est le lot 09. « Quitter » ferme la session en base.
- Reprise après expiration de la session : l'administrateur envoie un nouveau lien ; la société et
  le brouillon sont conservés (testé).
- Administration : « Accepter et envoyer l'invitation », « Envoyer un nouveau lien », « Révoquer le
  lien en cours », chacun avec confirmation ; liste des invitations et état de l'inscription.

**Fichiers concernés** : `src/modules/admissions/` (`invitations.ts`, `onboarding-settings.ts`
nouveaux ; `events.ts`, `review.ts`, `index.ts`), `src/modules/identity/` (`sessions.ts`,
`settings.ts`, `index.ts`), `src/modules/event-handlers.ts`, `src/core/security/tokens.ts`,
`src/core/errors/app-error.ts`, `src/app/_auth/session.ts`, `src/app/(public)/inscription-vendeur/`
(nouveau), `src/app/admin/candidatures/[id]/`, les dictionnaires, `server-messages.ts`,
`scripts/set-onboarding-settings.ts`, `package.json` (script `settings:onboarding`),
`tests/integration/admissions/invitations.test.ts` (nouveau), `tests/unit/server-messages.test.ts`.
Aucune migration : les tables existaient depuis le lot 03. Aucune dépendance ajoutée.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| Tests (`pnpm check`) | 790 réussis, 48 fichiers (23 nouveaux pour ces lots) |
| `pnpm typecheck`, `pnpm lint`, `pnpm build` | Réussis ; routes `/inscription-vendeur/[token]` et `/inscription-vendeur/dossier` |
| Gardes « code encore valable » et « lien encore actif » retirées exprès | Le test des deux vérifications simultanées échoue (deux sessions) ; gardes remises |
| Paramètres CT-07 absents | Acceptation refusée, candidature et invitations inchangées |

Le premier `pnpm check` a échoué à cause d'un outil local temporaire (lecture du lien en file pour
un essai au navigateur), compilé par le build ; l'outil a été supprimé, puis typecheck et build
relancés avec succès.

**Limites**

- **Non vu dans le navigateur** : la vérification au navigateur a été interrompue pour valider le
  travail. Les parcours sont couverts par les tests d'intégration seulement.
- Désactivé tant que CT-07 n'est pas fixée ; aucun e-mail ne part tant que CT-03 est ouvert (le
  lien et le code ne peuvent donc pas encore atteindre un candidat réel).
- La copie chiffrée du jeton ou du code reste dans l'événement après l'envoi ; elle ne se lit
  qu'avec la clé du serveur.
- La session restreinte dure au plus 8 heures et se ferme après 60 minutes d'inactivité (réglages
  techniques de `identity/settings.ts`, pas CT-07).

**Prochaine étape** : fixer CT-07 (`pnpm settings:onboarding`), vérifier le parcours au navigateur,
puis le lot 09 (dossier complet et validation finale).

### 2 décembre 2026 — Prompt 06, candidature publique des vendeurs

Le formulaire public et ses contrôles existaient depuis le 26 novembre (VEN-01 à VEN-03). Ce
travail ajoute ce qui manquait : VEN-04 (accusé, notification) et VEN-05 (examen par
l'administration).

**Changements**

- Dépôt d'une demande : la candidature, son premier état dans l'historique et l'événement
  `admissions.application.received` sont écrits dans une seule transaction. La langue de la page
  est gardée sur la candidature pour les e-mails. Deux envois simultanés de la même adresse : le
  second ne crée rien et reçoit la même réponse.
- Après validation, le gestionnaire de l'événement notifie chaque administrateur actif (une seule
  notification par candidature, même si l'événement est rejoué), puis envoie l'accusé de réception
  avec la phrase exacte du cahier, en français ou en anglais.
- Examen par l'administration (`src/modules/admissions/review.ts`) : liste avec recherche (société,
  e-mail, téléphone), filtre par état et compteurs, pagination ; fiche complète ; notes internes
  (moyen de contact, texte, auteur, date) ; passage en vérification ; demande de compléments et
  refus, chacun avec un texte envoyé au candidat. Chaque action vérifie l'administrateur et son
  second facteur, n'agit que si l'état est celui que l'administrateur a vu, écrit l'historique et
  l'audit, et place l'e-mail en file.
- Écrans : `/admin/candidatures` et `/admin/candidatures/<id>` ; entrée « Candidatures » du menu
  ouverte ; liens depuis la vue d'ensemble. Le refus demande une confirmation. La fiche montre
  l'état de chaque e-mail (en file, envoyé, échec) avec la dernière erreur.
- Le worker lit maintenant ses gestionnaires par `buildEventHandlers()`.

**Fichiers concernés**

- Base : `prisma/schema.prisma`, `prisma/migrations/20261202120000_seller_application_notes/`,
  `prisma/migrations/20261202120100_seller_application_rules/`
- Module : `src/modules/admissions/` (`events.ts` et `review.ts` nouveaux,
  `seller-applications.ts`, `index.ts`), `src/modules/event-handlers.ts`
- Écrans : `src/app/admin/candidatures/` (nouveau), `src/app/admin/page.tsx`,
  `src/app/_ui/account-shell.tsx`, `src/app/(public)/devenir-vendeur/actions.ts`, les deux
  dictionnaires, `src/app/_i18n/server-messages.ts`
- Script : `scripts/outbox-worker.ts`
- Tests : `tests/integration/admissions/application-review.test.ts`,
  `tests/integration/schema/application-review.test.ts` (nouveaux),
  `tests/integration/schema/simple-rules.test.ts`, `tests/unit/server-messages.test.ts`
- Documents : `data-dictionary.md`, `architecture.md` (section 4), ce fichier

Aucune dépendance ajoutée.

**Migrations**

| Migration | Contenu |
|-----------|---------|
| `20261202120000_seller_application_notes` | Générée par `prisma migrate diff` : 1 type, 1 table, 1 colonne `locale` sur `seller_applications`, 1 index, 2 clés étrangères |
| `20261202120100_seller_application_rules` | Écrite à la main : 2 contraintes `CHECK`, 2 déclencheurs (note permanente, décision finale) qui réutilisent les fonctions du lot 03 |

Additives : aucune ligne créée, modifiée ou supprimée. Appliquées à `marketplace_test` par les
tests, puis à `marketplace_dev` par `pnpm db:deploy`.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 |
| Tests, dans `pnpm check` | 767 réussis, 47 fichiers (31 nouveaux) |
| Condition « état vu par l'administrateur » retirée exprès | Le test des deux administrateurs simultanés échoue ; condition remise |
| Deux administrateurs agissent en même temps sur la même candidature | Une action passe, l'autre reçoit un conflit ; une seule transition, un seul e-mail en file |
| Note interne marquée, puis demande de compléments et refus | Trois e-mails produits ; la note n'apparaît dans aucun, ni dans aucun événement |
| Gestionnaire de l'accusé rejoué deux fois | Une seule notification d'administrateur |
| `pnpm worker --once` sur `marketplace_dev` | 2 événements retentés : « L’envoi d’e-mails n’est pas configuré. » ; candidature intacte |

Vu dans le navigateur de l'application (Chromium), sur le build de production (`next start`,
`TRUSTED_PROXY_HOPS=0`) et `marketplace_dev`, avec un administrateur de test créé par
`pnpm admin:create` et sa double authentification configurée :

| Parcours | Constat |
|----------|---------|
| Liste des candidatures | 4 candidatures, compteurs par état ; recherche « lot6 » : 1 résultat |
| Fiche | Demande, langue, accusé « En file d’envoi », historique « Demande reçue · depuis le site » |
| Note vide | « Choisissez le moyen de contact. » et « La note est vide. » près des champs |
| Note enregistrée | Affichée avec moyen, auteur et date ; formulaire vidé |
| Passer en vérification | État « En vérification » ; historique avec l'auteur ; actions restantes : compléments, refus |
| Refus | Confirmation, focus sur « Annuler » ; puis état « Refusée », motif et auteur affichés, plus aucune action, e-mail « Refus » en file |
| Après `pnpm worker --once` | Chaque e-mail : « 1 tentative(s) · Dernière erreur : L’envoi d’e-mails n’est pas configuré. » |

**Limites**

- Aucun e-mail ne part : aucun fournisseur n'est choisi (CT-03). Les événements sont retentés puis
  marqués `FAILED` ; rien ne permet encore de relancer un événement `FAILED` (lot 21).
- Le journal des e-mails envoyés (exigé par NOT-03) reste à faire, au lot 07 ou 21 ; la fiche lit
  l'état des événements.
- Les notifications des administrateurs sont écrites mais pas encore affichées : le centre de
  notifications est le lot 21.
- Un e-mail peut partir deux fois si le worker s'arrête entre l'envoi et l'enregistrement de la
  réussite (livraison « au moins une fois »).
- Le serveur `next dev` lancé avant ces migrations garde l'ancien client Prisma : le dépôt d'une
  demande y échoue tant qu'il n'est pas redémarré. Le build de production, lui, fonctionne.
- Le refus demande sa confirmation avant de vérifier que le motif est rempli : un refus sans motif
  est refusé par le serveur après la confirmation.
- Base de développement : l'administrateur de test `admin-test@example.test` existe ; son mot de
  passe et la clé de son application d'authentification sont dans le `.env` local
  (`LOCAL_TEST_ADMIN_*`). La candidature fictive « Garage Lot Six SARL » est refusée, avec une note.

**Prochaine étape**

Lot 07, acceptation et invitation par e-mail. Il demande CT-07 (durée de validité du lien et du
code) ; sans CT-03, l'invitation pourra être créée et testée mais pas envoyée.

### 2 décembre 2026 — Prompt 05, suite : messages, langue du compte, formulaires à étapes, politique de contenu

**Changements**

- Messages du serveur en anglais : les modules écrivent toujours en français (langue par défaut) ;
  la traduction se fait à l'affichage, la phrase française servant de clé
  (`src/app/_i18n/server-messages.ts`, appelée par `toFormError(error, locale)`). Les messages à
  nombre ou à devise ont un modèle. Les messages de confirmation des actions de connexion et de
  sécurité sont passés dans les dictionnaires.
- Langue du compte : `users.locale` est renseignée à la connexion quand le navigateur a choisi une
  langue, et par le sélecteur de langue d'un compte connecté. Un navigateur qui n'a rien choisi
  reprend la langue du compte. Un administrateur ne change rien à son compte avant le second
  facteur. Nouvelle règle de base `users_locale_check` (`fr` ou `en`).
- E-mail de réinitialisation dans la langue du compte (français par défaut).
- UI-06 : composant `StepForm` (étapes numérotées avec leur état écrit, contrôle de chaque étape,
  erreurs près des champs, focus sur le premier champ fautif puis sur le titre de l'étape suivante,
  retour à l'étape du premier champ refusé par le serveur) ; brouillon conservé sur l'appareil
  sept jours, jamais les mots de passe ni les champs déclarés sensibles, proposé à la visite
  suivante (« Reprendre le brouillon » ou « Effacer le brouillon »), effacé après l'envoi ;
  `ConfirmDialog` (fenêtre modale native, focus de départ sur « Annuler »). Le brouillon du dossier
  vendeur, qui doit suivre son propriétaire d'un appareil à l'autre, sera tenu en base au lot 09.
- Politique de contenu : jeton par requête posé par `src/proxy.ts` ; plus de script ni de style en
  ligne en production. Les quatre styles en ligne des pages sont devenus des classes
  (`glow-*` dans `globals.css`). Les routes `/api` gardent une politique fixe sans rien en ligne.
- Page de démonstration `/composants` (boutons, statuts, messages, états vide et chargement,
  formulaire à étapes avec confirmation), absente en production.

**Fichiers concernés**

- Base : `prisma/migrations/20261202100000_user_locale_rule/`
- Socle : `src/core/security/content-security-policy.ts` (nouveau), `src/proxy.ts`, `next.config.ts`
- Module : `src/modules/identity/locale.ts` (nouveau), `sign-in.ts`, `passwords.ts`, `index.ts`
- Écrans : `src/app/_i18n/server-messages.ts` (nouveau), `src/app/_i18n/locale.ts`,
  `src/app/_i18n/actions.ts`, les deux dictionnaires, `src/app/_auth/actions.ts`,
  `src/app/_auth/form-state.ts`, `src/app/_ui/step-form.tsx`, `confirm-dialog.tsx`,
  `form-draft.ts` (nouveaux), `src/app/(public)/composants/` (nouveau), `globals.css`,
  `vehicle-card.tsx`, `auth-shell.tsx`, `(public)/page.tsx`, `(public)/devenir-vendeur/`
- Tests : `tests/unit/server-messages.test.ts`, `tests/unit/content-security-policy.test.ts`,
  `tests/unit/form-draft.test.ts`, `tests/integration/identity/account-locale.test.ts` (nouveaux),
  `tests/integration/schema/simple-rules.test.ts`
- Documents : `architecture.md` (section 7), `permissions.md`, `data-dictionary.md`, ce fichier

Aucune dépendance ajoutée.

**Migration**

| Migration | Contenu |
|-----------|---------|
| `20261202100000_user_locale_rule` | Écrite à la main : 1 contrainte `CHECK`. Additive ; aucune ligne créée, modifiée ou supprimée (la colonne était vide partout) |

Appliquée à `marketplace_test` par les tests, puis à `marketplace_dev` par `pnpm db:deploy` ;
`pnpm db:status` : « Database schema is up to date! ».

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Code de sortie 0 |
| Tests, dans `pnpm check` | 736 réussis, 45 fichiers (698 avant ce travail, 38 nouveaux) |
| Build | 20 routes, toutes rendues à la demande (ƒ), ce que le jeton exige |
| Traduction retirée exprès (`Ce code n’est pas valable.`) | Le test de couverture échoue et nomme la phrase et son fichier ; traduction remise |
| Test « suit le sélecteur de langue » | Échouait d'abord : en SQL, `NULL <> 'en'` n'est pas vrai, la langue d'un compte vide n'était jamais écrite. Corrigé |
| Production (`next start`, `TRUSTED_PROXY_HOPS=0`) : en-têtes | Pages : jeton, sans `unsafe-inline` ni `unsafe-eval` ; `/api/health` : politique fixe |
| Production, navigateur : accueil, catalogue, « Devenir vendeur » | Aucun message en console ; 14 scripts sur 14 portent le jeton ; envoi du formulaire vide : erreurs affichées, aucune violation de la politique |
| Production : `/composants` | Page « introuvable » (noindex) au lieu de la démonstration |

Vu dans le navigateur de l'application (Chromium), en développement :

| Parcours | Constat |
|----------|---------|
| Formulaire à étapes, étape vide | Erreur sous le champ, focus sur le champ |
| Entrée au clavier, étape suivante | Le titre de l'étape prend le focus ; l'étape porte `aria-current` et son état écrit |
| Rechargement de la page | « Reprendre le brouillon » proposé avec sa date en heure de Djibouti ; valeurs reprises |
| Champ sensible saisi | Absent du brouillon enregistré |
| Envoi | Confirmation, focus sur « Annuler » ; refus du serveur affiché près du champ de la dernière étape ; second envoi réussi, brouillon effacé |
| Connexion en anglais | « Some information is not valid. », « The e-mail address is required. », « Incorrect e-mail address or password. » |
| `/composants` en 768 et 375 px | Aucun défilement horizontal |

**Limites**

- Parcours complet au clavier de toutes les pages : non fait ; seuls le formulaire à étapes, la
  confirmation et la connexion l'ont été.
- Un seul navigateur (Chromium). Aucun lecteur d'écran essayé.
- Une page introuvable dans une section qui a un écran de chargement répond avec le statut 200
  (comportement de Next.js en flux) ; le contenu est bien la page « introuvable », non indexée.
  Déjà le cas avant ce travail.
- Un message du serveur sans traduction s'afficherait en français ; le test de couverture
  l'empêche pour les phrases écrites dans les sources, pas pour un message venant d'ailleurs.
- La redirection d'un visiteur sans session vers la connexion est couverte par les tests unitaires
  du proxy ; elle n'a pas été rejouée sur le build de production.

**Prochaine étape**

Faire confirmer par le porteur les choix techniques du lot 05 (langue par cookie, aucune
bibliothèque de composants, police du système, signe de la marque, dessins à la place des photos),
puis clore le lot 05 par un parcours au clavier de toutes les pages. Ensuite : reste du lot 06
(accusé de réception, administration des candidatures).

### 22 novembre 2026 — Prompt 04, authentification et contrôle des accès

**Décisions du porteur, prises le 22 novembre 2026**

| Décision | Réponse |
|----------|---------|
| CT-05, connexion | Adresse e-mail et mot de passe ; sessions tenues en base |
| PR-09, accès renforcé de l'administration | Application d'authentification (TOTP) obligatoire, avec codes de secours |
| PR-11, un compte et un rôle | Confirmée : un compte a un seul rôle, qui ne change pas |
| BD-07, accès après suspension (partie accès seulement) | Un vendeur suspendu ou refusé garde une lecture seule de son dossier, de ses ventes passées, de ses reversements et de ses documents |

**Changements**

- Connexion par e-mail et mot de passe, déconnexion, « fermer les autres sessions », changement de
  mot de passe. Le mot de passe est stocké sous forme d'empreinte scrypt ; la session est un jeton
  aléatoire dont la base ne garde que l'empreinte.
- Récupération d'accès par lien à usage unique, valable 30 minutes. Elle est écrite et testée,
  mais aucun message ne part : aucun fournisseur d'e-mails n'est choisi (CT-03). L'écran le dit.
- Double authentification obligatoire pour les administrateurs : application d'authentification,
  dix codes de secours, secret chiffré en base. Avant ce second facteur, une session
  d'administrateur n'a accès à rien et ne peut rien changer au compte.
- Création du premier administrateur par `pnpm admin:create`, depuis le serveur. Aucun
  administrateur ni mot de passe par défaut.
- Matrice des droits appliquée sur le serveur : rôle, propriétaire, état du compte. Un vendeur en
  attente n'a que son dossier ; un vendeur suspendu ne peut plus publier ni vendre et garde une
  lecture seule. Détail dans `docs/permissions.md`.
- Fichiers privés : route `GET /api/files/<identifiant>`, dont les droits découlent de la ligne
  qui référence le fichier. Le fichier d'un autre reçoit la même réponse qu'un fichier absent.
- Session restreinte de l'inscription vendeur, séparée de la session de compte : deux lecteurs,
  deux cookies, aucun passage de l'une à l'autre. Elle sera ouverte par le code du lot 08.
- Essais répétés limités (connexion, récupération, code, mot de passe actuel), comptés en base
  avant d'être vérifiés. Sonde de santé protégée d'un appel en boucle : une réponse de la base
  sert tous les appelants pendant deux secondes.
- Traces d'audit : création d'administrateur, changement et redéfinition de mot de passe,
  activation du second facteur, chaque session d'administrateur validée, usage d'un code de secours.
- Écrans : connexion, vérification du code, configuration de l'application, mot de passe oublié,
  réinitialisation, sécurité du compte, et une page d'accueil vide par espace (`/compte`,
  `/vendeur`, `/admin`). Leur mise en forme est provisoire : le système visuel est le lot 05.
- Données fictives : `pnpm db:seed` peut donner un mot de passe, choisi localement, au client et
  au vendeur fictifs. Jamais à l'administrateur fictif.

**Fichiers concernés**

- Base : `prisma/schema.prisma`, `prisma/migrations/20261119120000_authentication/`,
  `prisma/migrations/20261119120100_authentication_rules/`, `prisma/seed.ts`,
  `prisma/seed/demo-data.ts`
- Socle : `src/core/security/` (empreinte de mot de passe, jetons, TOTP, chiffrement du secret,
  compteurs d'essais, adresse de l'appelant), `src/core/audit/audit-log.ts`,
  `src/core/services/health-probe.ts`, `src/core/config/env.ts`, `src/core/errors/app-error.ts`,
  `src/core/mail/mail-transport.ts`
- Module : `src/modules/identity/` (appelant, droits, sessions, connexion, mots de passe, second
  facteur, administrateurs, accès aux fichiers)
- Écrans et routes : `src/app/_auth/`, `src/app/_ui/`, `src/app/connexion/`,
  `src/app/mot-de-passe-oublie/`, `src/app/reinitialisation/`, `src/app/securite/`,
  `src/app/compte/`, `src/app/vendeur/`, `src/app/admin/`, `src/app/api/files/`,
  `src/app/api/health/route.ts`, `src/proxy.ts`
- Scripts : `scripts/create-admin.ts`, `package.json` (script `admin:create`)
- Tests : `tests/unit/` (3 nouveaux fichiers, 2 complétés), `tests/integration/identity/` (5
  fichiers et leurs aides), `tests/integration/schema/authentication.test.ts`,
  `tests/integration/schema/simple-rules.test.ts`, `tests/integration/health.test.ts`,
  `tests/integration/seed.test.ts`
- Configuration : `.env.example` (`APP_URL`, `AUTH_ENCRYPTION_KEY`, `TRUSTED_PROXY_HOPS`,
  `SEED_DEMO_PASSWORD`)
- Documents : `docs/permissions.md` (nouveau), `docs/architecture.md`, `docs/data-dictionary.md`,
  `docs/data-model.md`, `docs/business-decisions.md`, `docs/requirements.md`, `README.md`, ce
  fichier

Aucune dépendance n'a été ajoutée : tout repose sur le module `crypto` de Node.

**Migrations**

| Migration | Contenu |
|-----------|---------|
| `20261119120000_authentication` | Générée depuis le schéma Prisma : 1 type, 6 tables (`user_credentials`, `sessions`, `password_reset_tokens`, `user_second_factors`, `user_recovery_codes`, `rate_limit_counters`), 6 clés étrangères |
| `20261119120100_authentication_rules` | Écrite à la main : 12 contraintes `CHECK`, 1 index unique partiel, 5 déclencheurs qui réutilisent les fonctions du lot 03 |

Additives : elles ne modifient ni ne suppriment rien de l'existant et ne créent aucune ligne.
Mises au point sur une base jetable, appliquées une seule fois à `marketplace_dev` après les deux
relectures ; appliquées à `marketplace_test` par les tests.

**Vérifications exécutées et résultats réels**

| Vérification | Résultat |
|--------------|----------|
| `pnpm check` (typecheck, lint, tests, build), après toutes les corrections | Code de sortie 0 |
| Tests, dans `pnpm check` | 680 réussis, 39 fichiers : 239 unitaires, 441 d'intégration sur `marketplace_test` |
| `pnpm db:deploy` sur `marketplace_dev` | 2 migrations appliquées ; `pnpm db:status` : « Database schema is up to date! » |
| `prisma migrate diff` entre `marketplace_dev` et le schéma | « This is an empty migration » : aucun écart |
| `pnpm db:seed` sur `marketplace_dev`, deux fois de suite | 6 catégories, 18 attributs, 6 véhicules, 3 comptes, aucun mot de passe (aucun n'était demandé) ; mêmes nombres à la seconde exécution |
| Tests écrits avant le code, exécutés sans lui | Échec pour la bonne raison à chaque tour, dont 14 échecs au dernier tour de corrections ; 0 après |
| Rafale de 12 connexions simultanées avec un mauvais mot de passe | 5 refusées pour mot de passe incorrect, 7 pour trop d'essais, aucune de plus |
| `pnpm admin:create` sans terminal, lancé réellement par un test | Compte créé à partir de trois lignes ; échec bruyant s'il en manque une ; mot de passe jamais affiché |
| Contrôle des documents contre la base | 47 tables et toutes leurs colonnes décrites ; aucun nom inconnu ; toutes les règles du lot citées |
| Recherche de `INSERT`, `DROP`, `TRUNCATE` et `DELETE` dans les deux migrations | Aucun |

Parcours faits dans Chrome, sur le build de production (`next start`) et une base jetable :

| Parcours | Constat |
|----------|---------|
| Client : connexion, mauvais mot de passe, accès à `/admin` | Connexion vers `/compte` ; message d'erreur unique ; `/admin` répond 404 |
| Client : sécurité du compte, mauvais mot de passe actuel | « Le mot de passe actuel est incorrect. » ; l'essai reste compté en base |
| Administrateur créé par `pnpm admin:create`, première connexion | Renvoyé vers la configuration de l'application ; `/securite` y renvoie aussi tant qu'elle n'est pas faite |
| Configuration de l'application, puis déconnexion et reconnexion | Dix codes de secours affichés une fois ; le code est redemandé ; accès à `/admin` après le code |
| Code de secours ; compte désactivé pendant une session | Code accepté une fois ; session perdue à la requête suivante |
| Traces en base après ces parcours | `identity.admin.created`, `identity.second_factor.enabled`, `identity.second_factor.verified` avec la session |
| `/connexion?motif=constructor` | Page normale, sans message |
| Mot de passe oublié | « L'envoi d'e-mails n'est pas configuré. » |
| 150 appels en boucle à `/api/health` | 150 réponses 200, sans cache |

Vus au premier passage seulement, avant les corrections de relecture : le mauvais mot de passe à
la connexion, le 404 du client sur `/admin`, le code de secours et le compte désactivé. Les
autres parcours ont été refaits après les corrections. Ce qui n'a pas été testé : aucun envoi
réel d'e-mail (aucun fournisseur), aucun hébergement réel, aucun navigateur autre que Chrome,
aucun téléphone.

**Relectures indépendantes**

Le code a été relu deux fois par l'agent `code-reviewer`, sans lui donner mes conclusions. Chaque
constat retenu a d'abord été reproduit par un test qui échouait, puis corrigé.

| Constat de la première relecture | Correction |
|----------------------------------|------------|
| Les limites d'essais vérifiaient puis comptaient : une rafale de requêtes simultanées passait toute sous la limite | L'essai est compté d'abord, en une instruction, et rendu s'il réussit |
| Une session d'administrateur sans second facteur pouvait changer le mot de passe et fermer les sessions du vrai administrateur | Refusé tant que le second facteur n'est pas passé |
| L'adresse réseau venait d'un en-tête que l'appelant écrit lui-même | Seule l'entrée ajoutée par nos relais est lue (`TRUSTED_PROXY_HOPS`) ; rien n'est cru par défaut |
| Relever plus tard le coût des empreintes aurait rendu invalides tous les mots de passe | Les paramètres sont lus dans chaque empreinte ; réécriture à la connexion suivante |
| Deux demandes de récupération simultanées provoquaient une erreur 500, qui révélait l'existence du compte ; un lien demandé avant un changement de mot de passe restait utilisable | L'erreur est absorbée ; changer de mot de passe annule les liens en attente |
| Le temps de réponse d'une demande de récupération dépendait de l'existence du compte | Tout ce qui dépend du compte se fait après la réponse |
| `/connexion?motif=constructor` faisait planter la page | Seule une clé réellement prévue est lue |
| La session d'inscription et la session de compte passaient par le même lecteur | Deux lecteurs, deux cookies |
| Durcissements : secret du second facteur déplaçable d'un compte à l'autre ; aucune trace des sessions d'administrateur validées ; mot de passe commun donné au compte administrateur fictif ; fichier servi pouvant s'exécuter comme une page | Secret lié à son compte ; trace d'audit ; l'administrateur fictif n'a plus de mot de passe ; bac à sable sur les fichiers servis |

| Constat de la seconde relecture | Correction |
|---------------------------------|------------|
| Ma correction de la sonde de santé comptait tous les appelants ensemble : n'importe qui pouvait faire refuser la sonde de l'hébergeur | Plus de refus : une réponse de la base sert tous les appelants pendant deux secondes |
| Sans relais déclaré, aucune limite par adresse réseau, sans que rien ne le signale | La production refuse de démarrer sans `TRUSTED_PROXY_HOPS`, même égal à 0 ; limite documentée |
| Adresses IPv6 comptées une par une, alors qu'un appelant en possède des milliards | Comptées par réseau (/64) |
| La réécriture d'une empreinte à la connexion pouvait écraser un mot de passe changé au même instant | Réécriture seulement si l'empreinte vérifiée est encore en place |
| Un échec du nettoyage des compteurs faisait échouer la requête qui le portait | L'échec est journalisé, la requête continue |
| Deux configurations du second facteur lancées au même instant : erreur 500 | Message clair, une seule configuration en attente |

Constats laissés tels quels, parce qu'ils sont le prix d'un choix ou dépendent de l'hébergement :
blocage d'un compte par quelqu'un qui échoue exprès, annulation d'un lien de récupération par un
tiers, coût d'une attaque massive tant que l'adresse réseau est inconnue. Ils sont décrits dans
`docs/permissions.md`, section 10. Les corrections de la seconde relecture n'ont pas été relues
une troisième fois ; elles sont couvertes par des tests.

Défaut trouvé hors relecture, en préparant la vérification dans le navigateur : sans terminal,
`pnpm admin:create` s'arrêtait après la deuxième question avec un code de sortie 0, sans créer le
compte. Corrigé et couvert par un test qui lance réellement le script.

**Critères de sortie du prompt 04**

| Critère | Constat |
|---------|---------|
| Aucune fuite entre propriétaires | Vendeur A contre vendeur B, client A contre client B, accès direct par identifiant, téléchargement privé : testés sur les règles et sur la route des fichiers. Les services métier n'existent pas encore ; chacun devra appeler ces règles et ajouter ses propres tests |
| Suspension effective côté serveur | L'état du compte est relu à chaque requête : un compte désactivé perd sa session à la requête suivante, un vendeur suspendu passe en lecture seule sans se reconnecter. Les deux sont testés ; la perte de session d'un compte désactivé a aussi été vue dans le navigateur |
| Compte en attente limité à son dossier | Un vendeur non actif n'a que son dossier ; ni annonces, ni ventes, ni reversements. Testé sur la matrice |
| Session OTP d'inscription séparée du compte | Type de session distinct, lecteur distinct, aucun droit de vendeur. Le code lui-même arrive au lot 08 |
| Premier administrateur sans mot de passe par défaut | `pnpm admin:create` ; aucun compte ni mot de passe par défaut |
| Changements sensibles protégés et tracés | Mot de passe et second facteur : oui. Adresse e-mail, coordonnées de reversement, suspension : à faire avec les lots 09 et 23 |

**Limites**

- Aucun e-mail ne part : la récupération d'accès ne fonctionne qu'en test tant qu'aucun
  fournisseur n'est choisi (CT-03). L'écran le dit.
- Aucune fonction métier n'utilise encore la matrice des droits, hors téléchargement de fichiers.
- Rien ne crée encore de compte client ni de compte vendeur : seuls les comptes fictifs et les
  administrateurs créés par script peuvent se connecter. Clients au lot 13, vendeurs aux lots 06
  à 09.
- Les écrans sont nus : le système visuel est le lot 05. La politique de contenu du site autorise
  encore les scripts en ligne ; son durcissement est reporté au lot 05.
- Hébergement non choisi : `TRUSTED_PROXY_HOPS` vaut 0, donc aucune limite par adresse réseau.
  Les limites par adresse e-mail et par compte s'appliquent. L'envoi après la réponse (`after`)
  est à vérifier sur l'hébergement retenu.
- Un administrateur qui perd son application et ses codes de secours ne peut être rétabli que par
  une intervention en base. Un administrateur tout juste créé doit configurer son application
  aussitôt : d'ici là, son mot de passe seul suffit à la configurer.
- Vérifié sur Windows avec PostgreSQL 18.6 et Chrome uniquement.
- Pendant une exécution des tests, un vidage de tables a mis plus de 60 secondes, une seule fois.
  Le journal de PostgreSQL ne montre ni verrou ni interblocage pendant ce temps, et les deux
  exécutions complètes suivantes ont réussi. Cause non établie ; probablement la machine.
- Les autres limites de sécurité connues sont dans `docs/permissions.md`, section 10.

**Prochaine étape**

Prompt 05, système visuel et navigation. Le porteur a répondu le 22 novembre 2026 : le site est
en français et en anglais (BD-11, pour les langues). Pour la marque (BD-12), le nom reste un
paramètre ; aucun logo n'est repris. Le lot 05 n'est pas commencé : voir « Point d'arrêt » en
tête de ce fichier.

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
