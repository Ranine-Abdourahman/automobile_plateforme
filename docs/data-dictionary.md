# Dictionnaire de données — Marketplace automobile Djibouti

Dernière mise à jour : 22 novembre 2026 (prompt 04).

Ce document décrit les 47 tables de la base : à quoi sert chacune, ce que contient chaque
colonne, et les règles que la base applique elle-même. Le diagramme des relations, la liste des
garanties et les scénarios concurrents sont dans `data-model.md`.

Sources : `prisma/schema.prisma` et les migrations de `prisma/migrations/`. En cas d'écart, les
migrations font foi.

## 1. Conventions

**Colonnes communes, non répétées dans les tableaux**

| Colonne | Type | Sens |
|---------|------|------|
| `id` | `uuid` | Clé primaire, UUID version 7, générée par l'application. |
| `created_at` | `timestamptz` | Instant de création, rempli par la base. |
| `updated_at` | `timestamptz` | Instant de la dernière modification. Présent sur les tables modifiables seulement. |

Trois tables ont une autre clé primaire : `currencies` (`code`), `platform_settings` (`key`) et
`customer_profiles` (`user_id`).

**Notation.** Un `?` après le type signifie que la valeur peut être absente. Sans `?`, la colonne
est obligatoire.

**Instants.** Toutes les dates sont des `timestamptz`, stockées en UTC. L'affichage se fait en
heure de Djibouti par `src/core/time/display-time.ts`.

**Montants.** Un montant est un entier d'unités mineures dans une colonne `*_amount_minor`
(`bigint`) : des francs entiers pour le DJF, des centimes pour une devise à deux décimales. Il est
toujours accompagné d'une colonne `currency_code`. Aucune colonne n'est en virgule flottante. Les
taux sont des `numeric`.

**Devise d'une ligne fille.** Une ligne rattachée à une autre porte la même devise qu'elle, et la
base le garantit par une clé étrangère sur deux colonnes : un frais a la devise de sa commande, un
paiement celle de sa commande, un remboursement celle de son paiement.

**Références publiques.** `reference` est le numéro montré aux utilisateurs, par exemple
`PAI-7K3M9Q2X` : trois lettres, un tiret, huit à douze chiffres ou majuscules. Il est tiré au
hasard par `src/core/references/public-reference.ts` et unique dans sa table.

| Préfixe | Objet |
|---------|-------|
| `VEH` | Véhicule |
| `DEV` | Devis |
| `CMD` | Commande créée avant le 22 décembre 2026 |
| `PAI` | Paiement |
| `RMB` | Remboursement |
| `REV` | Reversement |
| `REC` | Réclamation |
| `DOC` | Document |

**Numéro de commande.** Depuis le 22 décembre 2026, la référence d'une commande est un numéro qui
suit, par exemple `DJ00001TO` : pays où se trouve le véhicule (code ISO, `DJ` s'il n'est pas
renseigné), compteur commun à toute la plateforme sur au moins cinq chiffres, deux premières lettres
de la marque (`X` pour une lettre manquante). Les commandes plus anciennes gardent leur `CMD-…`.
Le numéro laisse deviner combien de commandes ont été passées ; il ne donne accès à rien.

**Libellés traduisibles.** `labels` est un objet JSON de traductions, par exemple
`{"fr": "Camion", "en": "Truck", "zh": "卡车"}`. Un libellé absent en chinois s'affiche en anglais, sinon en
français. La liste des langues n'est pas figée dans le schéma (BD-11).

**Adresses e-mail.** Elles sont stockées sans espace autour et en minuscules. L'unicité ignore
donc la casse.

**Téléphones.** Format international : `+`, indicatif, numéro, sans espace (`+25377000000`).

**Rien n'est supprimé.** Toutes les clés étrangères sont en `ON DELETE RESTRICT` : une ligne
référencée ne peut pas être supprimée. On archive ou on désactive.

**Familles de règles écrites à la main** (migration `20261119070100_integrity_rules`) :

| Famille | Nom des règles | Effet |
|---------|----------------|-------|
| Ligne permanente | `<table>_permanent` | Aucune modification ni suppression de ligne. Une correction est une nouvelle ligne. |
| Ligne jamais supprimée | `<table>_no_delete` | La ligne se modifie selon ses propres règles, mais ne se supprime pas, même si rien ne la référence encore. |
| Colonne écrite une fois | `<table>_write_once` | Une colonne qui a une valeur la garde. Une colonne obligatoire ne change donc jamais ; une colonne facultative se remplit une fois (confirmation, exécution). Certaines colonnes facultatives sont figées dès la création, même vides. L'identifiant `id` ne change jamais. |
| État final | `<table>_final_status` | Une ligne arrivée dans un état final y reste. |
| Contrôle | `<table>_<sujet>_check`, `<table>_<sujet>_key` | Contrainte `CHECK` ou index unique, éventuellement partiel. |
| Garde | autres noms | Règle vérifiée par un déclencheur, quand elle porte sur plusieurs tables. |

Une écriture refusée renvoie le nom de la règle. `readConstraintViolation`
(`src/core/db/constraint-violation.ts`) le lit pour qu'un service réponde avec un message précis.

## 2. Énumérations

Chaque axe d'état a son propre type. Changer un état ne modifie jamais un autre.

| Type | Valeurs | Sens |
|------|---------|------|
| `user_role` | `CUSTOMER`, `SELLER`, `ADMIN` | Les trois rôles métier : client, vendeur, administrateur. Le visiteur anonyme n'est pas un rôle. |
| `user_status` | `ACTIVE`, `DISABLED` | État d'un compte de connexion. |
| `seller_application_status` | `RECEIVED`, `IN_REVIEW`, `INFO_REQUESTED`, `ACCEPTED`, `REJECTED` | Candidature : demande reçue, en vérification, complément demandé, acceptée, refusée. |
| `seller_invitation_status` | `SENT`, `CONSUMED`, `REVOKED` | Invitation : envoyée, utilisée, révoquée. Une invitation expirée est une invitation `SENT` dont `expires_at` est passé. |
| `otp_purpose` | `SELLER_INVITATION`, `EMAIL_VERIFICATION` | Usage d'un code à usage unique. |
| `seller_company_status` | `REGISTRATION_IN_PROGRESS`, `PENDING_VALIDATION`, `CHANGES_REQUESTED`, `ACTIVE`, `SUSPENDED`, `REJECTED` | État du compte vendeur : inscription en cours, validation finale en attente, corrections demandées, actif, suspendu, refusé. Seul `ACTIVE` publie et vend. |
| `payout_details_status` | `PENDING_VALIDATION`, `VALIDATED`, `REJECTED`, `REPLACED` | Coordonnées de reversement : à valider, validées, refusées, remplacées. |
| `vehicle_identifier_type` | `VIN`, `SERIAL_NUMBER` | Nature de l'identifiant d'une unité. |
| `attribute_data_type` | `TEXT`, `INTEGER`, `DECIMAL`, `BOOLEAN`, `OPTION` | Type d'un attribut de catalogue. |
| `publication_status` | `DRAFT`, `IN_REVIEW`, `APPROVED`, `HIDDEN`, `ARCHIVED` | Publication : brouillon, en examen, approuvé, masqué, archivé. |
| `commercial_status` | `AVAILABLE`, `RESERVED`, `SOLD` | Situation commerciale : disponible, réservé, vendu. |
| `vehicle_condition` | `NEW`, `USED` | Neuf ou occasion. |
| `listing_revision_status` | `DRAFT`, `SUBMITTED`, `APPROVED`, `CHANGES_REQUESTED`, `REJECTED` | Révision d'annonce : brouillon, soumise, approuvée, corrections demandées, refusée. |
| `listing_media_kind` | `PHOTO`, `INSPECTION_REPORT` | Photo ou rapport d'inspection. |
| `moderation_outcome` | `APPROVED`, `CHANGES_REQUESTED`, `REJECTED` | Décision de modération. |
| `quote_version_status` | `DRAFT`, `SENT`, `ACCEPTED`, `DECLINED`, `EXPIRED`, `WITHDRAWN` | Version de devis : brouillon, envoyée, acceptée, déclinée, expirée, retirée. |
| `customer_request_kind` | `INFORMATION`, `QUOTE`, `VISIT` | Demande d'un client : question, devis, visite ou essai (lot 13). |
| `customer_request_status` | `OPEN`, `ANSWERED`, `CLOSED` | Demande : en attente de l'équipe, répondue, close (finale). |
| `reservation_status` | `ACTIVE`, `CONVERTED`, `EXPIRED`, `CANCELLED` | Réservation : active, devenue commande, expirée, annulée. |
| `order_status` | `AWAITING_CONFIRMATION`, `AWAITING_PAYMENT`, `CONFIRMED`, `PREPARING`, `IN_DELIVERY`, `DELIVERED`, `CANCELLED` | Commande : en attente de confirmation, en attente de paiement, confirmée, en préparation, en livraison, livrée, annulée. Le statut financier n'est pas ici : il se calcule. |
| `payment_status` | `PENDING`, `CONFIRMED`, `REJECTED` | Paiement : déclaré ou justifié mais non reçu, encaissé, rejeté. |
| `refund_status` | `REQUESTED`, `IN_REVIEW`, `APPROVED`, `REJECTED`, `EXECUTED` | Remboursement : demandé, en examen, approuvé, refusé, exécuté. |
| `commission_rounding` | `HALF_UP`, `HALF_EVEN`, `UP`, `DOWN` | Mode d'arrondi d'une commission. Aucun n'est choisi par défaut (BD-01). |
| `ledger_entry_type` | `SALE`, `COMMISSION`, `REFUND`, `ADJUSTMENT` | Écriture vendeur : vente, commission, remboursement, ajustement. |
| `payout_status` | `NOT_ELIGIBLE`, `ELIGIBLE`, `HELD_FOR_REVIEW`, `APPROVED`, `IN_PROGRESS`, `EXECUTED`, `FAILED` | Reversement : non éligible, éligible, suspendu pour examen, approuvé, en cours, exécuté, échoué. |
| `delivery_status` | `TO_COLLECT`, `COLLECTED`, `IN_TRANSIT`, `ARRIVED`, `DELIVERY_SCHEDULED`, `DELIVERED`, `INCIDENT` | Étape logistique : à enlever, pris en charge, en transit, arrivé, livraison planifiée, livré, incident. |
| `delivery_incident_type` | `CUSTOMER_ABSENT`, `DELAY`, `TRANSPORT_INTERRUPTED`, `DAMAGE`, `NON_CONFORMING_VEHICLE`, `DELIVERY_REFUSED` | Incident : client absent, retard, transport interrompu, dommage, véhicule non conforme, livraison refusée. |
| `claim_status` | `OPEN`, `IN_REVIEW`, `AWAITING_REPLY`, `RESOLVED`, `CLOSED` | Réclamation : ouverte, en examen, en attente de réponse, résolue, clôturée. |
| `claim_channel` | `CUSTOMER`, `SELLER`, `INTERNAL` | Canal d'un message de réclamation (lot 19) : entre le client et l'équipe, entre le vendeur et l'équipe, note interne de l'équipe. |
| `document_type` | `QUOTE`, `ORDER_CONFIRMATION`, `PAYMENT_RECEIPT`, `INVOICE`, `CREDIT_NOTE`, `REFUND_RECEIPT`, `DELIVERY_NOTE`, `SELLER_STATEMENT` | Devis, confirmation de commande, justificatif d'encaissement, facture, avoir, justificatif de remboursement, bon de livraison, relevé vendeur. |
| `transition_entity_type` | `USER`, `SELLER_APPLICATION`, `SELLER_INVITATION`, `SELLER_COMPANY`, `PAYOUT_DETAILS`, `VEHICLE_PUBLICATION`, `VEHICLE_COMMERCIAL`, `LISTING_REVISION`, `QUOTE_VERSION`, `RESERVATION`, `ORDER`, `PAYMENT`, `REFUND`, `PAYOUT`, `CLAIM` | Objet dont `status_transitions` garde l'historique. |
| `session_scope` | `ACCOUNT`, `SELLER_ONBOARDING` | Nature d'une session : compte connecté par mot de passe, ou session restreinte d'une inscription vendeur, ouverte par le code à usage unique. |
| `outbox_status` | `PENDING`, `PROCESSING`, `DONE`, `FAILED` | Événement sortant : en attente, en cours, délivré, en échec. |
| `mail_category` | `SECURITY`, `OPERATIONAL` | Nature d'un e-mail (lot 21) : message de sécurité (code, invitation, lien de réinitialisation ; jamais dans le centre de notifications), ou message d'opération. |
| `email_delivery_status` | `PENDING`, `SENT`, `FAILED` | E-mail : en attente, accepté par le service d'envoi, dernier essai en échec. |

