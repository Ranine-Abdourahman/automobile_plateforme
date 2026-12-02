# Exigences — Marketplace automobile Djibouti

Sources : Cahier des charges v2.0 du 15 novembre 2026 (17 pages) et Guide de réalisation v2.0
(27 prompts). Ce fichier traduit le cahier en exigences numérotées et suivies. En cas d'écart, le
cahier fait foi.

Dernière mise à jour : 22 novembre 2026.

## Légende

**Marqueurs dans l'exigence**

- **[C]** choix confirmé par le cahier.
- **[P]** proposition du cahier, à valider avant d'être figée.
- **[D:BD-xx]** dépend d'une décision ouverte de `business-decisions.md`. La fonction reste
  désactivée, avec une explication à l'écran, tant que la décision n'a pas de réponse datée.
- Sans marqueur : règle du cahier qui ne dépend d'aucune décision en attente.

**Rôle concerné** : `C` client, `V` vendeur, `A` administrateur, `Tous` les trois. `Public` désigne
la visite anonyme, qui n'est pas un rôle.

**Priorité** (proposée au cadrage, à corriger si besoin)

- `Bloquant` : touche l'accès, le stock ou l'argent. Une anomalie ici empêche la recette.
- `Lancement` : nécessaire à la première version.
- `Confort` : explicitement non bloquant pour le lancement.

**Preuve** : ce qui doit être montré pour considérer l'exigence comme tenue. `RECnn` renvoie à la
recette du cahier (§15).

**Lot** : numéro du prompt du Guide de réalisation qui livre l'exigence.

## 1. Modèle et périmètre (§1)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| PER-01 | [C] Plateforme multivendeur : les vendeurs proposent leurs véhicules, le client achète auprès de la plateforme, la plateforme encaisse, livre, prélève une commission et reverse le net au vendeur. Ce modèle remplace la revente de stock propre. | Tous | Bloquant | Parcours complet rejoué en recette : vente d'un véhicule vendeur, encaissement plateforme, commission, reversement | 24 |
| PER-02 | [C] Exactement trois rôles métier : CLIENT, VENDEUR, ADMIN. La visite anonyme n'est pas un rôle. Des permissions internes peuvent restreindre certains administrateurs sans créer de rôle. | Tous | Bloquant | Le schéma et le code ne connaissent que ces trois rôles ; un visiteur anonyme n'atteint que le contenu public | 03, 04 |
| PER-03 | [C] Un vendeur ne consulte et ne modifie que ses propres ressources. | V | Bloquant | Tests vendeur A contre vendeur B sur pages, API, fichiers et exports (REC04) | 04 |
| PER-04 | [C] Une commande porte sur un seul véhicule physique (BD-09, confirmé le 18 novembre 2026). | C, A | Bloquant | Test : une commande ne référence qu'une unité | 14 |
| PER-05 | Première version : site public (accueil, catégories, recherche, fiches, fonctionnement, contact, candidature vendeur), espace client, espace vendeur, administration. | Tous | Lancement | Les quatre espaces sont navigables, avec des traitements réels | 05 à 23 |
| PER-06 | Hors périmètre initial : enchères, financement, abonnements vendeurs payants, applications mobiles natives, intégrations transporteurs, compte transporteur ou livreur, SMS et WhatsApp automatisés. Ultérieur : PWA, alertes de recherche, comparaison avancée, panier multivéhicule. | Tous | Lancement | Aucun écran ni rôle correspondant ; toute extension passe par le prompt 26 | 26 |
| PER-07 | Site responsive requis. | Tous | Lancement | Contrôle sur petit écran, tablette et ordinateur (REC12) | 05 |

## 2. Identité visuelle et ergonomie (§2)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| UI-01 | [C] Palette de travail : bleu principal `#0187CE`, bleu marine `#02122C`, orange `#DD7C02`, blanc `#FFFFFF`, fond dérivé `#F0F6FA`. | Tous | Lancement | Couleurs centralisées en jetons ; aucune couleur hors palette et dérivés documentés | 05 |
| UI-02 | [C] Ne reprendre ni le logo, ni les lettres, ni le symbole, ni la signature, ni le nom commercial de l'image de référence. Marque propre à définir [D:BD-12]. | Tous | Lancement | Revue visuelle : aucun élément de l'image de référence ; la marque est un paramètre | 05, 23 |
| UI-03 | Vérifier le contraste de chaque combinaison réellement utilisée ; assombrir un jeton fonctionnel si le bleu vif ne suffit pas pour du texte. | Tous | Lancement | Mesure des ratios sur les composants réellement utilisés (première mesure ci-dessous) | 05 |
| UI-04 | Une erreur ou un statut n'est jamais signalé par la couleur seule. | Tous | Lancement | Chaque statut et chaque erreur porte un libellé | 05 |
| UI-05 | Interface adaptée au téléphone, à la tablette et à l'ordinateur ; menus stables, actions accessibles sans débordement. | Tous | Lancement | Contrôle des trois largeurs, sans défilement horizontal | 05 |
| UI-06 | Formulaires découpés en étapes, sauvegarde des brouillons, erreurs proches des champs, confirmation avant les actions sensibles. | Tous | Lancement | Test d'un formulaire à étapes : brouillon repris, erreur affichée près du champ, confirmation demandée | 05, 09, 11 |
| UI-07 | Libellés imposés : « Devenir vendeur », « Demande reçue », « Compléter mon inscription », « En attente de validation ». | V | Lancement | Les quatre libellés apparaissent tels quels | 06 à 09 |
| UI-08 | [C] Français et anglais au lancement (BD-11, confirmé le 22 novembre 2026). Tous les textes sont traduisibles. | Tous | Lancement | Aucun texte en dur dans les composants ; bascule de langue vérifiée | 05 |
| UI-09 | Dates affichées selon `Africa/Djibouti`, devises affichées explicitement, unités cohérentes, distinction entre date estimée et date confirmée. | Tous | Lancement | Test d'affichage d'une date UTC en heure de Djibouti ; devise visible à côté de chaque montant | 03, 05 |
| UI-10 | Utilisable au clavier et au téléphone ; messages explicites pour le chargement, l'absence de données et l'échec (§14). | Tous | Lancement | Parcours au clavier ; états vide, chargement et erreur présents sur chaque liste | 05 |

