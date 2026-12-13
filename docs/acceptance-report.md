# Rapport de recette fonctionnelle et sécurité (lot 24)

Date : 13 décembre 2026. Version : branche `main` après le lot 23, plus les corrections du lot 24.

Ce rapport suit la matrice REC01 à REC12 de `requirements.md` et les contrôles demandés par le
prompt 24. Pour chaque résultat, il dit **comment** il a été obtenu :

| Niveau | Sens |
|--------|------|
| **Test auto** | Test Vitest exécuté sur la base PostgreSQL de test, par les fonctions réelles des modules. |
| **HTTP local** | Application construite (`pnpm build`) et démarrée en mode production sur une base de recette séparée, appelée sans l'interface par `pnpm acceptance:http`. |
| **Navigateur** | Contrôle dans un navigateur, sur cette même application, en taille mobile (375 × 812). |
| **Code** | Inspection du code seulement. |

**Aucun service réel n'a été testé** : ni fournisseur SMTP, ni stockage objet, ni prestataire de
paiement, ni hébergement, ni nom de domaine. Ils ne sont pas choisis ou pas configurés (CT-03,
CT-04, BD-03, BD-12). Tout ce qui les concerne est marqué « non testé ».

## 1. Commandes exécutées et résultats

| Commande | Résultat |
|----------|----------|
| `pnpm check` (typecheck, lint, tests, build) | Typecheck et lint sans erreur ; 1 101 tests dans 77 fichiers, tous passés ; build de production réussi (58 pages). |
| `pnpm vitest run --project integration tests/integration/acceptance` | Parcours complet (1 test) et concurrence, isolation (8 tests) : tous passés. |
| `pnpm acceptance:prepare` | Base `marketplace_acceptance` créée, migrée et remplie en 69 s : 40 vendeurs, 2 000 annonces publiées, 150 commandes (un tiers en attente de paiement, un tiers déclaré, un tiers confirmé). |
| `pnpm acceptance:serve` puis `pnpm acceptance:http` | 30 contrôles d'accès conformes sur 30 ; temps mesurés (section 5). |
| Un passage du worker sur la base de recette | Sans service d'e-mail, chaque envoi échoue avec « L'envoi d'e-mails n'est pas configuré. » et l'événement est gardé pour une nouvelle tentative : aucun faux succès. |

Le volume de la base de recette est un choix de mesure, pas une prévision : la volumétrie attendue
n'est pas décidée (BD-12).

## 2. Matrice REC01 à REC12