## 3. Référentiels

Aucune ligne de ces tables n'est créée par une migration.

### `currencies` — devises

Devises dans lesquelles un montant peut être exprimé. Le choix des devises relève de BD-11.

| Colonne | Type | Sens |
|---------|------|------|
| `code` | `char(3)` | Clé primaire. Code ISO 4217 : `DJF`, `USD`. |
| `minor_unit_digits` | `smallint` | Nombre de décimales : 0 pour le DJF, 2 pour l'USD. |
| `is_active` | `boolean` | Devise proposée aux nouvelles saisies. |

Règles : `currencies_code_format_check` (trois majuscules) ; `currencies_minor_unit_digits_check`
(entre 0 et 4) ; `currencies_write_once` (le code et le nombre de décimales ne changent jamais,
sinon tous les montants stockés changeraient de sens).

### `payment_methods` — moyens de paiement

Moyens par lesquels un client paie la plateforme. Décision BD-03 du 3 décembre 2026 : le mobile
money seul, en voie manuelle. Les lignes sont enregistrées par `pnpm payments:method` ; aucune
n’est livrée par les migrations.

| Colonne | Type | Sens |
|---------|------|------|
| `code` | `text` | Code technique unique (`payment_methods_code_key`). |
| `labels` | `jsonb` | Libellés traduisibles. |
| `instructions` | `jsonb?` | Ce que le client doit faire pour payer, par langue (numéro marchand…) ; français et anglais ensemble, chinois facultatif. Absent : l’équipe le communique (lot 15). |
| `is_active` | `boolean` | Moyen proposé. |

Règles : `payment_methods_code_format_check` ; `payment_methods_labels_check` ;
`payment_methods_instructions_check` (objet non vide quand il est présent).

### `platform_settings` — paramètres

Valeurs configurables : durées de l'invitation et du code, limites, puis règles commerciales une
fois décidées. Aucune valeur par défaut n'existe.

| Colonne | Type | Sens |
|---------|------|------|
| `key` | `text` | Clé primaire. Nom en minuscules, à points : `otp.max_attempts`. |
| `value` | `jsonb` | Valeur. |
| `updated_by_id` | `uuid?` | Administrateur auteur de la dernière modification → `users`. |

Règle : `platform_settings_key_format_check`.

Clés utilisées (lot 23) : `seller_onboarding.*` (invitation et code, CT-07), `sales.order_hold_hours`
(BD-05), et l'identité publique de la plateforme, absente tant que BD-12 n'est pas tranchée :
`platform.brand_name`, `platform.contact_email`, `platform.contact_phone`,
`platform.contact_address`. Une valeur vidée est supprimée. Aucun secret n'est jamais rangé ici :
clés, mots de passe et accès aux services restent dans l'environnement du serveur. Chaque
modification depuis l'administration laisse une trace d'audit avec l'auteur, la date, le motif et
les valeurs avant et après.

## 4. Identité

### `users` — comptes

Une personne qui peut se connecter. Un compte a un seul rôle, pour toujours. Les mots de passe et
les sessions arrivent au lot 04.

| Colonne | Type | Sens |
|---------|------|------|
| `email` | `text` | Adresse de connexion, unique (`users_email_key`). |
| `role` | `user_role` | Client, vendeur ou administrateur. |
| `status` | `user_status` | Compte actif ou désactivé. |
| `full_name` | `text` | Nom affiché. |
| `phone` | `text?` | Téléphone au format international. |
| `locale` | `text?` | Langue préférée : `fr`, `en` ou `zh` (chinois simplifié, 22 décembre 2026) (règle `users_locale_check`, lot 05). Vide tant que la personne n'a rien choisi ; renseignée à la connexion et par le sélecteur de langue. Sert à la langue des e-mails. |
| `email_verified_at` | `timestamptz?` | Instant de vérification de l'adresse. Absent : adresse non vérifiée. |
| `seller_company_id` | `uuid?` | Société du vendeur → `seller_companies`. Renseigné pour un vendeur, et pour lui seul. |