### Contraste mesuré de la palette (WCAG 2.x)

Calculé le 17 novembre 2026. Seuils AA : 4,5:1 pour le texte courant, 3:1 pour le grand texte et
les éléments d'interface.

| Avant-plan sur fond | Ratio | Usage permis |
|---------------------|-------|--------------|
| Blanc sur bleu marine | 18,66:1 | Tout texte |
| Bleu marine sur blanc | 18,66:1 | Tout texte |
| Bleu marine sur `#F0F6FA` | 17,12:1 | Tout texte |
| Bleu marine sur orange | 6,18:1 | Tout texte |
| Orange sur bleu marine | 6,18:1 | Tout texte |
| Bleu principal sur bleu marine | 4,76:1 | Tout texte |
| Bleu principal sur blanc | 3,92:1 | Grand texte et éléments d'interface seulement |
| Blanc sur bleu principal | 3,92:1 | Grand texte et éléments d'interface seulement |
| Bleu principal sur `#F0F6FA` | 3,60:1 | Grand texte et éléments d'interface seulement |
| Blanc sur orange | 3,02:1 | Grand texte seulement, à éviter |
| Orange sur blanc | 3,02:1 | Élément d'interface seulement, pas de texte |
| Orange sur `#F0F6FA` | 2,77:1 | Insuffisant |

Jetons dérivés, ajoutés au lot 05 et mesurés le 26 novembre 2026 (`src/app/globals.css`) :

| Jeton dérivé | Origine | Usage | Ratio mesuré |
|--------------|---------|-------|--------------|
| `#0169A3` bleu assombri | Bleu principal | Liens et texte bleu sur fond clair | 5,91:1 sur blanc ; 5,43:1 sur `#F0F6FA` |
| `#46546A` | Bleu marine éclairci | Texte secondaire, bord des champs | 7,67:1 sur blanc ; 7,04:1 sur `#F0F6FA` |
| `#DCEDF8` | Bleu principal éclairci | Fond d'étiquette, sous du texte bleu marine | 15,56:1 |
| `#FBECD6` | Orange éclairci | Fond d'alerte, sous du texte bleu marine | 16,06:1 |
| `#0B2545` | Bleu marine éclairci | Panneau sur fond bleu marine | Blanc 15,39:1 ; orange 5,10:1 |
| `#CFDDE8` | Bleu marine éclairci | Filet décoratif des cartes, jamais seul porteur d'une information | 1,39:1 sur blanc |

Les boutons principaux sont en blanc sur bleu marine, l'appel à l'action en bleu marine sur orange :
le blanc sur bleu principal (3,92:1) n'est pas utilisé pour du texte.

Conséquences : les liens en texte courant sur fond clair demandent un bleu assombri dérivé de
`#0187CE` ; le texte posé sur de l'orange est en bleu marine ; l'orange ne porte jamais seul une
information sur fond clair.

## 3. Droits (§3)

### Matrice des trois rôles

| Action | Client | Vendeur | Admin |
|--------|--------|---------|-------|
| Consulter le catalogue public | Oui | Oui | Oui |
| Gérer ses coordonnées | Les siennes | Les siennes | Selon droits |
| Publier un véhicule | Non | Les siens, après activation et modération | Oui |
| Consulter une commande | La sienne | La partie le concernant | Toutes |
| Confirmer un paiement client | Non | Non | Oui |
| Fixer les commissions | Non | Non | Oui |
| Consulter les reversements | Non | Les siens | Tous |
| Exécuter un reversement | Non | Non | Oui |
| Planifier et confirmer une livraison | Non | Coopère à la remise | Oui |
| Activer ou suspendre un vendeur | Non | Non | Oui |
| Traiter une réclamation | La sienne | Répond s'il est concerné | Arbitre et suit |

### Matrice du vendeur selon l'état de son dossier

Les deux validations administratives sont la première acceptation (qui envoie l'invitation) et
l'activation finale (qui ouvre l'espace vendeur). Ni l'une seule, ni l'OTP, ne donne le droit de
publier ou de vendre.

| État | Voir l'état du dossier | Modifier le dossier | Publier | Vendre |
|------|------------------------|---------------------|---------|--------|
| Demande reçue, en vérification | Non, aucun accès : l'équipe contacte le candidat | Non | Non | Non |
| Invitation envoyée (première validation faite) | Après lien, même e-mail et OTP | Après lien, même e-mail et OTP | Non | Non |
| Inscription en cours | Oui | Oui, en brouillon | Non | Non |
| Validation finale en attente | Oui | Non, sauf corrections demandées | Non | Non |
| Corrections demandées | Oui | Oui, puis nouvelle soumission | Non | Non |
| Actif (seconde validation faite) | Oui | Oui ; coordonnées de reversement soumises à revalidation | Oui, avec modération | Oui |
| Suspendu | Oui, en lecture seule, ainsi que ses ventes passées, ses reversements et ses documents (BD-07, 22 novembre 2026) | Non | Non | Non pour toute nouvelle vente ; l'admin termine les commandes en cours |
| Refusé | Oui, en lecture seule (BD-07, 22 novembre 2026) | Non | Non | Non |

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| DRT-01 | Les contrôles s'appliquent côté serveur aux pages, API, exports et fichiers. Masquer un bouton ne suffit pas. | Tous | Bloquant | Appels directs, sans passer par l'interface, refusés par le serveur (REC04) | 04 |
| DRT-02 | Les coordonnées de reversement et les justificatifs de candidature sont privés. | V, A | Bloquant | Téléchargement par un tiers refusé ; lien privé à durée limitée | 04, 09 |
| DRT-03 | Le vendeur ne reçoit que les informations client nécessaires à l'exécution de sa vente. La plateforme garde la responsabilité du suivi de livraison. | V, C | Bloquant | La vue vendeur d'une commande n'expose que les champs arrêtés au lot 14 | 14, 18 |
| DRT-04 | Une suspension bloque les nouvelles annonces et les nouvelles ventes, sans effacer l'historique ni abandonner les commandes en cours, que l'administrateur continue de traiter. | V, A | Bloquant | Test : un vendeur suspendu ne crée ni annonce ni vente ; ses commandes en cours restent traitables par l'admin | 04, 23 |
| DRT-05 | Le vendeur suspendu ou refusé garde une lecture seule de son dossier, de ses ventes passées, de ses reversements et de ses documents (BD-07, réponse du 22 novembre 2026). | V | Lancement | Tests des accès maintenus et des écritures refusées | 04 |