| REC | Exigence | Résultat | Preuves | Niveau |
|-----|----------|----------|---------|--------|
| REC01 Demande vendeur | Trois champs requis, accusé, demande visible | Conforme | `admissions/seller-applications.test.ts` (champ manquant ou invalide refusé, trois champs acceptés) ; `admissions/application-review.test.ts` (accusé mis en file dans la même transaction, phrase exacte, recherche en administration) ; parcours complet `acceptance/journey.test.ts` | Test auto |
| REC02 Lien et OTP | Autre e-mail refusé ; lien expiré, code faux gérés ; bon dossier | Conforme | `admissions/invitations.test.ts` : adresse différente refusée, lien expiré ou révoqué traité comme inconnu, codes faux comptés puis blocage, code expiré, **lien et code rejoués : rien ne s'ouvre**, deux vérifications simultanées : une seule session ; parcours complet (autre adresse refusée, code rejoué refusé) | Test auto |
| REC03 Double validation | Premier accord insuffisant ; dossier soumis bloqué jusqu'à l'activation | Conforme | `invitations.test.ts` (« ne fait pas un vendeur ») ; `dossier.test.ts` ; `listing-drafts.test.ts` (vendeur en attente refusé) ; `acceptance/concurrency.test.ts` (soumission d'une annonce refusée à un vendeur en attente) ; parcours complet : après soumission du dossier, le vendeur se connecte réellement mais la création d'annonce est refusée, puis acceptée après l'activation | Test auto |
| REC04 Isolation | A ne voit ni fichiers ni exports de B | Conforme | 30 contrôles HTTP (section 3) ; tests d'isolation de chaque module (paiements, commandes, livraisons, commissions, reversements, réclamations, notifications, documents, fichiers, rapports avec filtre falsifié) ; `acceptance/concurrency.test.ts` (commande et tableau de bord d'un autre client) | Test auto + HTTP local |
| REC05 Catalogue | Champs par catégorie ; annonce non approuvée absente | Conforme | `listing-drafts.test.ts` (un véhicule par catégorie avec ses champs) ; `public-catalog.test.ts` (non publiée absente de la liste et par référence) ; `acceptance/concurrency.test.ts` (annonce masquée absente d'une **recherche par mot**) ; HTTP : annonce masquée sans aucune donnée | Test auto + HTTP local |
| REC06 Concurrence | Deux achats simultanés : une seule attribution | Conforme | `orders.test.ts` (deux acceptations au même moment) ; `schema/commerce.test.ts` (achats et réservations simultanés, transactions réellement ouvertes ensemble avec barrière) ; `acceptance/concurrency.test.ts` : **même VIN soumis au même moment par deux vendeurs, 3 tours : une seule soumission** | Test auto |
| REC07 Encaissement | Preuve seule non payée ; validation répétée sans doublon | Conforme | `schema/finance.test.ts` ; `payments.test.ts` ; parcours complet (preuve déposée, commande toujours « en attente de paiement ») ; `acceptance/concurrency.test.ts` : **deux confirmations simultanées par deux administrateurs, 3 tours : une commission, deux lignes de compte, une trace** ; **confirmation et refus simultanés : un seul aboutit** | Test auto |
| REC08 Commission | Calcul exact ; nouveau taux sans effet sur le passé | Conforme | `commissions.test.ts` ; `schema/finance.test.ts` ; `unit/commission-math.test.ts` ; parcours complet (5 % de 950 000, frais exclus : 47 500) | Test auto |
| REC09 Reversement | Montant affecté une fois ; échec et reprise sans double exécution | Conforme | `payouts.test.ts` (deux préparations simultanées, échec puis nouveau reversement) ; `schema/finance.test.ts` ; `acceptance/concurrency.test.ts` : **approbation, lancement et exécution envoyés 4 fois à la fois : un seul passage à chaque état, une trace** ; parcours complet jusqu'au virement enregistré, vers les coordonnées validées avec le dossier | Test auto |
| REC10 Livraison et litige | Preuve conservée ; incident visible ; blocage financier | Conforme | `deliveries.test.ts` (incident, nouveau rendez-vous, remise sur justification ; remise confirmée deux fois en même temps) ; `schema/operations.test.ts` ; `payouts.test.ts` (réclamation ouverte : vente non reversable) ; parcours complet (preuve et réceptionnaire conservés) | Test auto |
| REC11 Remboursement | Plafond ; ajustement après reversement | Conforme | `after-sales.test.ts` ; `schema/finance.test.ts` (demandes simultanées, isolations différentes) ; `acceptance/concurrency.test.ts` : **deux demandes différentes de 600 000 sur 1 000 000 payés, au même moment, 3 tours : une seule acceptée** ; **exécution enregistrée 3 fois à la fois : un seul passage, une seule ligne au compte vendeur** | Test auto |
| REC12 Interface et reprise | Mobile lisible ; compteur immédiat ; pas de doublon après reprise | Conforme, avec limite | `notifications.test.ts` et `outbox.test.ts` (rien d'envoyé deux fois, reprise par un autre worker, panne de fournisseur) ; navigateur : pages publiques, espace client et espace vendeur lisibles à 375 px sans débordement, compteur affiché dès le chargement ; HTTP : compteur en 5 ms médian. Limite : la reconnexion côté navigateur (perte de réseau puis retour) n'est pas testée | Test auto + Navigateur + HTTP local |

## 3. Accès direct et isolation par HTTP

Application construite, mode production, base de recette ; vrais comptes connectés par la vraie
connexion (`signIn`), administrateur vérifié par un vrai code d'application d'authentification.

| Contrôle | Acteur | Obtenu |
|----------|--------|--------|
| Espaces client, vendeur, administration sans session | visiteur | 307 vers /connexion |
| Session forgée | cookie inventé | 307 vers /connexion |
| Exports (audit, rapports admin et vendeur) sans session | visiteur | 307 vers /connexion |
| Compteur de notifications sans session | visiteur | 401 |
| Preuve de paiement de A | visiteur, client B, vendeur B, admin sans second facteur | 404 |
| Preuve de paiement de A | client A | 200 (contrôle positif) |
| Commande de A | client B | page introuvable, servie en 200, sans aucune donnée de A (voir 6.2) |
| Vente et annonce de A | vendeur B | page introuvable, servie en 200, sans aucune donnée de A |
| Export du vendeur B avec l'identifiant du vendeur A en paramètre | vendeur B | 200, aucune donnée de A dans le fichier |
| Espace vendeur, administration | client A | 404 |
| Export du journal d'audit | vendeur A | 404 |
| Administration | admin sans second facteur | 307 vers /connexion/double-authentification |
| Export du journal d'audit | admin sans second facteur | 403 |
| Administration et export du journal | admin vérifié | 200 (contrôle positif) |
| Annonce masquée | visiteur | page introuvable, servie en 200, sans aucune donnée |

En-têtes de sécurité présents sur les pages : Content-Security-Policy, X-Content-Type-Options,
Referrer-Policy, X-Frame-Options, Strict-Transport-Security. Le navigateur refuse d'afficher une
page du site dans un cadre, même depuis le site lui-même (vérifié).

## 4. Interface (navigateur, 375 × 812)

| Contrôle | Résultat |
|----------|----------|
| Accueil, catalogue, fiche véhicule, contact, devenir vendeur, inscription, connexion | Aucun débordement horizontal ; un titre principal par page ; tous les champs ont une étiquette ; toutes les images ont un texte alternatif |
| Clavier | Premier Tab : lien « Aller au contenu » ; focus visible (contour de 2,4 px) ; menu mobile ouvert au clavier (Entrée) |
| Langues | Bascule FR/EN depuis le menu : `lang` de la page, titres et libellés du catalogue en anglais, aucun libellé français restant ; retour en français |
| Espace client | Connexion par le formulaire, tableau de bord, liste et détail de commande : lisibles, sans débordement ; montants exacts (1 500 000 − 100 000 + 25 000 = 1 425 000 DJF) |
| Espace vendeur | Connexion, liste des annonces : lisible ; compteur de notifications affiché au chargement |
| Administration | Non vérifiée au navigateur (vérifiée par HTTP : accès, statuts et temps) |
| PDF et exports | Exports Excel servis et filtrés (HTTP) ; PDF vérifiés par les tests (`unit/document-pdf.test.ts`, `customers/documents.test.ts`, `reports/reports.test.ts`). Non ouverts au navigateur sur la base de recette : les documents y sont produits par le worker, bloqué faute d'e-mail (voir 1) |

## 5. Performances mesurées

Mesures sur ce poste (Windows, base PostgreSQL locale, un seul processus `next start`), base de
recette de 2 000 annonces. 20 appels successifs par page après 2 appels de chauffe, en ms :

| Page | Médiane | p95 | Max |
|------|---------|-----|-----|
| Accueil | 28 | 36 | 55 |
| Catalogue | 51 | 57 | 59 |
| Catalogue, recherche par mot | 54 | 72 | 72 |
| Catalogue, page 40 | 49 | 52 | 58 |
| Fiche véhicule | 23 | 33 | 36 |
| Client : tableau de bord | 25 | 30 | 33 |
| Client : commande | 28 | 32 | 36 |
| Vendeur : annonces | 16 | 20 | 22 |
| Vendeur : rapport | 40 | 64 | 69 |
| Admin : accueil | 17 | 20 | 20 |
| Admin : commandes | 74 | 82 | 83 |
| Admin : rapports | 80 | 92 | 200 |
| Admin : journal d'audit | 34 | 48 | 51 |
| Compteur de notifications | 5 | 7 | 7 |

Rafales de visiteurs simultanés (catalogue et fiche) : 40 visites lancées ensemble, toutes en 200,
terminées en 1,0 s ; 100 visites ensemble, toutes en 200, terminées en 2,6 s (environ 40 pages par
seconde pour un processus sur ce poste). Ce n'est pas une capacité de production : elle dépend de
l'hébergement, non choisi (BD-12), et sera à mesurer en préproduction (lot 25).

## 6. Anomalies trouvées et corrections

### 6.1 Statuts HTTP des espaces privés (corrigée)

**Constat** (HTTP local) : un écran de chargement unique, à la racine, faisait démarrer chaque
réponse en 200 avant les contrôles d'accès. Une session forgée, un client dans l'administration,
un administrateur sans second facteur recevaient un 200, puis une redirection ou une page
introuvable appliquée par le navigateur. **Aucune donnée n'était servie** (vérifié dans les
réponses), mais le statut était faux.

**Correction** : chaque espace a un layout qui fait le contrôle d'accès avant toute diffusion
(`src/app/compte/layout.tsx`, `src/app/vendeur/layout.tsx`, `src/app/admin/layout.tsx`), et
l'écran de chargement est placé sous ces layouts (`loading.tsx` dans `compte`, `vendeur`, `admin`
et `(public)`). Les pages gardent leur propre contrôle. **Rejoué** : 307 vers la connexion ou le
second facteur, 404 pour un autre rôle (section 3).