Règles : `users_email_normalized_check` ; `users_full_name_check` ; `users_phone_format_check` ;
`users_role_company_check` (un vendeur a une société, les autres n'en ont pas) ;
`users_write_once` (le rôle ne change jamais, et un compte vendeur ne change pas de société) ; `users_id_role_key` (sert à la clé étrangère de
`customer_profiles`).

### `customer_profiles` — profils client

Coordonnées de facturation et de livraison d'un client. La clé est celle du compte : partout
ailleurs, `customer_id` est ce `user_id`.

| Colonne | Type | Sens |
|---------|------|------|
| `user_id` | `uuid` | Clé primaire et compte du client → `users`. |
| `user_role` | `user_role` | Toujours `CUSTOMER`. Avec la clé étrangère sur (`user_id`, `user_role`), prouve que le compte est un client. |
| `billing_name` | `text?` | Nom de facturation. |
| `billing_address`, `billing_city`, `billing_country_code` | `text?`, `text?`, `char(2)?` | Adresse de facturation. |
| `delivery_address`, `delivery_city`, `delivery_country_code` | `text?`, `text?`, `char(2)?` | Adresse de livraison habituelle. |

Règles : `customer_profiles_role_check` ; `customer_profiles_user_id_user_role_fkey` (un profil
n'existe que pour un compte client) ; `customer_profiles_country_format_check` ;
`customer_profiles_write_once` (un profil reste attaché à son compte).

### `seller_applications` — candidatures vendeur

La demande publique « Devenir vendeur ». Ce qui a été soumis ne change plus.

| Colonne | Type | Sens |
|---------|------|------|
| `company_name` | `text` | Nom de la société. |
| `email` | `text` | E-mail professionnel. |
| `phone` | `text` | Téléphone avec indicatif. |
| `status` | `seller_application_status` | État de l'examen. |
| `locale` | `text?` | Langue de la page d'où vient la demande (`fr` ou `en`) ; les e-mails au candidat l'utilisent (lot 06). |
| `decided_by_id` | `uuid?` | Administrateur qui a accepté ou refusé → `users`. |
| `decided_at` | `timestamptz?` | Instant de la décision. |
| `decision_reason` | `text?` | Motif. Obligatoire pour un refus. |

Règles : `seller_applications_active_email_key` (une seule candidature non refusée par adresse) ;
`seller_applications_decision_check` (acceptée ou refusée exige auteur et date) ;
`seller_applications_rejection_reason_check` ; `seller_applications_company_name_check` ;
`seller_applications_email_normalized_check` ; `seller_applications_phone_format_check` ;
`seller_applications_write_once` (société, e-mail, téléphone et décision restent tels quels) ;
`seller_applications_no_delete` ; lot 06 : `seller_applications_locale_check`,
`seller_applications_final_status` (une candidature acceptée ou refusée le reste).

L'historique de ses états est dans `status_transitions` (type `SELLER_APPLICATION`) : premier état
sans auteur (dépôt depuis le site), puis chaque action d'un administrateur avec son motif.

### `seller_application_notes` — notes internes d'une candidature (lot 06)

Ce qu'un administrateur consigne d'un échange avec le candidat. Jamais envoyé au candidat, jamais
montré hors de l'administration.

| Colonne | Type | Sens |
|---------|------|------|
| `application_id` | `uuid` | Candidature → `seller_applications`. |
| `author_id` | `uuid` | Administrateur qui a écrit la note → `users`. |
| `channel` | `application_note_channel` | `PHONE`, `EMAIL`, `MEETING` ou `OTHER`. |
| `body` | `text` | Texte de la note. |
| `created_at` | `timestamptz` | Instant de l'écriture. |

Règles : `seller_application_notes_body_check` (non vide, 4 000 caractères au plus) ;
`seller_application_notes_permanent` (ni modifiée ni supprimée).

### `seller_company_documents` — pièces du dossier vendeur (lot 09)

Une pièce justificative envoyée par le vendeur (décision BD-07 : registre du commerce et pièce
d'identité du représentant obligatoires). Le fichier n'est lu que par un administrateur.

| Colonne | Type | Sens |
|---------|------|------|
| `seller_company_id` | `uuid` | Société → `seller_companies`. |
| `kind` | `seller_document_kind` | `COMMERCIAL_REGISTER`, `REPRESENTATIVE_ID` ou `OTHER`. |
| `stored_file_id` | `uuid` | Fichier privé → `stored_files` (unique). |
| `removed_at` | `timestamptz?` | Retrait par le vendeur ; la ligne et le fichier restent. |

Règles : `seller_company_documents_write_once` (société, type et fichier fixes ; un retrait est
définitif) ; `seller_company_documents_no_delete`.

### `seller_company_categories` — catégories déclarées (lot 09)

Les catégories de véhicules qu'une société déclare vendre dans son dossier. Clé primaire
(`seller_company_id`, `category_id`). Modifiable tant que le dossier l'est.

### `seller_invitations` — invitations

Le lien personnel envoyé après la première acceptation. Il est lié à une seule candidature.

| Colonne | Type | Sens |
|---------|------|------|
| `application_id` | `uuid` | Candidature concernée → `seller_applications`. |
| `token_hash` | `text` | Empreinte du jeton du lien. Le jeton lui-même n'est jamais stocké. Unique. |
| `status` | `seller_invitation_status` | Envoyée, utilisée ou révoquée. |
| `expires_at` | `timestamptz` | Fin de validité, calculée par l'application à partir d'une durée configurable (CT-07). |
| `created_by_id` | `uuid` | Administrateur qui a envoyé l'invitation → `users`. |
| `consumed_at` | `timestamptz?` | Instant d'utilisation. |
| `revoked_at`, `revoked_by_id` | `timestamptz?`, `uuid?` | Révocation et son auteur. |

Règles : `seller_invitations_live_application_key` (une seule invitation utilisable par
candidature) ; `seller_invitations_token_hash_key` ; `seller_invitations_token_hash_check` (au
moins 32 caractères : une empreinte, pas un jeton en clair) ; `seller_invitations_validity_check` ;
`seller_invitations_consumed_check` ; `seller_invitations_revoked_check` ;
`seller_invitations_write_once` (candidature, jeton, échéance, utilisation et révocation ne
changent plus : une invitation utilisée ou révoquée le reste) ; `seller_invitations_no_delete`.

### `otp_challenges` — codes à usage unique

Un code envoyé par e-mail. Seule son empreinte est stockée.

| Colonne | Type | Sens |
|---------|------|------|
| `purpose` | `otp_purpose` | Usage : invitation vendeur ou vérification d'adresse. |
| `invitation_id` | `uuid?` | Invitation concernée → `seller_invitations`. |
| `user_id` | `uuid?` | Compte concerné → `users`. |
| `email` | `text` | Adresse à laquelle le code a été envoyé. |
| `code_hash` | `text` | Empreinte du code. |
| `attempts` | `integer` | Essais déjà faits. |
| `max_attempts` | `integer` | Plafond d'essais, configurable (CT-07), sans valeur par défaut. |
| `expires_at` | `timestamptz` | Fin de validité, configurable, sans valeur par défaut. |
| `consumed_at` | `timestamptz?` | Instant de validation du code. |
| `invalidated_at` | `timestamptz?` | Instant où un nouveau code a remplacé celui-ci. |

Règles : `otp_challenges_code_hash_check` (au moins 32 caractères) ;
`otp_challenges_live_invitation_key` et `otp_challenges_live_user_key` (un seul code actif par
cible : envoyer un nouveau code oblige à invalider l'ancien) ; `otp_challenges_attempts_check` ;
`otp_challenges_target_check` (la cible correspond à l'usage) ; `otp_challenges_validity_check` ;
`otp_challenges_outcome_check` ; `otp_challenges_email_normalized_check` ;
`otp_challenges_write_once` (un code n'est ni remplacé, ni réactivé).

### `seller_companies` — sociétés vendeuses

Le vendeur. Son `status` est l'état du compte vendeur, distinct de la candidature et de
l'invitation.

| Colonne | Type | Sens |
|---------|------|------|
| `application_id` | `uuid` | Candidature d'origine → `seller_applications`. Unique : une candidature donne une société. |
| `status` | `seller_company_status` | État du compte vendeur. |
| `legal_name` | `text` | Raison sociale. |
| `trade_name` | `text?` | Nom commercial. |
| `country_code`, `address`, `city` | `char(2)?`, `text?`, `text?` | Pays et adresse. |
| `representative_name`, `representative_title` | `text?`, `text?` | Représentant et fonction. |
| `phone` | `text?` | Téléphone. |
| `contact_email` | `text` | Adresse vérifiée de la candidature. |
| `activity_description` | `text?` | Description de l'activité. |
| `submitted_at` | `timestamptz?` | Instant de soumission du dossier complet. |
| `activated_at`, `activated_by_id` | `timestamptz?`, `uuid?` | Validation finale et administrateur qui l'a faite. |

Les champs du dossier sont facultatifs en base parce qu'il se remplit en brouillon ; la liste des
champs et pièces exigés à la soumission relève de BD-07 et sera contrôlée au lot 09.

Règles : `seller_companies_application_id_key` ; `seller_companies_activation_check` (actif ou
suspendu exige la validation finale, avec auteur et date) ; `seller_companies_submission_check` ;
`seller_companies_legal_name_check` ; `seller_companies_contact_email_normalized_check` ;
`seller_companies_country_format_check` ; `seller_companies_phone_format_check` ;
`seller_companies_write_once` (candidature d'origine et activation : une société est activée une
seule fois) ; `seller_companies_no_delete`.

### `seller_payout_details` — coordonnées de reversement

Où un vendeur est payé. Données privées. Une modification est une nouvelle ligne à valider ; le
contenu d'une ligne ne change jamais, si bien qu'un reversement garde les coordonnées utilisées.

| Colonne | Type | Sens |
|---------|------|------|
| `seller_company_id` | `uuid` | Vendeur → `seller_companies`. |
| `status` | `payout_details_status` | À valider, validées, refusées ou remplacées. |
| `account_holder_name` | `text` | Titulaire du compte. |
| `institution_name` | `text` | Banque ou opérateur de paiement mobile. |
| `account_identifier` | `text` | Numéro de compte, IBAN ou numéro de portefeuille. |
| `additional_details` | `text?` | Précisions utiles au virement. |
| `validated_by_id`, `validated_at` | `uuid?`, `timestamptz?` | Administrateur et instant de la validation. |

Règles : `seller_payout_details_validated_company_key` (une seule version validée par vendeur) ;
`seller_payout_details_validation_check` ; `seller_payout_details_content_check` ;
`seller_payout_details_write_once` (tout le contenu, précisions comprises, est figé dès la
création : ce qu'un administrateur a validé est exactement ce qu'un reversement utilisera) ;
`seller_payout_details_no_delete` ; `seller_payout_details_id_seller_company_id_key` (sert à la
clé étrangère de `payouts`).

Après l'activation (lot 23), un vendeur actif demande un changement : une nouvelle ligne à valider
(une demande plus ancienne encore en attente passe à « remplacée »). L'équipe la valide (l'ancienne
version validée passe à « remplacée ») ou la refuse, avec un motif ; chaque étape est dans
`status_transitions` (`PAYOUT_DETAILS`) et `audit_logs`, sans les coordonnées elles-mêmes. Jusqu'à la
validation, les reversements utilisent la version validée.

## 5. Fichiers

### `stored_files` — fichiers privés

Un fichier du stockage privé. Le droit de le lire découle de la ligne qui le référence.

| Colonne | Type | Sens |
|---------|------|------|
| `storage_key` | `text` | Clé dans le stockage, construite par l'application. Unique (`stored_files_storage_key_key`). |
| `content_type` | `text` | Type du contenu. |
| `byte_size` | `bigint` | Taille en octets. |
| `original_name` | `text?` | Nom du fichier chez l'utilisateur, pour l'affichage. |
| `uploaded_by_id` | `uuid?` | Compte qui a déposé le fichier → `users`. Absent pour un fichier généré par la plateforme. |

Règles : `stored_files_storage_key_check` ; `stored_files_content_type_check` ;
`stored_files_byte_size_check` ; `stored_files_write_once`.

## 6. Catalogue

### `vehicle_categories` — catégories

Un genre de véhicule avec son propre formulaire. Référentiel modifiable par un administrateur
(BD-08).

| Colonne | Type | Sens |
|---------|------|------|
| `code` | `text` | Code unique : `car-suv`, `machinery`. |
| `labels` | `jsonb` | Libellés traduisibles. |
| `identifier_type` | `vehicle_identifier_type` | Identifiant attendu : VIN ou numéro de série. |
| `sort_order` | `integer` | Ordre d'affichage. |
| `is_active` | `boolean` | Catégorie proposée. |

Règles : `vehicle_categories_code_key` ; `vehicle_categories_code_format_check` ;
`vehicle_categories_labels_check`.

### `attribute_definitions` — attributs typés

Une caractéristique : kilométrage, charge utile, carrosserie. Un attribut retiré est désactivé,
jamais supprimé : les véhicules existants restent lisibles.

| Colonne | Type | Sens |
|---------|------|------|
| `code` | `text` | Code unique : `mileage_km`. |
| `labels` | `jsonb` | Libellés traduisibles. |
| `data_type` | `attribute_data_type` | Type de la valeur. |
| `unit` | `text?` | Unité affichée : km, kg, cm3, h. |
| `is_active` | `boolean` | Attribut proposé aux nouvelles saisies. |

Règles : `attribute_definitions_code_key` ; `attribute_definitions_code_format_check` ;
`attribute_definitions_labels_check` ; `attribute_definitions_unit_check` ;
`attribute_definitions_id_data_type_key` (sert à la clé étrangère des valeurs).

### `attribute_options` — choix d'un attribut

Un choix permis pour un attribut de type `OPTION`.

| Colonne | Type | Sens |
|---------|------|------|
| `attribute_definition_id` | `uuid` | Attribut → `attribute_definitions`. |
| `code` | `text` | Code du choix, unique dans l'attribut. |
| `labels` | `jsonb` | Libellés traduisibles. |
| `sort_order` | `integer` | Ordre d'affichage. |
| `is_active` | `boolean` | Choix proposé. |

Règles : `attribute_options_attribute_definition_id_code_key` ;
`attribute_options_code_format_check` ; `attribute_options_labels_check` ;
`attribute_options_id_attribute_definition_id_key` (sert à la clé étrangère des valeurs).

### `category_attributes` — champs d'une catégorie

Quels attributs le formulaire d'une catégorie demande.

| Colonne | Type | Sens |
|---------|------|------|
| `category_id` | `uuid` | Catégorie → `vehicle_categories`. |
| `attribute_definition_id` | `uuid` | Attribut → `attribute_definitions`. |
| `is_required` | `boolean` | Champ obligatoire à la soumission. |
| `is_filterable` | `boolean` | Champ proposé comme filtre du catalogue. |
| `sort_order` | `integer` | Ordre dans le formulaire. |
| `is_active` | `boolean` | Champ proposé. |

Règle : `category_attributes_category_id_attribute_definition_id_key`.

### `vehicles` — unités physiques

Une unité physique, qui appartient à un seul vendeur pour toujours. Deux véhicules identiques sont
deux lignes. La publication et la situation commerciale sont deux états indépendants ; l'état
logistique est porté par `deliveries`.

| Colonne | Type | Sens |
|---------|------|------|
| `reference` | `text` | Référence publique `VEH-…`. Unique. |
| `seller_company_id` | `uuid` | Vendeur propriétaire → `seller_companies`. |
| `category_id` | `uuid` | Catégorie → `vehicle_categories`. |
| `identifier_type` | `vehicle_identifier_type` | VIN ou numéro de série. |
| `identifier` | `text?` | VIN ou numéro de série, en majuscules. Peut manquer tant que le véhicule est un brouillon. |
| `publication_status` | `publication_status` | État de publication. |
| `commercial_status` | `commercial_status` | Situation commerciale. |
| `current_revision_id` | `uuid?` | Révision approuvée que le public voit → `listing_revisions`. Une proposition en attente n'y figure jamais. |

Règles : `vehicles_write_once` (référence et vendeur ne changent jamais) ;
`vehicles_seller_identifier_key` (un vendeur ne saisit pas deux fois la même unité, brouillons
compris) ; `vehicles_published_vin_key` (un VIN n'est soumis ou publié qu'une fois, tous vendeurs
confondus) ; `vehicles_vin_format_check` (17 caractères, sans I, O ni Q, pour un VIN seulement) ;
`vehicles_identifier_format_check` (majuscules, sans espace) ; `vehicles_identifier_required_check`
(obligatoire hors brouillon) ; `vehicles_published_revision_check` (un véhicule approuvé a une
révision publique) ; `vehicles_current_revision_id_id_fkey` (la révision publique est une révision
de ce véhicule) ; `vehicles_current_revision_approved` (et elle est approuvée) ; `vehicles_reference_format_check` ; `vehicles_id_seller_company_id_key` (sert
aux clés étrangères des devis et des commandes).

### `listing_revisions` — révisions d'annonce

Une version du contenu d'une annonce. Le vendeur modifie un brouillon, le soumet, un
administrateur décide. Seule une révision approuvée devient publique.

| Colonne | Type | Sens |
|---------|------|------|
| `vehicle_id` | `uuid` | Véhicule → `vehicles`. |
| `revision_number` | `integer` | Numéro de la révision, unique par véhicule. |
| `status` | `listing_revision_status` | État de la révision. |
| `seller_reference` | `text?` | Référence interne du vendeur. |
| `brand`, `model` | `text?`, `text?` | Marque et modèle. |
| `model_year` | `smallint?` | Année. |
| `condition` | `vehicle_condition?` | Neuf ou occasion. |
| `description` | `text?` | Description. |
| `known_defects` | `text?` | Défauts connus. |
| `price_amount_minor`, `currency_code` | `bigint?`, `char(3)?` | Prix et sa devise → `currencies`. |
| `location_city`, `location_country_code` | `text?`, `char(2)?` | Localisation du véhicule. |
| `submitted_at` | `timestamptz?` | Instant de soumission. |
| `created_by_id` | `uuid` | Auteur de la révision → `users`. |

Règles : `listing_revisions_open_vehicle_key` (une seule révision de travail, brouillon ou
soumise, par véhicule) ; `listing_revisions_vehicle_id_revision_number_key` ;
`listing_revisions_submitted_check` (hors brouillon : un prix et une date de soumission ; les
autres champs obligatoires dépendent de la catégorie, BD-08, et sont contrôlés par le formulaire) ;
`listing_revisions_final_status` (une révision approuvée, refusée ou renvoyée en correction garde
sa décision : une correction est une nouvelle révision) ; `listing_revisions_price_check` (un prix a toujours sa devise et est positif) ;
`listing_revisions_number_check` ; `listing_revisions_year_check` ;
`listing_revisions_country_format_check` ; `listing_revisions_write_once` (véhicule, numéro et
auteur) ; `listing_revisions_id_vehicle_id_key` (sert aux clés étrangères).

### `listing_attribute_values` — valeurs d'attributs

La valeur d'un attribut dans une révision, rangée dans la colonne de son type.

| Colonne | Type | Sens |
|---------|------|------|
| `listing_revision_id` | `uuid` | Révision → `listing_revisions`. |
| `attribute_definition_id` | `uuid` | Attribut → `attribute_definitions`. |
| `data_type` | `attribute_data_type` | Copie du type de l'attribut, tenue égale par la clé étrangère. |
| `value_text` | `text?` | Valeur d'un attribut `TEXT`. |
| `value_integer` | `bigint?` | Valeur d'un attribut `INTEGER`. |
| `value_decimal` | `numeric(18,4)?` | Valeur d'un attribut `DECIMAL`. |
| `value_boolean` | `boolean?` | Valeur d'un attribut `BOOLEAN`. |
| `option_id` | `uuid?` | Choix d'un attribut `OPTION` → `attribute_options`. |

Règles : `listing_attribute_values_typed_check` (seule la colonne du type est remplie) ;
`listing_attribute_values_attribute_type_fkey` (le type déclaré est celui de l'attribut) ;
`listing_attribute_values_option_attribute_fkey` (le choix appartient à cet attribut) ;
`listing_attribute_values_revision_attribute_key` (une valeur par attribut et par révision).

### `listing_media` — médias

Une photo ou un rapport d'inspection attaché à une révision.

| Colonne | Type | Sens |
|---------|------|------|
| `listing_revision_id` | `uuid` | Révision → `listing_revisions`. |
| `file_id` | `uuid` | Fichier → `stored_files`. |
| `kind` | `listing_media_kind` | Photo ou rapport d'inspection. |
| `position` | `integer` | Ordre d'affichage. |

Règles : `listing_media_listing_revision_id_file_id_key` ; `listing_media_position_check`.

### `moderation_decisions` — décisions de modération

La décision d'un administrateur sur une révision soumise. Ligne permanente.

| Colonne | Type | Sens |
|---------|------|------|
| `listing_revision_id` | `uuid` | Révision jugée → `listing_revisions`. Unique : une décision par révision. |
| `outcome` | `moderation_outcome` | Approuvée, corrections demandées ou refusée. |
| `reason` | `text?` | Motif. Obligatoire sauf approbation. |
| `reviewer_id` | `uuid` | Administrateur → `users`. |

Règles : `moderation_decisions_listing_revision_id_key` ; `moderation_decisions_reason_check` ;
`moderation_decisions_permanent`.

## 7. Commerce

### `customer_requests` — demandes des clients (lot 13)

Une question, une demande de devis ou une demande de visite ou d'essai d'un client sur un
véhicule. Une demande ne bloque jamais le véhicule (COM-03). Ligne jamais supprimée.

| Colonne | Type | Sens |
|---------|------|------|
| `reference` | `text` | Référence publique `DEM-…`. Unique. |
| `customer_id` | `uuid` | Client → `customer_profiles`. |
| `vehicle_id` | `uuid` | Véhicule → `vehicles`. |
| `seller_company_id` | `uuid` | Vendeur propriétaire du véhicule. |
| `kind` | `customer_request_kind` | `INFORMATION`, `QUOTE` ou `VISIT`. |
| `status` | `customer_request_status` | `OPEN` (attend l'équipe), `ANSWERED`, `CLOSED` (final). |
| `preferred_slots` | `text?` | Disponibilités du client, pour une visite seulement. |

Règles : `customer_requests_reference_format_check` ; `customer_requests_preferred_slots_check`
(présentes pour une visite, absentes sinon) ; `customer_requests_write_once` (référence, client,
véhicule, vendeur, type et disponibilités fixes) ; `customer_requests_final_status` ;
`customer_requests_no_delete` ; `customer_requests_id_customer_id_vehicle_id_key` (sert à la clé
étrangère des devis).

### `request_messages` — échanges d'une demande (lot 13)

Les messages d'une demande, dans l'ordre : le premier message du client, les réponses de l'équipe,
une modification demandée sur une version de devis. Permanents.

| Colonne | Type | Sens |
|---------|------|------|
| `request_id` | `uuid` | Demande → `customer_requests`. |
| `author_id` | `uuid` | Auteur → `users`. |
| `from_customer` | `boolean` | Vrai quand le client a écrit, faux pour l'équipe. |
| `body` | `text` | Le message, 4 000 caractères au plus. |
| `quote_version_id` | `uuid?` | Version de devis dont parle le message. |

Règles : `request_messages_body_check` ; `request_messages_permanent` ; `request_messages_author`
(le client de la demande écrit comme client, un administrateur pour l'équipe) ;
`request_messages_quote_version` (la version appartient au devis de cette demande).

### `quotes` — devis

Un devis pour un client et un véhicule. Ses conditions vivent dans des versions numérotées. Ligne
permanente.

| Colonne | Type | Sens |
|---------|------|------|
| `reference` | `text` | Référence publique `DEV-…`. Unique. |
| `customer_id` | `uuid` | Client → `customer_profiles`. |
| `vehicle_id` | `uuid` | Véhicule → `vehicles`. |
| `seller_company_id` | `uuid` | Vendeur propriétaire du véhicule. |
| `request_id` | `uuid?` | Demande à laquelle répond le devis (lot 13) : même client, même véhicule. Un devis par demande. |

Règles : `quotes_vehicle_id_seller_company_id_fkey` (le vendeur du devis est le propriétaire du
véhicule) ; `quotes_customer_id_fkey` (le destinataire est un client) ;
`quotes_request_id_customer_id_vehicle_id_fkey` ; `quotes_request_id_key` ; `quotes_reference_key` ;
`quotes_reference_format_check` ; `quotes_permanent` ; `quotes_id_customer_id_vehicle_id_key` (sert
à la clé étrangère des commandes).

### `quote_versions` — versions de devis

Une révision d'un devis : prix, devise, frais, validité, modalités.

| Colonne | Type | Sens |
|---------|------|------|
| `quote_id` | `uuid` | Devis → `quotes`. |
| `version_number` | `integer` | Numéro de version, unique par devis. |
| `status` | `quote_version_status` | État de la version. |
| `currency_code` | `char(3)` | Devise → `currencies`. |
| `vehicle_price_amount_minor` | `bigint` | Prix du véhicule. |
| `discount_amount_minor` | `bigint` | Remise, 0 par défaut. |
| `valid_until` | `timestamptz?` | Fin de validité de l'offre. |
| `payment_terms` | `text?` | Modalités de règlement. |
| `delivery_terms` | `text?` | Modalités de livraison. |
| `created_by_id` | `uuid` | Administrateur auteur → `users`. |
| `sent_at` | `timestamptz?` | Instant d'envoi au client. |
| `accepted_at` | `timestamptz?` | Instant d'acceptation. |

Le total n'est pas stocké : prix, moins remise, plus frais.

Règles : `quote_versions_quote_id_version_number_key` ; `quote_versions_sent_quote_key` (une seule
version ouverte au client) ; `quote_versions_accepted_quote_key` (une seule version acceptée) ;
`quote_versions_amounts_check` (prix positif, remise entre 0 et le prix) ;
`quote_versions_sent_check` ; `quote_versions_accepted_check` ; `quote_versions_number_check` ;
`quote_versions_write_once` (devis, numéro, auteur, envoi et acceptation) ;
`quote_versions_no_delete` ; `quote_versions_final_status` (une version acceptée, refusée, expirée
ou remplacée le reste, lot 13) ; `quote_versions_id_currency_code_key` et
`quote_versions_id_quote_id_currency_code_key` (servent aux clés étrangères des frais et des
commandes).

### `quote_version_fees` — frais d'un devis

Un frais d'une version de devis, dans la devise de cette version.

| Colonne | Type | Sens |
|---------|------|------|
| `quote_version_id` | `uuid` | Version → `quote_versions`. |
| `currency_code` | `char(3)` | Devise, celle de la version. |
| `label` | `text` | Libellé du frais. |
| `amount_minor` | `bigint?` | Montant. Absent tant qu'un frais obligatoire est inconnu : le devis n'a alors pas de total définitif. |
| `position` | `integer` | Ordre d'affichage. |

Règles : `quote_version_fees_quote_version_id_currency_code_fkey` (même devise que la version) ;
`quote_version_fees_amount_check` (jamais négatif) ; `quote_version_fees_label_check`.

### `reservations` — réservations

Le blocage d'un véhicule pour un client, pour une durée limitée. Décision BD-05 du 2 décembre
2026 : l'acceptation d'un devis crée la commande et une réservation de 72 heures, sans acompte ; la
durée est le paramètre `sales.order_hold_hours` de `platform_settings` (`pnpm settings:sales`).

| Colonne | Type | Sens |
|---------|------|------|
| `vehicle_id` | `uuid` | Véhicule → `vehicles`. |
| `customer_id` | `uuid` | Client → `customer_profiles`. |
| `status` | `reservation_status` | Active, devenue commande, expirée ou annulée. |
| `expires_at` | `timestamptz` | Fin du blocage, calculée par l'application à partir de la durée validée. Sans valeur par défaut. |

Règles : `reservations_active_vehicle_key` (une seule réservation active par véhicule) ;
`reservations_vehicle_not_ordered` (pas de réservation sur un véhicule qui a une commande en
cours) ; `reservations_validity_check` ; `reservations_write_once` (véhicule et client) ;
`reservations_no_delete` ; `reservations_final_status` (une réservation terminée ne redémarre
jamais, lot 14) ;
`reservations_id_vehicle_id_customer_id_key` (sert à la clé étrangère des commandes).

### `orders` — commandes

La vente d'un véhicule à un client. Les parties, le prix et les conditions y sont figés au moment
de l'achat : une modification ultérieure du catalogue ou d'un profil ne les atteint pas.

| Colonne | Type | Sens |
|---------|------|------|
| `reference` | `text` | Numéro de commande `DJ00001TO`, ou `CMD-…` avant le 22 décembre 2026. Unique. |
| `customer_id` | `uuid` | Client → `customer_profiles`. |
| `vehicle_id` | `uuid` | Véhicule vendu → `vehicles`. Une commande porte sur une seule unité (BD-09). |
| `seller_company_id` | `uuid` | Vendeur au moment de la vente → `seller_companies`. |
| `listing_revision_id` | `uuid` | Révision approuvée qui a été vendue → `listing_revisions`. |
| `reservation_id` | `uuid?` | Réservation du même client sur ce véhicule, si la commande en découle → `reservations`. |
| `quote_id` | `uuid?` | Devis dont la commande découle → `quotes`. Il a été fait pour ce client et ce véhicule. |
| `quote_version_id` | `uuid?` | Version acceptée de ce devis → `quote_versions`, dans la devise de la commande. Unique : une version donne une commande. |
| `status` | `order_status` | État de la commande. |
| `currency_code` | `char(3)` | Devise de la vente → `currencies`. |
| `vehicle_price_amount_minor` | `bigint` | Prix du véhicule, figé. |
| `discount_amount_minor` | `bigint` | Remise, figée. |
| `vehicle_snapshot` | `jsonb` | Description de l'unité telle que vendue. |
| `seller_snapshot` | `jsonb` | Identité du vendeur au moment de la vente. |
| `customer_snapshot` | `jsonb` | Coordonnées de contact, de facturation et de livraison au moment de l'achat. |
| `terms_snapshot` | `jsonb` | Conditions de règlement et de livraison acceptées. |
| `terms_accepted_at` | `timestamptz` | Instant d'acceptation des conditions. |
| `idempotency_key` | `text?` | Clé de la requête d'origine. Unique : rejouer la requête ne crée pas une seconde commande. |

Le montant commandé n'est pas stocké : prix, moins remise, plus les lignes de `order_fees`.

Règles : `orders_active_vehicle_key` (une seule commande non annulée par véhicule) ;
`orders_vehicle_not_reserved_by_other` (pas de commande sur un véhicule réservé par un autre
client) ; `orders_vehicle_id_seller_company_id_fkey` (le vendeur de la commande est le
propriétaire du véhicule) ; `orders_listing_revision_id_vehicle_id_fkey` (la révision vendue est
une révision de ce véhicule) ; `orders_reservation_id_vehicle_id_customer_id_fkey` (la réservation
est celle du même client pour le même véhicule) ; `orders_customer_id_fkey` (l'acheteur est un
client) ; `orders_quote_id_customer_id_vehicle_id_fkey` (le devis cité a été fait pour ce client et
ce véhicule) ; `orders_quote_version_id_quote_id_currency_code_fkey` (la version citée est une
version de ce devis, dans la devise de la commande) ; `orders_quote_check` (devis et version sont
cités ensemble) ; `orders_quote_version_accepted` (la version citée a été acceptée par le client) ;
`orders_listing_revision_approved` (on ne vend qu'une révision approuvée) ;
`orders_write_once` (tout sauf `status` : parties, véhicule, prix, instantanés ; réservation et
devis sont figés dès l'achat, même absents) ; `orders_no_delete` ; `orders_status_transition` (les états
d'une commande suivent l'ordre de COM-07 ; `DELIVERED` et `CANCELLED` sont finaux, lot 14 ; depuis
le lot 19, une commande payée s'annule jusqu'à la remise, en livraison comprise) ;
`orders_amounts_check` ; `orders_snapshots_check` ; `orders_reference_key` ;
`orders_reference_format_check` ; `orders_running_number_key` (deux commandes n'ont jamais le même
numéro qui suit, même avec un pays ou une marque différents) ; `orders_quote_version_id_key` ; `orders_idempotency_key_key` ;
`orders_id_currency_code_key`, `orders_id_seller_company_id_currency_code_key` et
`orders_id_customer_id_key` (servent aux clés étrangères des paiements, des écritures et des
réclamations).

### `order_number_counters` — compteur des commandes

Une seule ligne, `orders` : le dernier numéro attribué. Elle est créée par la première commande et
verrouillée jusqu'à la fin de la transaction qui crée la commande : deux commandes simultanées se
suivent, et une commande refusée ne laisse pas de trou. Migration `20261222090000_order_numbers`.

| Colonne | Type | Sens |
|---------|------|------|
| `id` | `text` | Toujours `orders` (`order_number_counters_single_check`). |
| `last_number` | `integer` | Dernier numéro attribué, à partir de 1 (`order_number_counters_positive_check`). |

### `order_fees` — frais d'une commande

Un frais figé sur une commande, dans la devise de cette commande. Ligne permanente.

| Colonne | Type | Sens |
|---------|------|------|
| `order_id` | `uuid` | Commande → `orders`. |
| `currency_code` | `char(3)` | Devise, celle de la commande. |
| `label` | `text` | Libellé du frais. |
| `amount_minor` | `bigint` | Montant. |
| `position` | `integer` | Ordre d'affichage. |

Règles : `order_fees_order_id_currency_code_fkey` (même devise que la commande) ;
`order_fees_amount_check` ; `order_fees_label_check` ; `order_fees_permanent`.

## 8. Finance

### `payments` — paiements

L'argent que le client verse à la plateforme pour une commande, dans la devise de cette commande.
Un justificatif n'est pas un encaissement : seul un administrateur rend un paiement `CONFIRMED`.

| Colonne | Type | Sens |
|---------|------|------|
| `reference` | `text` | Référence publique `PAI-…`. Unique. |
| `order_id` | `uuid` | Commande payée → `orders`. |
| `currency_code` | `char(3)` | Devise, celle de la commande. |
| `amount_minor` | `bigint` | Montant. |
| `payment_method_id` | `uuid` | Moyen de paiement → `payment_methods`. |
| `status` | `payment_status` | En attente, encaissé ou rejeté. |
| `external_reference` | `text?` | Référence de la banque ou du prestataire. |
| `idempotency_key` | `text?` | Clé de la requête d'origine. Unique. |
| `proof_file_id` | `uuid?` | Justificatif déposé → `stored_files`. |
| `recorded_by_id` | `uuid` | Compte qui a déclaré ou saisi le paiement → `users`. |
| `confirmed_by_id`, `confirmed_at` | `uuid?`, `timestamptz?` | Administrateur qui a confirmé la réception des fonds, et quand. |

Le montant encaissé d'une commande n'est pas stocké : c'est la somme de ses paiements `CONFIRMED`.

Règles : `payments_confirmation_check` (`CONFIRMED` exige auteur et date, et réciproquement) ;
`payments_confirmed_reference_check` (pas d'encaissement sans référence) ;
`payments_method_external_reference_key` (la même référence n'est pas enregistrée deux fois pour
un moyen de paiement, sauf si le premier enregistrement a été rejeté) ;
`payments_order_id_currency_code_fkey` (même devise que la commande) ; `payments_amount_check`
(positif) ; `payments_external_reference_check` ; `payments_idempotency_key_key` ;
`payments_reference_key` ; `payments_reference_format_check` ; `payments_write_once` (commande,
montant, devise, moyen, référence, justificatif et confirmation : un paiement confirmé le reste) ;
`payments_no_delete` ; `payments_final_status` (confirmé ou refusé est définitif, lot 15) ;
`payments_id_order_id_currency_code_key` (sert à la clé étrangère des
remboursements).

### `refunds` — remboursements

L'argent rendu au client à partir d'un paiement confirmé, dans la devise de ce paiement. Annuler
une commande ne crée aucun remboursement ; approuver un remboursement ne l'exécute pas.

| Colonne | Type | Sens |
|---------|------|------|
| `reference` | `text` | Référence publique `RMB-…`. Unique. |
| `payment_id` | `uuid` | Paiement remboursé → `payments`. |
| `order_id` | `uuid` | Commande de ce paiement. |
| `currency_code` | `char(3)` | Devise, celle du paiement. |
| `amount_minor` | `bigint` | Montant, partiel ou total. |
| `status` | `refund_status` | Demandé, en examen, approuvé, refusé ou exécuté. |
| `reason` | `text` | Motif. |
| `claim_id` | `uuid?` | Réclamation d'origine → `claims`, sur la même commande. |
| `idempotency_key` | `text?` | Clé de la requête d'origine. Unique. |
| `requested_by_id` | `uuid` | Auteur de la demande → `users`. |
| `approved_by_id`, `approved_at` | `uuid?`, `timestamptz?` | Responsable de la décision, et quand. |
| `executed_by_id`, `executed_at` | `uuid?`, `timestamptz?` | Administrateur qui a exécuté le remboursement, et quand. |
| `execution_reference` | `text?` | Référence du virement de remboursement. Unique. |
| `proof_file_id` | `uuid?` | Preuve du transfert → `stored_files` (lot 19). Exigée par le module à l'exécution ; lisible par le client de la commande. |

Le montant remboursé n'est pas stocké : c'est la somme des remboursements `EXECUTED`.

Règles : `refunds_payment_confirmed` (seul un paiement confirmé se rembourse) ;
`refunds_within_payment` (la somme des remboursements non refusés d'un paiement ne dépasse pas ce
paiement) ; `refunds_approval_check` (approuvé ou exécuté exige le responsable et la date) ;
`refunds_execution_check` (`EXECUTED` exige auteur, date et référence, et réciproquement) ;
`refunds_execution_reference_key` (un virement n'exécute qu'un remboursement) ;
`refunds_payment_id_order_id_currency_code_fkey` (commande et devise sont celles du paiement) ;
`refunds_claim_id_order_id_fkey` (la réclamation citée porte sur la même commande) ;
`refunds_amount_check` ; `refunds_reason_check` ;
`refunds_idempotency_key_key` ; `refunds_reference_key` ; `refunds_reference_format_check` ;
`refunds_write_once` (paiement, montant, approbation, exécution et, depuis le lot 19, preuve : un
remboursement exécuté le reste, et ne s'exécute pas deux fois) ; `refunds_status_transition`
(lot 19 : demandé → en examen → approuvé → exécuté ; refus ou retrait possible jusqu'à
l'exécution ; exécuté et refusé sont finaux) ; `refunds_proof_file_id_fkey` (lot 19) ; `refunds_no_delete` (un remboursement supprimé libérerait
le plafond de son paiement) ; `refunds_id_order_id_key` (sert à la clé étrangère des écritures).

Lot 19 (BD-06) : l'équipe demande un remboursement (avec une clé d'idempotence), le vérifie, l'approuve,
puis enregistre le transfert fait hors de la plateforme, du montant approuvé, avec sa référence et sa
preuve. Un échec de transfert est une ligne du journal d'audit (`aftersales.refund.execution_failed`) ;
le remboursement reste approuvé. Aucun frais n'est retenu. Le client ne lit « Remboursé » qu'une fois
le remboursement exécuté.

### `commission_rules` — règles de commission

Une règle : celle de la plateforme, ou une exception pour un vendeur. Un nouveau taux est une
nouvelle ligne. Ligne permanente. Depuis le lot 16 (BD-01 du 3 décembre 2026), l'équipe enregistre
le taux dans `/admin/commissions` ; base après remise, frais exclus, arrondi `HALF_UP` sont écrits
avec lui. La règle en vigueur pour une vente est la dernière exception du vendeur déjà commencée,
sinon la dernière règle de la plateforme déjà commencée.

| Colonne | Type | Sens |
|---------|------|------|
| `seller_company_id` | `uuid?` | Vendeur concerné → `seller_companies`. Absent : règle par défaut. |
| `rate_percent` | `numeric(7,4)` | Taux en pourcentage. |
| `applies_after_discount` | `boolean` | La base est le prix après remise. |
| `includes_fees` | `boolean` | Les frais font partie de la base. |
| `rounding_mode` | `commission_rounding` | Mode d'arrondi. |
| `effective_from` | `timestamptz` | Début d'application. |
| `created_by_id` | `uuid` | Administrateur auteur → `users`. |

Aucune de ces colonnes n'a de valeur par défaut : la base ne choisit ni taux, ni base, ni arrondi.

Règles : `commission_rules_rate_check` (entre 0 et 100) ;
`commission_rules_default_effective_key` et `commission_rules_seller_effective_key` (une règle par
périmètre et par date de début) ; `commission_rules_permanent`.

### `commission_snapshots` — commissions figées

La commission appliquée à une vente : taux, base et montants figés. Une règle ultérieure ne la
recalcule pas ; une correction passe par une écriture d'ajustement. Ligne permanente.

| Colonne | Type | Sens |
|---------|------|------|
| `order_id` | `uuid` | Vente → `orders`. Unique : une commission par vente. |
| `seller_company_id` | `uuid` | Vendeur de la vente. |
| `currency_code` | `char(3)` | Devise de la vente. |
| `commission_rule_id` | `uuid` | Règle appliquée → `commission_rules`. |
| `rate_percent` | `numeric(7,4)` | Taux appliqué, copié de la règle. |
| `applies_after_discount`, `includes_fees` | `boolean`, `boolean` | Base appliquée, copiée de la règle. |
| `rounding_mode` | `commission_rounding` | Arrondi appliqué, copié de la règle. |
| `base_amount_minor` | `bigint` | Base de calcul. |
| `commission_amount_minor` | `bigint` | Commission. |

Règles : `commission_snapshots_order_id_key` ; `commission_snapshots_order_seller_currency_fkey`
(vendeur et devise sont ceux de la vente) ; `commission_snapshots_amounts_check` (commission entre
0 et la base) ; `commission_snapshots_rate_check` ; `commission_snapshots_permanent` ;
`commission_snapshots_id_order_id_key` (sert à la clé étrangère des écritures) ;
`commission_snapshots_rule_match` (lot 16 : la commission copie exactement sa règle, et cette règle
est celle de la plateforme ou du vendeur de la vente).

Écrite à la confirmation du paiement de la vente (lot 16), dans la même transaction.

### `seller_ledger_entries` — écritures vendeur

Une ligne du compte d'un vendeur. Positive : due au vendeur. Négative : due par le vendeur. Ligne
permanente : une correction est une nouvelle ligne d'ajustement. Les soldes se calculent à partir
de ces lignes et ne sont jamais stockés.

| Colonne | Type | Sens |
|---------|------|------|
| `seller_company_id` | `uuid` | Vendeur → `seller_companies`. |
| `currency_code` | `char(3)` | Devise → `currencies`. |
| `entry_type` | `ledger_entry_type` | Vente, commission, remboursement ou ajustement. |
| `amount_minor` | `bigint` | Montant signé. |
| `order_id` | `uuid?` | Vente concernée → `orders`. |
| `commission_snapshot_id` | `uuid?` | Commission figée → `commission_snapshots`. |
| `refund_id` | `uuid?` | Remboursement → `refunds`. |
| `description` | `text?` | Explication. Obligatoire pour un ajustement. |
| `created_by_id` | `uuid?` | Auteur → `users`. Absent pour une ligne écrite par la plateforme elle-même. |

Règles : `seller_ledger_entries_permanent` ; `seller_ledger_entries_sign_check` (vente positive,
commission et remboursement négatifs, ajustement non nul) ; `seller_ledger_entries_links_check`
(chaque nature de ligne nomme son objet) ; `seller_ledger_entries_adjustment_check` (un ajustement
a un motif) ; `seller_ledger_entries_commission_snapshot_id_order_id_fkey` et
`seller_ledger_entries_refund_id_order_id_fkey` (la commission ou le remboursement cité est celui de
la même vente) ; `seller_ledger_entries_sale_order_key`,
`seller_ledger_entries_commission_order_key` et `seller_ledger_entries_refund_key` (une vente, une
commission ou un remboursement ne s'écrit qu'une fois) ;
`seller_ledger_entries_order_seller_currency_fkey` (une ligne de vente a le vendeur et la devise de
la vente) ; `seller_ledger_entries_id_seller_company_id_currency_code_key` (sert à la clé étrangère
des affectations) ; `seller_ledger_entries_commission_amount` (lot 16 : une ligne de commission
retient exactement la commission figée) ; `seller_ledger_entries_refund_executed` (lot 19 : une
ligne de remboursement exige un remboursement exécuté).

Lot 16 : la confirmation d'un paiement écrit la vente (prix après remise ; les frais du devis
restent à la plateforme) et la commission (absente à 0 %). L'équipe ajoute des ajustements avec
motif depuis `/admin/commissions/<vendeur>`.

Lot 19 (BD-06) : l'exécution d'un remboursement écrit une seule ligne `REFUND`, la part nette du
vendeur : `-(arrondi(vente × remboursé ÷ encaissé) − arrondi(commission × remboursé ÷ encaissé))`,
calculée sur le cumul des remboursements exécutés de la commande, moins ce qui est déjà écrit, arrondi
à la moitié vers le haut. Si la vente était déjà reversée, la ligne est due tout de suite et se déduit
des reversements suivants ; l'équipe reçoit une alerte. Rien n'est prélevé automatiquement.

### `payouts` — reversements

Un virement à un vendeur, dans une devise, qui couvre des écritures par `payout_allocations`. Son
montant est la somme de ces écritures. Approuver un reversement n'est pas l'exécuter.

| Colonne | Type | Sens |
|---------|------|------|
| `reference` | `text` | Référence publique `REV-…`. Unique. |
| `seller_company_id` | `uuid` | Vendeur payé → `seller_companies`. |
| `currency_code` | `char(3)` | Devise → `currencies`. |
| `status` | `payout_status` | État. `NOT_ELIGIBLE` par défaut : rien ne devient payable tout seul (BD-02). |
| `payout_details_id` | `uuid?` | Coordonnées utilisées → `seller_payout_details`. |
| `idempotency_key` | `text?` | Clé de la requête d'origine. Unique. |
| `approved_by_id`, `approved_at` | `uuid?`, `timestamptz?` | Administrateur qui a approuvé, et quand. |
| `executed_by_id`, `executed_at` | `uuid?`, `timestamptz?` | Administrateur qui a exécuté, et quand. |
| `execution_reference` | `text?` | Référence du virement. Unique. |
| `executed_amount_minor` | `bigint?` | Montant réellement viré, lu sur la preuve. |
| `proof_file_id` | `uuid?` | Preuve du virement → `stored_files`. |

Règles : `payouts_approval_check` (à partir de l'approbation : un approbateur, une date et des
coordonnées ; et l'état ne revient jamais avant l'approbation) ; `payouts_details_validated` (on
n'approuve que sur des coordonnées validées par un administrateur) ; `payouts_final_status` (un
reversement échoué le reste : une nouvelle tentative est un nouveau reversement) ; `payouts_execution_check` (`EXECUTED` exige auteur, date, référence,
montant et preuve, et réciproquement) ; `payouts_payout_details_id_seller_company_id_fkey` (les
coordonnées sont celles du vendeur payé) ; `payouts_execution_reference_key` (un virement
n'exécute qu'un reversement) ; `payouts_idempotency_key_key` ; `payouts_reference_key` ;
`payouts_reference_format_check` ; `payouts_write_once` (vendeur, devise, coordonnées, approbation
et exécution : un reversement exécuté le reste) ; `payouts_no_delete` ;
`payouts_id_seller_company_id_currency_code_key` (sert à la clé étrangère des affectations).

Usage (lot 17, BD-02 du 5 décembre 2026). Une écriture de vente et sa commission sont payables
quand la livraison de la commande est « Livrée » et qu’aucune réclamation n’y est ouverte (ouverte,
en examen ou en attente de réponse) ; toute autre somme due par le vendeur (correction à sa charge,
remboursement, écriture sans commande) est déduite dès le reversement suivant. L’équipe prépare un
reversement par vendeur et devise (`ELIGIBLE`), sous verrou de la ligne du vendeur : deux
préparations simultanées ne prennent jamais les mêmes écritures, et rien n’est préparé si le total
n’est pas positif. Il peut être suspendu (`HELD_FOR_REVIEW`) puis repris, ou retiré avant
l’approbation (`NOT_ELIGIBLE`, ses affectations libérées avec le motif). L’approbation exige des
coordonnées validées et que chaque écriture soit encore payable ; elle fige les coordonnées.
`IN_PROGRESS` est facultatif. L’exécution exige la référence du virement, un montant égal à la somme
des affectations et la preuve (JPEG, PNG ou PDF, 10 Mo, rangée sous `payout-proofs/`) ; l’échec
libère les affectations. Chaque étape a sa ligne de `status_transitions` (`PAYOUT`) et d’audit ;
l’exécution et l’échec préviennent les membres actifs du vendeur par e-mail
(`finance.payout.executed`, `finance.payout.failed`). Les transitions sont contrôlées par le
module : la base garantit l’unicité des affectations, l’approbation et l’exécution complètes.

### `payout_allocations` — affectations

Une écriture vendeur couverte par un reversement. Une écriture a au plus une affectation vivante.
Un reversement échoué libère ses affectations ; les lignes restent.

| Colonne | Type | Sens |
|---------|------|------|
| `payout_id` | `uuid` | Reversement → `payouts`. |
| `ledger_entry_id` | `uuid` | Écriture → `seller_ledger_entries`. |
| `seller_company_id` | `uuid` | Vendeur, le même pour le reversement et pour l'écriture. |
| `currency_code` | `char(3)` | Devise, la même pour le reversement et pour l'écriture. |
| `released_at` | `timestamptz?` | Instant de libération. Absent : affectation vivante. |
| `release_reason` | `text?` | Motif de la libération. |

Règles : `payout_allocations_live_entry_key` (une écriture est dans un seul reversement vivant) ;
`payout_allocations_payout_seller_currency_fkey` et `payout_allocations_entry_seller_currency_fkey`
(un reversement ne couvre que les écritures de son vendeur, dans sa devise) ;
`payout_allocations_payout_open` (pas d'ajout à un reversement déjà approuvé : ce qui est payé
est ce qui a été approuvé) ; `payout_allocations_release_allowed` (après l'approbation, une
écriture n'est libérée que si le reversement a échoué) ; `payout_allocations_release_check` (une libération a un motif) ;
`payout_allocations_write_once` (une libération ne s'annule pas) ; `payout_allocations_permanent`
(aucune suppression).

## 9. Opérations

### `deliveries` — livraisons

L'enlèvement chez le vendeur et la remise au client, assurés par l'équipe de la plateforme. Son
`status` est l'état logistique, indépendant de la commande et du paiement.

| Colonne | Type | Sens |
|---------|------|------|
| `order_id` | `uuid` | Commande → `orders`. Unique : une livraison par commande. |
| `status` | `delivery_status` | Étape logistique. |
| `pickup_address` | `text?` | Lieu d'enlèvement. |
| `pickup_contact_name`, `pickup_contact_phone` | `text?`, `text?` | Contact chez le vendeur. |
| `pickup_scheduled_at` | `timestamptz?` | Date d'enlèvement convenue. |
| `pickup_conditions` | `text?` | Conditions d'enlèvement. |
| `destination_address` | `text?` | Lieu de remise. |
| `estimated_delivery_at` | `timestamptz?` | Date estimée, jamais une promesse ferme. |
| `scheduled_delivery_at` | `timestamptz?` | Rendez-vous confirmé. |
| `delivered_at` | `timestamptz?` | Instant de la remise. |
| `recipient_name` | `text?` | Personne qui a reçu le véhicule. |
| `delivery_reserves` | `text?` | Réserves émises à la remise. |
| `proof_file_id` | `uuid?` | Preuve de livraison → `stored_files`. |
| `proof_justification` | `text?` | Justification contrôlée, en l'absence de preuve. |
| `delivery_confirmed_by_id` | `uuid?` | Administrateur qui a confirmé la remise → `users`. |
| `seller_ready_at`, `seller_ready_by_id` | `timestamptz?`, `uuid?` | Confirmation par le vendeur que le véhicule est disponible, avec son auteur → `users` (lot 18). |

Règles : `deliveries_order_id_key` ; `deliveries_delivered_check` (`DELIVERED` exige date,
réceptionnaire, administrateur, et une preuve ou une justification) ;
`deliveries_pickup_phone_format_check` ; `deliveries_write_once` (commande, date de remise,
réceptionnaire, preuve : une remise confirmée reste telle quelle) ; `deliveries_no_delete`.
Ajoutées au lot 18 (`20261205090000_delivery_rules`) : `deliveries_seller_ready_by_id_fkey` ;
`deliveries_seller_ready_check` (date et auteur ensemble) ; `deliveries_seller_ready_once` (la
confirmation du vendeur ne se réécrit pas) ; `deliveries_final_status` (une livraison « Livrée »
le reste : un problème ultérieur est une réclamation) ; `deliveries_paid_guard`, contrainte
`deliveries_paid_before_handover` (pas de « Livrée » sans paiement confirmé, BD-04).

Usage (lot 18) : l’équipe ouvre la livraison d’une commande confirmée et payée en totalité
(commande → « En préparation »), complète l’enlèvement et la destination, saisit les étapes
(commande → « En livraison » à la prise en charge), les incidents et la remise (commande →
« Livrée »). Le client voit les étapes, l’estimation (toujours présentée comme telle), le
rendez-vous et la preuve ; le vendeur voit les étapes, l’état au départ et l’enlèvement, jamais la
destination ni la preuve de remise.

### `delivery_events` — événements logistiques

Une étape ou un incident, saisi par un administrateur. Ligne permanente : cette table est
l'historique de la livraison.

| Colonne | Type | Sens |
|---------|------|------|
| `delivery_id` | `uuid` | Livraison → `deliveries`. |
| `status` | `delivery_status` | Étape atteinte avec cet événement. |
| `incident_type` | `delivery_incident_type?` | Nature de l'incident, pour une étape `INCIDENT`. |
| `occurred_at` | `timestamptz` | Instant réel de l'événement. |
| `estimated_delivery_at` | `timestamptz?` | Estimation annoncée avec cet événement, quand elle change. |
| `note` | `text?` | Constat : état au départ, réserves, explication. |
| `attachment_file_id` | `uuid?` | Photo ou rapport joint à l’étape → `stored_files` (lot 18). Lisible par le client ; par le vendeur pour la seule prise en charge. |
| `recorded_by_id` | `uuid` | Administrateur qui a saisi → `users`. |

Règles : `delivery_events_incident_check` (un incident nomme sa nature, et seulement lui) ;
`delivery_events_permanent` ; `delivery_events_attachment_file_id_fkey` (lot 18).

### `claims` — réclamations

Une réclamation ouverte par le client d'une commande, sur cette commande.

| Colonne | Type | Sens |
|---------|------|------|
| `reference` | `text` | Référence publique `REC-…`. Unique. |
| `order_id` | `uuid` | Commande concernée → `orders`. |
| `customer_id` | `uuid` | Client de la commande. |
| `status` | `claim_status` | État du dossier. |
| `reason` | `text` | Motif. |
| `description` | `text` | Description. |
| `resolution` | `text?` | Résolution proposée. |
| `closure_reason` | `text?` | Motif de clôture. |
| `closed_at`, `closed_by_id` | `timestamptz?`, `uuid?` | Clôture et administrateur qui l'a faite. |

Règles : `claims_order_id_customer_id_fkey` (le client de la réclamation est le client de la
commande) ; `claims_closure_check` (`CLOSED` exige date, auteur et motif) ;
`claims_resolution_check` ; `claims_content_check` ; `claims_reference_key` ;
`claims_reference_format_check` ; `claims_write_once` (commande, client et clôture) ;
`claims_no_delete` ; `claims_id_order_id_key` (sert à la clé étrangère des remboursements) ;
`claims_awaiting_party_check` (lot 19 : « en attente de réponse » nomme le client ou le vendeur,
jamais une note interne, et seulement dans cet état) ; `claims_one_open_per_order` (une seule
réclamation en cours par commande) ; `claims_status_transition` (une réclamation close le reste ;
une résolution contestée revient en examen).

Colonne ajoutée au lot 19 : `awaiting_party` (`claim_channel?`), la partie dont la réponse est attendue.

### `claim_messages` — messages d'une réclamation (lot 19)

Les échanges d'une réclamation, par canal. Le client ne lit que le canal `CUSTOMER`, le vendeur que
le canal `SELLER` ; l'équipe lit tout. Ligne permanente.

| Colonne | Type | Sens |
|---------|------|------|
| `claim_id` | `uuid` | Réclamation → `claims`. |
| `channel` | `claim_channel` | Canal du message. |
| `author_id` | `uuid` | Auteur → `users`. |
| `body` | `text?` | Texte. |
| `attachment_file_id` | `uuid?` | Pièce jointe → `stored_files`, lisible par la partie de son canal. |
| `created_at` | `timestamptz` | Envoi. |

Règles : `claim_messages_content_check` (un texte ou un fichier) ; `claim_messages_author` (un
administrateur écrit partout ; le client de la réclamation sur le canal client ; un membre du vendeur
de la commande sur le canal vendeur) ; `claim_messages_permanent` ; `claim_messages_claim_id_fkey`,
`claim_messages_author_id_fkey`, `claim_messages_attachment_file_id_fkey`.

## 10. Traçabilité

### `documents` — documents générés

Un document généré et son unique destinataire. Ligne permanente.

| Colonne | Type | Sens |
|---------|------|------|
| `reference` | `text` | Référence publique `DOC-…`. Unique. |
| `type` | `document_type` | Nature du document. |
| `file_id` | `uuid` | Fichier → `stored_files`. Unique. |
| `customer_id` | `uuid?` | Client destinataire → `customer_profiles`. |
| `seller_company_id` | `uuid?` | Vendeur destinataire → `seller_companies`. |
| `order_id`, `quote_version_id`, `payment_id`, `refund_id`, `payout_id` | `uuid?` | Objet du document, s'il en a un. Un relevé périodique n'en a pas. |
| `issued_at` | `timestamptz` | Instant d'émission de cette version. |
| `locale` | `text` | Langue du destinataire à l'émission, `fr` ou `en` (lot 20). Figée. |
| `version` | `integer` | Version, à partir de 1. Une nouvelle version (réémission par l'équipe) est une nouvelle ligne, avec sa propre référence ; la précédente reste (lot 20). |
| `content` | `jsonb` | Ce que le document affiche, déjà rédigé dans sa langue : titre, lignes d'identification, parties, blocs (lignes, tableaux, textes), mention finale. Le fichier est rendu à partir de ce seul contenu ; une réémission le reprend mot pour mot (lot 20). |

Le fichier PDF est rangé dans le stockage privé sous `documents/<destinataire>/<référence>.pdf` ; il
se lit par `/api/files/<id>`, qui vérifie le lecteur à chaque demande.

Règles : `documents_recipient_check` (exactement un destinataire) ;
`documents_recipient_is_party` (le destinataire est une partie de ce dont parle le document : le
client ou le vendeur de la commande, de la commande payée ou du devis ; le vendeur du reversement) ;
`documents_source_check` (un document parle d'une commande, d'un devis, d'un paiement, d'un
remboursement ou d'un reversement ; seul un relevé vendeur peut couvrir une période) ;
`documents_statement_recipient_check` (un relevé vendeur va à un vendeur) ;
`documents_reference_key` ; `documents_reference_format_check` ;
`documents_file_id_key` ; `documents_permanent` ; lot 20 : `documents_locale_check` (`fr`, `zh` ou
`en`) ; `documents_version_check` (à partir de 1) ; `documents_content_check` (un objet) ;
`documents_one_per_source` (un seul document par type, destinataire, opération et version :
l'opération est la version de devis, le paiement, le remboursement, le reversement ou, à défaut, la
commande).

### `notifications` — notifications internes

Une notification pour un utilisateur. Le texte est composé à l'affichage, dans la langue du
lecteur, à partir de `type` et de `params`.

| Colonne | Type | Sens |
|---------|------|------|
| `recipient_id` | `uuid` | Destinataire → `users`. |
| `type` | `text` | Type d'événement : `sales.order.created`. Le même type se lit différemment selon l'espace du lecteur (client, vendeur, équipe). |
| `params` | `jsonb` | Identifiants et références du message. Jamais de secret. Le lien est recalculé à l'affichage, dans l'espace du lecteur. |
| `dedupe_key` | `text?` | Clé métier : une seconde notification avec la même clé pour le même utilisateur est refusée. |
| `read_at` | `timestamptz?` | Instant de lecture. Absent : non lue. |

Règles : `notifications_recipient_id_dedupe_key_key` ; `notifications_type_check` ;
`notifications_params_check` ; `notifications_write_once` ; index `notifications_unread_idx`
(compteur de non-lus).

Lot 21 : la clé vaut `<type>:<événement>` (ou `<type>:<objet>` pour l'équipe), si bien qu'un événement
rejoué ne crée rien de plus. Lire une notification ne touche que la ligne de son destinataire ;
afficher la liste ne marque rien ; « tout marquer comme lu » n'agit que sur demande.

### `status_transitions` — historique des états

Un changement d'état d'un objet : auteur, date et motif. Ligne permanente. Les étapes de livraison
n'y figurent pas : `delivery_events` est leur historique.

| Colonne | Type | Sens |
|---------|------|------|
| `entity_type` | `transition_entity_type` | Nature de l'objet. |
| `entity_id` | `uuid` | Identifiant de l'objet. |
| `from_status` | `text?` | État de départ. Absent pour le premier état. |
| `to_status` | `text` | État d'arrivée. |
| `actor_id` | `uuid?` | Auteur → `users`. Absent pour un visiteur anonyme ou pour la plateforme. |
| `reason` | `text?` | Motif. |

Règles : `status_transitions_change_check` (l'état change réellement) ;
`status_transitions_status_check` ; `status_transitions_permanent`.

### `audit_logs` — journal d'audit

La trace d'une action sensible : qui, quoi, sur quel objet, pourquoi. Ligne permanente.

| Colonne | Type | Sens |
|---------|------|------|
| `actor_id` | `uuid?` | Auteur → `users`. Absent pour une action de la plateforme. |
| `action` | `text` | Action : `seller.payout_details.validated`. |
| `entity_type`, `entity_id` | `text`, `text` | Objet concerné. |
| `reason` | `text?` | Motif. |
| `metadata` | `jsonb` | Contexte. Jamais de secret ni de code à usage unique. |

Règles : `audit_logs_action_check` ; `audit_logs_metadata_check` ; `audit_logs_permanent`.

### `outbox_events` — événements sortants

Créée au lot 02. Un événement métier écrit dans la même transaction que le changement
qu'il annonce, puis délivré après validation. Voir `architecture.md`, section 4.

Lot 21 : à la livraison (`DONE`), les champs `sealed…` du `payload` (jeton d'invitation, code à usage
unique chiffrés) sont effacés ; un administrateur peut relancer un événement `FAILED`, ce qui
remet `attempts` à 0 et laisse une trace `notifications.event.retried` dans `audit_logs`.

| Colonne | Type | Sens |
|---------|------|------|
| `type` | `text` | Type d'événement. |
| `aggregate_type`, `aggregate_id` | `text`, `text` | Objet concerné. |
| `payload` | `jsonb` | Identifiants et faits. Jamais de secret. |
| `dedupe_key` | `text?` | Clé métier unique. |
| `status` | `outbox_status` | État de la livraison. |
| `attempts` | `integer` | Nombre de prises, qui sert aussi de jeton de verrou. |
| `available_at` | `timestamptz` | Instant à partir duquel l'événement peut être pris. |
| `locked_at` | `timestamptz?` | Début du traitement en cours. |
| `last_error` | `text?` | Dernière erreur. |
| `processed_at` | `timestamptz?` | Instant de livraison. |

Règles : `outbox_events_dedupe_key_key` ; `outbox_events_attempts_check` ;
`outbox_events_lock_check` ; `outbox_events_processed_check`.

### `email_deliveries` — journal des e-mails (lot 21)

Un e-mail que la plateforme envoie : à qui, pourquoi, l'événement qui l'envoie et ce qu'il en est
advenu. Jamais son objet ni son texte : un code, une invitation ou un lien n'entre pas en base par
ce journal. Migration `20261209090000_email_deliveries`.

| Colonne | Type | Sens |
|---------|------|------|
| `dedupe_key` | `text` | `<événement>:<motif>:<adresse>` : un même e-mail d'un même événement part une fois vers une adresse, quelles que soient les reprises. |
| `event_id` | `uuid?` | Événement qui l'envoie → `outbox_events`. Absent pour un lien de réinitialisation, envoyé aussitôt. |
| `category` | `mail_category` | Sécurité ou opération. |
| `template` | `text` | Motif : `sales.order.created.customer`. |
| `recipient_id` | `uuid?` | Compte destinataire → `users`. Absent pour une adresse sans compte (candidature, contact du dossier). |
| `recipient_email` | `text` | Adresse. |
| `status` | `email_delivery_status` | État. |
| `attempts` | `integer` | Essais d'envoi. |
| `provider_message_id` | `text?` | Identifiant rendu par le service d'envoi. |
| `last_error` | `text?` | Ce que le service a répondu au dernier échec (500 caractères au plus), jamais le message. |
| `created_at`, `last_attempt_at`, `sent_at` | `timestamptz` | Création, dernier essai, acceptation par le service. |

Règles : `email_deliveries_dedupe_key_key` ; `email_deliveries_template_check` ;
`email_deliveries_recipient_email_check` ; `email_deliveries_attempts_check` ;
`email_deliveries_attempted_check` (une ligne ne quitte `PENDING` que par un essai) ;
`email_deliveries_sent_check` (date d'envoi exactement quand envoyé) ; `email_deliveries_error_check` ;
`email_deliveries_final_status` (`SENT` est définitif) ; `email_deliveries_write_once` (destinataire,
motif, clé et événement figés) ; `email_deliveries_no_delete` (le journal est gardé).

## 11. Authentification

Tables du prompt 04 (migrations `20261119120000_authentication` et
`20261119120100_authentication_rules`). Aucun secret n'y est stocké en clair. Les règles d'usage
sont décrites dans `permissions.md`.

### `user_credentials` — mots de passe

Le mot de passe d'un compte, à part de `users` : lire un utilisateur ne lit jamais un secret.

| Colonne | Type | Sens |
|---------|------|------|
| `user_id` | `uuid` | Clé primaire et compte → `users`. |
| `password_hash` | `text` | Empreinte scrypt salée du mot de passe, avec ses paramètres. |
| `password_changed_at` | `timestamptz` | Instant du dernier changement. |

Règles : `user_credentials_password_hash_check` (une empreinte scrypt, jamais un mot de passe en
clair) ; `user_credentials_write_once` (le compte ne change pas).

### `sessions` — sessions

Un navigateur connecté. Le cookie porte un jeton aléatoire ; seule son empreinte est stockée.
Révoquer la ligne ferme la session immédiatement.

| Colonne | Type | Sens |
|---------|------|------|
| `scope` | `session_scope` | Session de compte, ou session restreinte d'une inscription vendeur. |
| `user_id` | `uuid?` | Compte, pour une session de compte → `users`. |
| `seller_application_id` | `uuid?` | Seule candidature qu'une session d'inscription peut atteindre → `seller_applications`. |
| `token_hash` | `text` | Empreinte SHA-256 du jeton. Unique. |
| `authenticated_at` | `timestamptz` | Dernière vérification du mot de passe dans cette session. |
| `second_factor_verified_at` | `timestamptz?` | Instant où un administrateur a passé la double authentification dans cette session. |
| `expires_at` | `timestamptz` | Fin absolue de la session, quelle que soit son activité. |
| `last_seen_at` | `timestamptz` | Dernière activité, écrite au plus une fois par minute. |
| `revoked_at` | `timestamptz?` | Instant de fermeture. |
| `revoke_reason` | `text?` | Raison de la fermeture : `sign_out`, `password_changed`, `password_reset`, `signed_out_elsewhere`. |

Règles : `sessions_token_hash_key` ; `sessions_token_hash_check` (l'empreinte, jamais le jeton) ;
`sessions_scope_check` (une session de compte a un compte ; une session d'inscription a une
candidature et aucun compte) ; `sessions_validity_check` ; `sessions_revocation_check` (une
fermeture a une raison) ; `sessions_write_once` (une session garde son compte, sa nature et sa
fin ; une fermeture ne s'annule pas).

### `password_reset_tokens` — liens de récupération

Le lien envoyé pour retrouver l'accès. Seule l'empreinte de son jeton est stockée.

| Colonne | Type | Sens |
|---------|------|------|
| `user_id` | `uuid` | Compte concerné → `users`. |
| `token_hash` | `text` | Empreinte SHA-256 du jeton du lien. Unique. |
| `expires_at` | `timestamptz` | Fin de validité. |
| `used_at` | `timestamptz?` | Instant d'utilisation, ou de remplacement par un lien plus récent. |

Règles : `password_reset_tokens_token_hash_key` ; `password_reset_tokens_token_hash_check` ;
`password_reset_tokens_live_user_key` (un seul lien utilisable par compte) ;
`password_reset_tokens_validity_check` ; `password_reset_tokens_write_once` (un lien utilisé le
reste).

### `user_second_factors` — double authentification

L'application d'authentification d'un administrateur (TOTP).

| Colonne | Type | Sens |
|---------|------|------|
| `user_id` | `uuid` | Clé primaire et compte → `users`. |
| `secret_ciphertext` | `text` | Secret partagé avec l'application, chiffré avec la clé du serveur et lié à ce compte : copié sur une autre ligne, il ne se déchiffre plus. |
| `confirmed_at` | `timestamptz?` | Instant où l'administrateur a prouvé que l'application fonctionne. Avant, le facteur est inactif. |
| `last_used_step` | `bigint?` | Dernière tranche de trente secondes acceptée : un code ne sert qu'une fois. |

Règles : `user_second_factors_secret_check` (le secret chiffré, jamais en clair) ;
`user_second_factors_step_check` ; `user_second_factors_write_once` (secret et confirmation ne
changent pas : changer d'application, c'est tout reconfigurer).

### `user_recovery_codes` — codes de secours

Un code à usage unique qui remplace l'application quand elle est perdue.

| Colonne | Type | Sens |
|---------|------|------|
| `user_id` | `uuid` | Compte → `users`. |
| `code_hash` | `text` | Empreinte SHA-256 du code. |
| `used_at` | `timestamptz?` | Instant d'utilisation. |

Règles : `user_recovery_codes_user_id_code_hash_key` ; `user_recovery_codes_code_hash_check` ;
`user_recovery_codes_write_once` (un code utilisé le reste).

### `rate_limit_counters` — compteurs de tentatives

Les essais comptés par clé et par fenêtre de temps, pour freiner les devinettes.

| Colonne | Type | Sens |
|---------|------|------|
| `key` | `text` | Ce qui est compté. Une adresse e-mail y figure sous forme d'empreinte. Clé primaire avec `window_start`. |
| `window_start` | `timestamptz` | Début de la fenêtre de temps. |
| `count` | `integer` | Nombre d'essais dans la fenêtre. Un essai qui réussit est rendu ; le dernier essai rendu supprime la ligne. |

Règles : `rate_limit_counters_key_check` ; `rate_limit_counters_count_check`. Les lignes de plus
d'un jour sont supprimées par l'application au fil de l'eau.

## 12. Tables reportées

Elles seront ajoutées par une migration du lot qui les utilise, sans modifier l'existant.

| Sujet | Lot |
|-------|-----|
| Permissions internes limitant certains administrateurs | 23 |
| Création du compte client et vérification de son adresse | 13 |
| Journal des e-mails envoyés et de leurs échecs | 07 ou 21 |
| Demandes d'information, de devis, de visite ou d'essai | 13 |
| Photos et pièces jointes des événements logistiques | 18 |
| Messages et pièces jointes d'une réclamation, notes internes | 19 |