## 4. Expérience du client (§4)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| CLI-01 | Le catalogue public n'affiche que les annonces approuvées et visibles. | Public | Bloquant | Annonce non approuvée ou masquée absente des listes et de la recherche, inaccessible par URL (REC05) | 12 |
| CLI-02 | Filtres : catégorie, marque, modèle, état, année, prix, devise, énergie, transmission, localisation, disponibilité, attributs pertinents. Résultats paginés ; tri et filtres conservés au retour d'une fiche. | Public | Lancement | Test de chaque filtre ; retour depuis une fiche avec filtres et tri conservés | 12 |
| CLI-03 | Fiche : société vendeuse, photos, caractéristiques, défauts connus, inspection disponible, prix, frais inclus ou exclus, localisation, délai estimatif, référence publique. Aucun document privé exposé. | Public | Lancement | Revue d'une fiche par catégorie ; aucun document privé ni coordonnée bancaire dans la réponse du serveur | 12 |
| CLI-04 | Une certification ou une inspection n'est affichée que si elle existe réellement. | Public | Lancement | Fiche sans inspection : aucune mention affichée | 12 |
| CLI-05 | Compte client : création, vérification des coordonnées, connexion, récupération d'accès, gestion des informations de facturation et de livraison. | C | Bloquant | Tests de création, vérification, connexion et récupération ; le client A ne lit pas les données de B | 04, 13 |
| CLI-06 | Demande d'informations ou de devis ; demande de visite ou d'essai si le véhicule est accessible et si le service est proposé. | C | Lancement | Demande enregistrée et visible par l'admin ; véhicule toujours disponible | 13 |
| CLI-07 | Consultation du prix final, des frais, de la commission si elle doit être visible, des conditions acceptées et du montant à régler. | C | Bloquant | Le récapitulatif affiche chaque composante ; aucun total définitif si un frais obligatoire est inconnu | 13, 14 |
| CLI-08 | [D:BD-05] Réservation ou commande selon les règles validées, avec nouveau contrôle de disponibilité à la confirmation. | C | Bloquant | Réponse datée, puis test du contrôle de disponibilité à la confirmation | 14 |
| CLI-09 | [D:BD-03] Paiement à la plateforme par les moyens configurés, statut réel du paiement, réception des documents. | C | Bloquant | Réponse datée, puis test : statut « payé » seulement après confirmation par l'admin (REC07) | 15 |
| CLI-10 | Suivi de la préparation et de la livraison, dates estimées et changements notifiés. | C | Lancement | Le client voit les étapes, les estimations libellées comme telles et les changements notifiés | 18 |
| CLI-11 | Réclamation liée à une commande, avec suivi du traitement. | C | Lancement | Réclamation créée sur sa commande, refusée sur celle d'un autre client | 19 |
| CLI-12 | Tableau de bord : commandes actives, paiements attendus, prochains événements de livraison, messages non lus. L'historique donne accès aux documents sans passer par l'administrateur. | C | Lancement | Tableau de bord rapproché avec les listes détaillées | 13, 22 |
| CLI-13 | Favoris : amélioration de confort, non bloquante pour le lancement. | C | Confort | Hors lancement ; traité au prompt 26 s'il est retenu | 26 |

## 5. Admission du vendeur (§5)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| VEN-01 | « Devenir vendeur » ouvre un formulaire à trois champs obligatoires : nom de la société, e-mail professionnel, téléphone avec indicatif. | Public | Lancement | REC01 : soumission refusée s'il manque un champ, acceptée avec les trois | 06 |
| VEN-02 | Une adresse n'est pas refusée automatiquement sur son seul domaine sans règle approuvée. | Public | Lancement | Test : une adresse d'un domaine grand public est acceptée | 06 |
| VEN-03 | Validation du format, limitation des demandes répétées, pas de doublon actif. Date et statut enregistrés. | Public, A | Bloquant | Tests de doublon actif et de soumissions répétées, sans divulgation de données privées | 06 |
| VEN-04 | Message affiché : « Votre demande a bien été reçue. Notre équipe vous contactera afin d'étudier votre candidature. » Accusé de réception envoyé, administrateur notifié. | Public, A | Lancement | REC01 : message exact affiché, accusé placé en file d'envoi, demande visible en administration | 06 |
| VEN-05 | L'administrateur consulte les demandes, contacte le candidat, consigne les échanges en notes internes, puis demande des compléments, accepte ou refuse avec un motif. | A | Lancement | Notes internes enregistrées et absentes de tout envoi au candidat | 06 |
| VEN-06 | L'acceptation déclenche une invitation. Elle n'active pas le vendeur. | A, V | Bloquant | REC03 : après la première acceptation, aucun droit de publication ni de vente | 07 |
| VEN-07 | L'e-mail d'invitation contient un lien personnel lié à la candidature acceptée. Le candidat ressaisit l'adresse de sa demande ; un OTP est envoyé à cette même adresse ; le formulaire complet n'est accessible qu'après validation du code. | V | Bloquant | REC02 : autre e-mail refusé ; un code valide ouvre le bon dossier | 07, 08 |
| VEN-08 | Lien à durée limitée, révocable, inutilisable pour une autre candidature. Renvoi contrôlé depuis l'administration. | V, A | Bloquant | Tests d'expiration, de révocation, d'usage sur une autre candidature et de renvoi | 07 |
| VEN-09 | Code à durée limitée, tentatives plafonnées, délai entre les renvois ; valeurs configurables. Le code n'est jamais journalisé en clair. | V | Bloquant | Tests de tentatives, de délai de renvoi et d'ancien code ; recherche du code dans les journaux sans résultat | 08 |
| VEN-10 | Adresse différente, lien expiré, code incorrect ou limite atteinte : message compréhensible et procédure de reprise. | V | Lancement | REC02 : chaque cas affiche un message et une démarche de reprise | 07, 08 |
| VEN-11 | Après validation, la session est limitée à l'inscription concernée. Modifier l'URL ne donne accès à aucun autre dossier. | V | Bloquant | Accès direct par URL ou par identifiant modifié refusé | 08 |

