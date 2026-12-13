# Bilan avant lancement

Dernière mise à jour : 13 décembre 2026 (lot 25, préparation).

À examiner par le porteur du projet et les responsables. Ce bilan dit ce qui est prêt, ce qui
manque, et qui doit trancher. Il ne remplace aucune décision : une case n'est cochée qu'avec une
réponse datée dans `business-decisions.md`.

## 1. Verdict

**Ni la préproduction ni la production ne peuvent encore ouvrir.** Le lot 25 suppose les décisions
bloquantes résolues ; elles ne le sont pas. Le code et les procédures sont prêts à recevoir ces
choix :

- l'application a passé la recette locale REC01 à REC12 (`acceptance-report.md`) ;
- le déploiement, la mise à jour, le retour arrière et la reprise sont décrits (`deployment.md`) ;
- `pnpm launch:check preproduction|production` contrôle un serveur avant ouverture et refuse,
  entre autres, une configuration de test en production ;
- un administrateur qui perd sa double authentification est remis à zéro par
  `pnpm admin:reset-2fa`, avec motif et trace d'audit ;
- le guide par rôle (client, vendeur, administrateur) est `guide-utilisation.md`, sections 4 à 6.

Aucun hébergement, service d'e-mail, stockage objet ni moyen d'encaissement réel n'a été testé : ils
ne sont pas choisis.

## 2. À confirmer avant toute activation réelle

Exigé par le cahier (prompt 25) ; aucune commande ne peut le vérifier. `pnpm launch:check` rappelle
cette liste à chaque exécution.

| Point | Décision | Où on en est | Qui tranche |
|-------|----------|--------------|-------------|
| Règles de commission | BD-01 | Base, arrondi et moment figés ; **taux** à saisir par l'équipe ; exceptions par vendeur ouvertes | Porteur du projet |
| Règles de reversement | BD-02 | Déclencheur et validation décidés ; **délai et retenue** ouverts | Porteur du projet |
| Encaissement | BD-03 | Mobile money déclaré puis rapproché ; **numéro marchand et instructions** à fournir ; prestataire en ligne ouvert | Porteur du projet, responsable des paiements |
| Reversement réel | BD-02, BD-03 | Exécution hors plateforme, enregistrée ensuite ; **comptes et opérateurs** à désigner | Responsable des paiements |
| Livraison | BD-04 | Organisation décidée ; **assurance et responsabilités** ouvertes | Porteur du projet |
| Remboursement | BD-06 | Décidé (6 décembre 2026) | — |
| Identité et domaine | BD-12 | **Marque, domaine, hébergement, budget** ouverts | Porteur du projet |
| Mentions et conditions | BD-10 | **Émetteur, mentions légales, conditions à accepter, durée de conservation** ouverts | Porteur du projet, conseil juridique |
| Devise de règlement | BD-11 | Ouverte ; aucune commande ni écran ne crée encore une devise | Porteur du projet |
| États métier | PR-07 | Proposition « en attente » | Porteur du projet |
| Responsables désignés | — | **Exploitation, paiements, support client, incidents** : personne n'est nommé ici | Porteur du projet |
| Fonds des vendeurs | — | **Autorisations contractuelles et du prestataire** pour encaisser pour le compte des vendeurs et leur reverser : à confirmer par les responsables, par écrit | Responsables, conseil juridique |

## 3. Choix techniques attendus

Comparaison des options, prix et recommandation : `hosting-email-options.md` (13 décembre 2026).

| Choix | Référence | Ce qui en dépend |
|-------|-----------|------------------|
| Hébergement (application, worker, base, sauvegardes, journaux, alertes) | BD-12, CT-06 | Tout le déploiement ; `deployment.md`, section 8 |
| Fournisseur SMTP et son mode test pour la préproduction | CT-03 | Inscription, admission vendeur, codes, liens ; aucun e-mail ne part sans lui |
| Stockage des fichiers privés : dossier persistant ou service objet | CT-04 | Justificatifs, photos privées, preuves de remise, documents ; un service objet demande un adaptateur |
| Création de la devise de règlement | BD-11 | Une commande serveur ou un écran est à écrire une fois la devise décidée |

## 4. Préproduction : déroulé prévu

Quand les choix de la section 3 sont faits :

1. Installer selon `deployment.md`, section 4, avec une base, un stockage, un e-mail de test et un
   worker propres à la préproduction ; `SEARCH_INDEXING=closed`.
2. Saisir les réglages avec des valeurs **marquées fictives** quand la décision manque (par exemple un
   taux « fictif, préproduction ») : la préproduction sert à rejouer les parcours, pas à fixer les
   valeurs.
3. `pnpm launch:check preproduction` : aucun point bloquant.
4. **Parcours de recette avec données fictives**, comptes en `@example.test`, dans l'ordre de
   `guide-utilisation.md`, section 7 : candidature vendeur → invitation → code → activation ;
   annonce → modération ; devis → commande → paiement déclaré (référence fictive) → confirmation ;
   livraison → remise avec preuve ; commission ; reversement préparé, approuvé, exécuté (référence
   fictive) ; réclamation et remboursement ; suspension d'un vendeur ; documents PDF et exports.
   Chaque e-mail est lu dans le service de test, jamais dans une vraie boîte.
5. Sauvegarde, puis restauration dans une base neuve de l'hébergement ; durée notée.
6. Retour arrière à blanc : déployer l'étiquette précédente, puis revenir.
7. Noter les résultats dans `acceptance-report.md` (section « Préproduction »), en distinguant ce
   qui a été vérifié sur le service réel.

## 5. Production : conditions d'ouverture

- Toutes les lignes de la section 2 ont une réponse datée.
- `pnpm launch:check production` : aucun point bloquant (en particulier aucune variable de test,
  aucun compte fictif, marque et coordonnées saisies).
- Deux administrateurs au moins, double authentification configurée, codes de secours rangés.
- Sauvegarde initiale faite et vérifiée ; restauration exercée sur l'hébergement.
- Un e-mail réel reçu ; un document émis et téléchargé ; `/api/health` surveillé.
- Autorisation explicite d'ouvrir, donnée par le porteur du projet. Aucun paiement réel ni envoi
  massif n'est déclenché avant.

## 6. Vérifié dans ce lot

- `pnpm launch:check` exécuté sur la base de développement : il signale les variables de test,
  `NODE_ENV`, l'adresse non https, l'absence d'e-mail, la marque provisoire, les comptes fictifs et
  le worker arrêté ; il n'affiche aucune valeur.
- Tests : environnement (`tests/unit/launch-readiness.test.ts`), base
  (`tests/integration/operations/launch-readiness.test.ts`), remise à zéro de la double
  authentification (`tests/integration/operations/admin-second-factor-reset.test.ts`).
- Non vérifié : tout ce qui demande un serveur ou un service réel.