### 6.2 Page introuvable servie en 200 sur les pages de détail (limite acceptée)

Une commande, une vente ou une annonce d'un autre compte, et une annonce masquée, sont refusées
par la page elle-même, après le début de la diffusion : la réponse est la page « introuvable » avec
`noindex`, mais en 200. C'est le comportement documenté de Next.js pour une page diffusée en
continu. Le contrôle HTTP vérifie qu'**aucune donnée protégée** n'est dans la réponse : conforme.
Pour un vrai 404, il faudrait retirer l'écran de chargement de ces pages ou faire le contrôle dans
le proxy ; à décider si un outil d'audit ou de référencement l'exige.

### 6.3 Observations sans correction

- Les actions d'audit sont nommées tantôt au présent (`admissions.dossier.activate`,
  `catalog.listing.approve`), tantôt au passé (`sales.payment.confirmed`). Sans effet : le journal
  les affiche telles quelles et les filtres portent sur le début du nom.
- Les tests affichent une fois un avertissement d'obsolescence du pilote PostgreSQL (appel d'une
  requête sur un client déjà occupé). Son origine n'est pas identifiée ; sans effet sur les
  résultats, à rechercher avant de passer à la version 9 du pilote.
- Les pages de connexion, d'inscription et de mot de passe n'ont plus d'écran de chargement : ce
  sont des formulaires sans attente de données.