## 6. Inscription complète et activation (§6)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| INS-01 | [P] Dossier de base : raison sociale, nom commercial éventuel, pays et adresse, identité et fonction du représentant, téléphone, e-mail vérifié, description de l'activité, catégories de véhicules, coordonnées de reversement. | V | Lancement | Dossier complet enregistré puis relu par l'admin | 09 |
| INS-02 | [D:BD-07] [D:BD-10] Pièces justificatives et mentions contractuelles exactes à définir. | V, A | Lancement | Réponses datées, puis liste de pièces configurée | 09 |
| INS-03 | Sauvegarde du brouillon, puis soumission. | V | Lancement | Brouillon repris après déconnexion, puis soumis | 09 |
| INS-04 | Pièces privées, contrôlées par type et par taille, accessibles aux seuls administrateurs autorisés. | V, A | Bloquant | Type et taille contrôlés côté serveur ; téléchargement par un tiers refusé (REC04) | 09 |
| INS-05 | Toute modification de l'adresse vérifiée exige une nouvelle vérification. | V | Bloquant | Test : nouvelle adresse inutilisable avant vérification | 09 |
| INS-06 | Tout changement de coordonnées de reversement demande une validation et laisse une trace d'audit. | V, A | Bloquant | Test : changement en attente de validation, trace d'audit créée | 09, 23 |
| INS-07 | Après soumission : « Votre inscription est terminée. Votre compte est en attente de validation par notre équipe. Vous recevrez un e-mail dès son activation. » Le candidat voit l'état du dossier mais ne peut ni publier ni vendre. | V | Bloquant | REC03 : dossier soumis, publication refusée par le serveur | 09 |
| INS-08 | L'administrateur demande des corrections, refuse ou active. L'activation notifie le vendeur et ouvre son espace. | A, V | Bloquant | Test : une seule activation possible, notification émise, espace vendeur ouvert | 09 |
| INS-09 | Les statuts de candidature, d'invitation et de compte sont stockés séparément. Chaque transition porte un auteur, une date et un motif utile. | A | Lancement | Trois statuts distincts en base ; une ligne d'historique par transition | 03, 09 |
| INS-10 | La consommation d'une invitation n'empêche pas de reprendre un brouillon par une connexion sécurisée. | V | Lancement | Reprise d'un brouillon après expiration de session, sans nouvelle candidature | 08, 09 |

| État | Action suivante |
|------|-----------------|
| Demande reçue | Prise de contact et examen |
| En vérification | Complément, refus ou acceptation |
| Invitation envoyée | E-mail puis OTP |
| Inscription en cours | Brouillon puis soumission |
| Validation finale en attente | Examen du dossier complet |
| Corrections demandées | Modification puis nouvelle soumission |
| Actif | Gestion du catalogue et des ventes |
| Refusé ou suspendu | Accès limités et suivi administratif |

## 7. Catalogue et espace vendeur (§7)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| CAT-01 | Le vendeur actif ajoute une unité physique, la sauvegarde en brouillon, puis la soumet à validation. | V | Lancement | Parcours brouillon puis soumission testé | 11 |
| CAT-02 | [P] [D:BD-08] L'administrateur approuve avant publication. | A | Bloquant | REC05 : annonce non approuvée absente du public | 11 |
| CAT-03 | [D:BD-08] Une modification sensible (prix, identité du véhicule, état, disponibilité) provoque un nouvel examen selon les règles fixées. La version approuvée peut rester visible jusqu'à son remplacement ; les modifications non validées ne sont jamais publiées. | V, A | Bloquant | Test : modification de prix en attente, version approuvée toujours affichée | 11 |
| CAT-04 | [P] [D:BD-08] Catégories et champs spécifiques, voir tableau ci-dessous. | V, A | Lancement | REC05 : un véhicule créé par catégorie, avec ses champs propres | 10 |
| CAT-05 | Socle commun : référence interne, vendeur propriétaire, catégorie, marque, modèle, année, état neuf ou occasion, description, énergie et transmission si pertinentes, prix, devise, localisation, disponibilité, photos, défauts connus. | V | Lancement | Validation serveur de chaque champ du socle | 10 |
| CAT-06 | VIN ou numéro de série selon la catégorie. Le format VIN automobile n'est pas imposé aux engins. | V | Lancement | Test : un engin est accepté sans VIN automobile | 10 |
| CAT-07 | Une fiche représente une unité identifiable. Deux véhicules identiques sont deux unités. Les doublons de VIN ou de numéro de série sont détectés selon leur type. | V, A | Bloquant | Test : second enregistrement du même VIN ou numéro de série signalé | 10, 11 |
| CAT-08 | Trois axes distincts : publication (brouillon, en examen, approuvé, masqué, archivé), situation commerciale (disponible, réservé, vendu), logistique. | Tous | Bloquant | Trois états indépendants en base ; changer l'un ne modifie pas les autres | 03, 11 |
| CAT-09 | Une unité réservée ou vendue ne peut pas faire l'objet d'une seconde vente concurrente. Un retrait par le vendeur ne supprime pas une commande existante. | V, C | Bloquant | REC06, et test de retrait d'une unité liée à une commande | 11, 14 |
| CAT-10 | Le vendeur consulte ses ventes, leur état, les actions de préparation attendues, ses commissions et ses reversements. Il ne confirme ni l'encaissement client ni la livraison finale. | V | Bloquant | Test : confirmation d'encaissement et de livraison refusées au vendeur | 15 à 18 |

| Catégorie | Champs spécifiques proposés |
|-----------|-----------------------------|
| Voiture et SUV | Carrosserie, kilométrage, places, portes |
| Pick-up et utilitaire | Charge utile, dimensions utiles, cabine |
| Camion | PTAC, essieux, charge utile, carrosserie |
| Bus et minibus | Places, configuration, équipements |
| Moto | Cylindrée, type, kilométrage |
| Engin | Type, heures, capacité, numéro de série |

## 8. Devis, réservations et commandes (§8)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| COM-01 | Le devis fixe le véhicule, le vendeur, le client, le prix, la devise, les frais, la validité et les modalités de règlement et de livraison. Chaque révision crée une version. | A, C | Lancement | Devis créé avec tous ses éléments ; une révision crée une version | 13 |
| COM-02 | L'acceptation conserve un instantané des conditions. Une modification ultérieure du catalogue ne change pas une commande conclue. | Tous | Bloquant | Test : modification du catalogue après acceptation, sans effet sur la commande | 13, 14 |
| COM-03 | Une demande de renseignement ne bloque pas le véhicule. | C | Lancement | Test : véhicule toujours disponible après une demande | 13 |
| COM-04 | [D:BD-05] Une réservation confirmée bloque le véhicule pour une durée à définir. Acompte, expiration et libération restent à valider. | C, A | Bloquant | Réponse datée, puis tests de blocage et de libération | 14 |
| COM-05 | Une opération atomique empêche deux clients de réserver ou d'acheter la même unité. | C | Bloquant | REC06 : deux requêtes simultanées, une seule attribution | 14 |
| COM-06 | La tâche d'expiration respecte les paiements en cours et ne libère jamais une commande payée. | A | Bloquant | Test : expiration rejouée sans effet ; commande payée jamais libérée | 14, 21 |
| COM-07 | [P] États de commande : en attente de confirmation, en attente de paiement, confirmée, en préparation, en livraison, livrée, annulée. Le statut financier est indépendant. | Tous | Lancement | Transitions autorisées testées ; statut financier stocké à part | 03, 14 |
| COM-08 | Chaque transition repose sur des conditions vérifiées, est horodatée et déclenche les notifications pertinentes. | Tous | Lancement | Une ligne horodatée et un événement sortant par transition | 14, 21 |
| COM-09 | Avant confirmation : nouveau contrôle du vendeur actif, de l'annonce admissible, de la disponibilité et du prix. | C, A | Bloquant | Tests : vendeur suspendu, annonce masquée ou prix modifié pendant le parcours | 14 |
| COM-10 | Le total et les conditions sont affichés avant l'engagement. La version acceptée est enregistrée. | C | Bloquant | Version acceptée enregistrée et relisible | 14 |
| COM-11 | Les coordonnées utiles au moment de l'achat sont conservées même si le profil change ensuite. | C | Lancement | Test : changement de profil sans effet sur une commande passée | 13, 14 |
| COM-12 | Le vendeur est notifié de la vente et des consignes de préparation pour la remise à l'équipe. | V | Lancement | Notification vendeur émise à la vente | 14, 21 |
| COM-13 | Une annulation remet éventuellement le véhicule en disponibilité après contrôle. Elle n'efface pas un paiement et ne déclenche pas de remboursement. | C, A | Bloquant | Test : annulation sans remboursement automatique ; paiement conservé | 19 |
| COM-14 | Cas particuliers ouvrant une action administrative visible, sans changement silencieux de prix, de véhicule ou de bénéficiaire : véhicule devenu indisponible chez le vendeur, paiement reçu après expiration, changement d'adresse demandé, non-conformité avant départ. | A | Bloquant | Chaque cas crée une action administrative visible ; aucune modification silencieuse | 14, 15, 18 |