## 7. Limites et blocages

- **Non testé, service absent** : envoi réel d'e-mails (aucun fournisseur SMTP configuré), stockage
  objet, paiement par un prestataire, TLS et nom de domaine réels, sauvegarde sur l'hébergement.
- **Concurrence** : les tests de schéma ouvrent réellement les transactions ensemble (barrière) ;
  les tests de service lancent les appels ensemble sur des connexions séparées, sans garantie de
  chevauchement exact, d'où plusieurs tours par test.
- **Navigateur** : administration non parcourue au navigateur ; un seul navigateur (moteur
  Chromium) ; pas de lecteur d'écran ; reconnexion réseau non testée.
- **Performances** : un poste de développement, un processus, une base locale ; aucune valeur
  cible n'est décidée.
- Les données de la base de recette et ses réglages (taux, durées, moyen de paiement) sont fictifs
  et ne valent pas décision.

## 8. Rejouer la recette

```
pnpm db:start
pnpm acceptance:prepare      # une fois : base marketplace_acceptance, données fictives
pnpm build
pnpm acceptance:serve        # application de recette sur http://localhost:3100
pnpm acceptance:http         # dans un autre terminal
pnpm test:integration        # dont tests/integration/acceptance
```

La base de recette se reconnaît à son nom (`…_acceptance`) et doit être sur ce poste ; les scripts
refusent toute autre base. Ses fichiers vont dans `.acceptance-storage/`, exclu de git.