## 9. Paiements, commissions et reversements (§9)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| FIN-01 | [C] Le client paie la plateforme. Le vendeur consulte sa part mais ne valide pas l'encaissement. | Tous | Bloquant | Test : confirmation d'encaissement refusée au vendeur | 15 |
| FIN-02 | Une preuve de virement ou une capture n'est pas une confirmation de réception des fonds. | C, A | Bloquant | REC07 : preuve déposée, statut toujours « en attente » | 15 |
| FIN-03 | Cinq montants séparés : commandé, encaissé, remboursé, commission, reversement exécuté. | A | Bloquant | Cinq valeurs stockées et rapprochées sur un jeu de référence | 03, 15, 16 |
| FIN-04 | [P] [D:BD-03] Premier lot : enregistrement et rapprochement manuels des paiements reçus, avec justificatif, référence, montant, devise et validateur. | A | Bloquant | Réponse datée, puis test de validation répétée sans doublon (REC07) | 15 |
| FIN-05 | Une intégration API utilise les événements authentifiés du prestataire, gère les répétitions et vérifie le statut côté serveur. Le retour du navigateur ne fait jamais foi. | A | Bloquant | Si une API est retenue : notification signée, rejeu et ordre inversé testés en environnement de démonstration | 15, 26 |
| FIN-06 | [D:BD-01] Taux de commission configurable, dérogation par vendeur si cette politique est retenue, base de calcul fixée précisément (prix du véhicule, remises, frais inclus ou exclus), arrondi. | A | Bloquant | Réponse datée, puis tests de calcul avec remise et frais exclus | 16 |
| FIN-07 | Le taux et la base appliqués sont conservés sur chaque vente. Une nouvelle configuration ne recalcule pas l'historique. | A, V | Bloquant | REC08 : changement de taux sans effet sur une vente antérieure | 16 |
| FIN-08 | [P] [D:BD-02] États de reversement : non éligible, éligible, suspendu pour examen, approuvé, en cours, exécuté, échoué. | A, V | Bloquant | Transitions testées après réponse datée | 17 |
| FIN-09 | [P] [D:BD-02] Éligibilité proposée : paiement client confirmé et livraison acceptée, sans litige ouvert bloquant. Règle à ne pas activer sans validation métier. | A | Bloquant | Aucune écriture ne devient éligible tant que BD-02 est sans réponse | 17 |
| FIN-10 | Un reversement contient le vendeur, les ventes couvertes, le brut éligible, les commissions, les ajustements, les remboursements, le net et sa référence d'exécution. | A, V | Bloquant | Relevé rapproché avec les écritures affectées | 17 |
| FIN-11 | Les montants sont réservés pendant le traitement pour empêcher un double versement. Un échec ne libère que ce qui n'a pas été effectivement versé. | A | Bloquant | REC09 : deux traitements simultanés, un seul reversement ; échec puis reprise sans doublon | 17 |
| FIN-12 | Une correction passe par une écriture d'ajustement traçable. | A | Bloquant | Aucune écriture déjà utilisée n'est modifiée ni supprimée | 16, 17 |
| FIN-13 | L'approbation d'un reversement n'est pas son exécution. | A | Bloquant | « Exécuté » exige une preuve et une référence saisies par un admin autorisé | 17 |

L'exemple chiffré du cahier (1 000 000 DJF, 5 %) est fictif et sans valeur contractuelle. Il sert
uniquement de cas de test au prompt 16, jamais de valeur par défaut ni de donnée de production.

## 10. Livraison assurée par la plateforme (§10)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| LIV-01 | [C] L'équipe organise l'enlèvement chez le vendeur, la préparation et la remise au client, directement ou avec des prestataires sous son suivi. L'administrateur enregistre les étapes. | A | Lancement | Aucun rôle transporteur dans le schéma ; étapes saisies par l'admin | 18 |
| LIV-02 | Emplacement et disponibilité confirmés avec le vendeur ; contact, date et conditions d'enlèvement définis. | A, V | Lancement | Enlèvement enregistré avec contact, date et conditions | 18 |
| LIV-03 | Identité de l'unité et documents disponibles vérifiés ; état au départ, photos et réserves consignés. | A | Lancement | État au départ, photos et réserves conservés | 18 |
| LIV-04 | [D:BD-04] Transport, destination, frais et estimation d'arrivée planifiés. En cas d'importation : suivi de l'expédition, de l'arrivée et des formalités selon le parcours retenu. | A | Lancement | Réponse datée ; étapes d'importation visibles sur les seules commandes concernées | 18 |
| LIV-05 | Étapes réelles : à enlever, pris en charge, en transit, arrivé, livraison planifiée, livré, incident. | A, C | Lancement | Chaque étape horodatée dans l'historique | 18 |
| LIV-06 | Le client est informé de tout changement de date, l'historique est conservé, une estimation n'est jamais présentée comme une promesse ferme. | C | Lancement | Changement de date notifié ; estimation libellée comme telle | 18, 21 |
| LIV-07 | La remise est confirmée avec la date, l'identité du réceptionnaire et une preuve de livraison ; les réserves éventuelles sont enregistrées. | A | Bloquant | REC10 : preuve, date et réceptionnaire conservés | 18 |
| LIV-08 | Avant la remise : contrôle du solde et des conditions approuvées. La remise avec impayé est bloquée par défaut, sauf exception métier définie et autorisée. | A | Bloquant | Test : remise refusée avec un solde impayé, sauf exception autorisée et tracée | 18 |
| LIV-09 | « Livré » exige une preuve ou une justification contrôlée. Le vendeur ne confirme pas seul la livraison finale. | A, V | Bloquant | Test : confirmation refusée sans preuve, et refusée au vendeur | 18 |
| LIV-10 | Incidents gérés : absence du client, retard, transport interrompu, dommage, véhicule non conforme, livraison refusée. Une livraison échouée reste traçable et replanifiable. | A, C | Lancement | Parcours d'incident puis replanification testé (REC10) | 18 |
| LIV-11 | [D:BD-02] Un incident peut bloquer l'éligibilité au reversement selon la règle validée, sans effacer l'encaissement. | A | Bloquant | Réponse datée, puis test de blocage sans effet sur l'encaissement (REC10) | 17, 18 |

## 11. Annulations, remboursements, réclamations et documents (§11)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| SAV-01 | Le client ouvre un dossier lié à sa commande : motif, description, pièces. L'administrateur qualifie, échange avec le vendeur si nécessaire, propose une résolution et clôture avec un motif. Le vendeur ne reçoit que les éléments de son dossier. | Tous | Lancement | Le vendeur ne voit que les dossiers de ses ventes ; notes internes séparées des messages partagés | 19 |
| SAV-02 | [P] États de réclamation : ouvert, en examen, en attente de réponse, résolu, clôturé. | Tous | Lancement | Transitions testées | 19 |
| SAV-03 | [D:BD-06] La politique de remboursement est validée avant le lancement. Le logiciel prévoit une demande, un examen, une approbation, puis une exécution distincte. | A, C | Bloquant | Réponse datée ; quatre étapes distinctes en base | 19 |
| SAV-04 | Un remboursement, partiel ou total, est plafonné au montant effectivement encaissé restant remboursable dans la devise concernée. | A | Bloquant | REC11 : montant supérieur au remboursable refusé | 19 |
| SAV-05 | Motif, montants, responsable de la décision et référence d'exécution conservés. | A | Bloquant | Champs obligatoires à l'exécution | 19 |
| SAV-06 | « Remboursé » n'est jamais affiché sur la seule base d'une demande ou d'une approbation. | C | Bloquant | Statut « remboursé » visible seulement après exécution | 19 |
| SAV-07 | Une seconde exécution de la même opération est impossible ; les retours incertains du prestataire sont gérés. | A | Bloquant | Tests d'exécution répétée et de retour incertain | 19 |
| SAV-08 | [D:BD-06] La commission et le montant dû au vendeur sont ajustés selon la politique validée, sans réécrire les opérations historiques. | A, V | Bloquant | Réponse datée, puis écritures d'ajustement rapprochées | 19 |
| SAV-09 | Si le vendeur a déjà reçu les fonds : ouverture d'un ajustement ou d'une créance à traiter, sans prétendre récupérer l'argent automatiquement. | A, V | Bloquant | REC11 : un remboursement après reversement crée un ajustement | 19 |
| SAV-10 | La republication du véhicule est décidée après contrôle. Une annulation ne le rend pas vendable automatiquement. | A | Bloquant | Test : véhicule indisponible tant que le contrôle n'est pas fait | 19 |
| DOC-01 | Documents prévus : devis, confirmation de commande, justificatif d'encaissement, facture lorsque pertinente, avoir ou justificatif de remboursement, bon de livraison, relevé vendeur. | Tous | Lancement | Chaque document généré, relu visuellement, téléchargeable par son seul destinataire | 20 |
| DOC-02 | [D:BD-10] Émetteur légal des factures et mentions obligatoires à faire valider. | A | Bloquant | Aucune facture générée avant la réponse datée | 20 |

## 12. Administration, notifications et rapports (§12)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| ADM-01 | Vue de travail unique : candidatures à traiter, dossiers complets à valider, annonces en attente, paiements à rapprocher, commandes bloquées, livraisons du jour, réclamations, reversements à traiter. | A | Lancement | Chaque file affiche le même nombre que sa liste détaillée | 22 |
| ADM-02 | Recherche, filtres, fiche détaillée et historique permettent d'agir sans parcourir plusieurs pages. | A | Lancement | Recherche et filtres testés sur un jeu de référence | 06 à 22 |
| NOT-01 | Événements notifiés : candidature, invitation, corrections, activation, modération, commande, paiement, livraison, litige, reversement. Canaux : notifications internes et e-mails transactionnels. | Tous | Lancement | Un événement de chaque type produit une notification et un e-mail en file | 21 |
| NOT-02 | Le compteur de non-lus s'affiche dès l'ouverture et se met à jour automatiquement. Lire un message ne change que l'état de l'utilisateur concerné. | Tous | Lancement | REC12 : compteur présent au chargement ; lecture par A sans effet pour B | 21 |
| NOT-03 | Journal des envois et des échecs. Une panne d'e-mail n'annule pas l'opération métier ; la reprise ne produit pas de notification en double. | A | Lancement | REC12 : panne simulée, opération conservée, reprise sans doublon | 21 |
| RAP-01 | Indicateurs administrateur : ventes, encaissements, remboursements, commissions, montants dus et versés, livraisons, dossiers en attente. | A | Lancement | Totaux rapprochés avec les opérations confirmées | 22 |
| RAP-02 | Indicateurs vendeur : véhicules publiés, réservés et vendus, brut des ventes, commissions, net éligible, net versé. | V | Lancement | Totaux rapprochés avec les écritures du vendeur | 22 |
| RAP-03 | Indicateurs client : commandes en cours, reste à payer, livraisons attendues, réclamations. | C | Lancement | Totaux rapprochés avec les commandes du client | 22 |
| RAP-04 | Filtres : date unique, intervalle, mois, année, vendeur, catégorie, statut, moyen de paiement selon pertinence. Chaque indicateur précise sa date de référence. | Tous | Lancement | Chaque filtre testé ; date de référence affichée | 22 |
| RAP-05 | Volume de ventes, fonds encaissés et revenu de commission ne sont jamais confondus. Des devises différentes ne sont pas additionnées sans conversion validée [D:BD-11]. | A, V | Bloquant | Trois indicateurs distincts ; totaux séparés par devise | 22 |
| RAP-06 | Les exports reprennent les filtres, la période, la date de génération et les droits d'accès. | Tous | Bloquant | Export d'un vendeur limité à ses données, y compris avec des paramètres modifiés (REC04) | 22 |

## 13. Données et règles de cohérence (§13)

| Ensemble | Objets principaux |
|----------|-------------------|
| Identité | Utilisateur, profil client, société vendeuse, candidature, invitation, défi OTP, session |
| Catalogue | Catégorie, attribut typé, véhicule, média, révision, décision de modération |
| Commerce | Demande, devis versionné, réservation, commande, conditions figées |
| Finance | Paiement, remboursement, règle de commission, écriture vendeur, reversement, affectations |
| Opérations | Enlèvement, livraison, événement logistique, preuve, réclamation |
| Traçabilité | Document, notification, envoi, événement sortant, audit |

| ID | Contrainte obligatoire | Rôle | Priorité | Preuve attendue | Lot |
|----|------------------------|------|----------|-----------------|-----|
| DAT-01 | Chaque véhicule appartient à un seul vendeur. Chaque commande conserve le vendeur et les conditions au moment de la vente. | Tous | Bloquant | Contrainte en base ; test de changement de vendeur après une vente | 03 |
| DAT-02 | Montants en décimaux exacts ou en unités monétaires entières, jamais en arithmétique flottante. | Tous | Bloquant | Types exacts en base ; aucun calcul en flottant dans le code | 03, 16 |
| DAT-03 | Le solde client est calculé à partir des opérations confirmées et de la commande corrigée. Remises, remboursements et frais restent distincts. | C, A | Bloquant | Solde recalculé sur un jeu de référence | 15 |
| DAT-04 | Le disponible vendeur provient d'écritures éligibles non déjà affectées à un reversement, moins retenues et ajustements. | V, A | Bloquant | Disponible recalculé sur un jeu de référence | 16, 17 |
| DAT-05 | Les opérations sensibles sont atomiques et idempotentes : rejouer une requête ne produit ni seconde vente, ni second remboursement, ni second reversement. | Tous | Bloquant | Requêtes rejouées sans second effet (REC06, REC07, REC09, REC11) | 14 à 19 |
| DAT-06 | Archivage et désactivation préservent les historiques. Une société ou une unité référencée par une transaction n'est jamais supprimée. | A | Bloquant | Suppression d'une société ou d'une unité référencée refusée par la base | 03 |
| DAT-07 | Documents, justificatifs et médias privés passent par un accès contrôlé. Secrets et OTP n'apparaissent pas dans les journaux. | Tous | Bloquant | Accès direct à un fichier privé refusé ; journaux sans secret ni OTP | 04, 08, 20 |
| DAT-08 | Dates stockées de façon cohérente, affichées selon `Africa/Djibouti`. Devise explicite sur chaque montant. | Tous | Lancement | Dates stockées en UTC ; devise obligatoire sur chaque montant | 03 |

## 14. Exigences techniques et exploitation (§14)

| ID | Exigence | Rôle | Priorité | Preuve attendue | Lot |
|----|----------|------|----------|-----------------|-----|
| TEC-01 | [C] Pile retenue le 18 novembre 2026 : Next.js et TypeScript, PostgreSQL, Prisma, composants accessibles, stockage objet privé, traitement asynchrone pour les e-mails et les tâches planifiées. Versions dans `architecture.md` ; services externes encore à choisir (CT-03, CT-04). | A | Lancement | Architecture validée ; installation, tests et build réussis sur une copie propre | 02 |
| TEC-02 | Autorisation serveur par rôle, propriétaire et état du compte, téléchargements et exports compris. Tests entre deux vendeurs et entre deux clients. | Tous | Bloquant | Suite de tests A contre B (REC04) | 04 |
| TEC-03 | Connexion, OTP et formulaires publics protégés contre les tentatives abusives. [P] Méthode renforcée pour les administrateurs. | Tous | Bloquant | Tests de limitation sur la connexion, l'OTP et les formulaires publics | 04, 06, 08 |
| TEC-04 | Contrôle des fichiers téléversés, limite de taille, liens privés, aucun secret dans le code. | Tous | Bloquant | Fichier hors type ou hors taille refusé ; recherche de secrets dans le dépôt sans résultat | 02, 09, 11 |
| TEC-05 | Transactions en base pour le stock et l'argent. Événements persistants pour émettre les notifications après validation de la transaction. | Tous | Bloquant | Test : événement émis seulement après validation de la transaction, repris après une panne | 02, 21 |
| TEC-06 | Sauvegardes, exercice de restauration, migrations testées, procédure de retour arrière. | A | Lancement | Restauration exécutée hors production et documentée | 23, 25 |
| TEC-07 | Environnements de test et de production séparés, données fictives isolées, prestataire de paiement testé en démonstration avant activation. | A | Lancement | Environnements distincts ; aucune donnée fictive en production | 02, 25 |
| TEC-08 | Photos compressées et paginées, recherche indexée, accès privés non indexés par les moteurs. | Public | Lancement | Images optimisées ; espaces privés exclus de l'indexation | 12 |
| TEC-09 | Objectifs chiffrés de performance et de disponibilité définis avec la volumétrie et l'hébergement. Aucun résultat promis sans mesure. | A | Lancement | Mesures sur un jeu représentatif, sans chiffre annoncé avant mesure | 24 |
| TEC-10 | Avant production : identité, règles commerciales, contrats et mentions validés ; moyens d'encaissement et de reversement opérationnels ; messagerie configurée ; responsables formés ; sauvegarde restaurable ; parcours complet vérifié. L'encaissement pour compte de vendeurs est confirmé avec les interlocuteurs compétents et le prestataire avant toute activation réelle. | A | Bloquant | Liste de contrôle de mise en service complétée par les responsables | 25 |

## 15. Recette (§15)

Les douze tests sont rejoués ensemble au prompt 24.

| Test | Résultat attendu | Lot |
|------|------------------|-----|
| REC01 Demande vendeur | Trois champs requis, accusé de réception, demande visible par l'admin | 06 |
| REC02 Lien et OTP | Autre e-mail refusé ; lien expiré et code incorrect gérés ; code valide ouvre le bon dossier | 07, 08 |
| REC03 Double validation | Premier accord seul insuffisant ; dossier soumis bloqué jusqu'à l'activation finale | 07, 09 |
| REC04 Isolation | Le vendeur A et le client A ne voient ni les fichiers ni les exports de B | 04, 20, 22 |
| REC05 Catalogue | Champs adaptés à chaque catégorie ; annonce non approuvée absente du public | 10, 11, 12 |
| REC06 Concurrence | Deux achats simultanés aboutissent au plus à une attribution de l'unité | 14 |
| REC07 Encaissement | Preuve seule non payée ; répétition de validation sans doublon | 15 |
| REC08 Commission | Calcul exact ; modification de taux sans effet sur les anciennes ventes | 16 |
| REC09 Reversement | Montant affecté une seule fois ; échec et reprise sans double exécution | 17 |
| REC10 Livraison et litige | Preuve conservée ; incident visible ; blocage financier selon la règle | 18, 19 |
| REC11 Remboursement | Plafond respecté ; remboursement après reversement produit un ajustement | 19 |
| REC12 Interface et reprise | Mobile lisible ; compteur immédiat ; notification sans doublon après reconnexion | 05, 21 |

## 16. Lots et ordre de réalisation

Le détail des 27 lots, de leurs prérequis et des décisions qui les conditionnent se trouve dans
`progress.md`. Chaque lot livre une fonction complète et vérifiée, pas une série d'écrans sans
traitement réel.
