# Modèle de données — Marketplace automobile Djibouti

Dernière mise à jour : 22 novembre 2026 (prompt 04).

Ce document montre comment les tables se tiennent, ce que la base garantit elle-même, et comment
elle se comporte quand deux opérations arrivent en même temps. Le détail de chaque colonne est
dans `data-dictionary.md`.

## 1. Principes

- **Un état par axe.** Compte utilisateur, candidature, invitation, compte vendeur, publication,
  situation commerciale, commande, paiement, remboursement, reversement, livraison et réclamation
  ont chacun leur colonne et leur type. Aucun changement d'état n'en entraîne un autre.
- **Rien de dérivé n'est stocké.** Le montant commandé, l'encaissé, le remboursé, le disponible
  d'un vendeur et le montant d'un reversement se calculent à partir des lignes confirmées.
- **Une vente est figée.** La commande garde sa propre copie des parties, du prix et des
  conditions. La commission appliquée est une ligne permanente.
- **L'argent ne se corrige pas, il se complète.** Écritures vendeur, commissions figées, frais de
  commande, décisions, historique et audit sont des lignes permanentes. Une correction est une
  nouvelle ligne.
- **Les décisions ouvertes restent ouvertes.** Les migrations ne créent aucune ligne : ni devise,
  ni moyen de paiement, ni taux, ni frais, ni délai. Les colonnes concernées n'ont pas de valeur
  par défaut.
- **La propriété se lit dans les clés.** Une clé étrangère sur plusieurs colonnes fait refuser par
  la base une ligne qui contredit son parent : autre vendeur, autre client, autre devise.

## 2. Diagrammes des relations

### Identité

```mermaid
erDiagram
  users ||--o| customer_profiles : "est le compte de"
  seller_companies ||--o{ users : "a pour comptes"
  seller_applications ||--o{ seller_invitations : "reçoit"
  seller_applications ||--o| seller_companies : "donne"
  seller_invitations ||--o{ otp_challenges : "est vérifiée par"
  users ||--o{ otp_challenges : "vérifie son adresse par"
  seller_companies ||--o{ seller_payout_details : "est payée sur"
  users ||--o| user_credentials : "se connecte avec"
  users ||--o{ sessions : "ouvre"
  seller_applications ||--o{ sessions : "est atteinte par (inscription)"
  users ||--o{ password_reset_tokens : "récupère son accès par"
  users ||--o| user_second_factors : "a pour second facteur"
  users ||--o{ user_recovery_codes : "a pour codes de secours"
```

`rate_limit_counters` n'a aucune relation : ses clés sont des empreintes ou des adresses réseau.

### Catalogue

```mermaid
erDiagram
  seller_companies ||--o{ vehicles : "possède"
  vehicle_categories ||--o{ vehicles : "classe"
  vehicle_categories ||--o{ category_attributes : "demande"
  attribute_definitions ||--o{ category_attributes : "est demandé par"
  attribute_definitions ||--o{ attribute_options : "propose"
  vehicles ||--o{ listing_revisions : "a pour versions"
  listing_revisions |o--o| vehicles : "est la version publique de"
  listing_revisions ||--o{ listing_attribute_values : "contient"
  attribute_definitions ||--o{ listing_attribute_values : "type"
  attribute_options |o--o{ listing_attribute_values : "est choisi dans"
  listing_revisions ||--o{ listing_media : "montre"
  stored_files ||--o{ listing_media : "est le fichier de"
  listing_revisions ||--o| moderation_decisions : "est jugée par"
  currencies |o--o{ listing_revisions : "exprime le prix de"
```

### Commerce

```mermaid
erDiagram
  customer_profiles ||--o{ quotes : "reçoit"
  vehicles ||--o{ quotes : "fait l'objet de"
  quotes ||--o{ quote_versions : "a pour versions"
  quote_versions ||--o{ quote_version_fees : "détaille"
  customer_profiles ||--o{ reservations : "réserve"
  vehicles ||--o{ reservations : "est bloqué par"
  customer_profiles ||--o{ orders : "achète"
  vehicles ||--o{ orders : "est vendu par"
  seller_companies ||--o{ orders : "vend"
  listing_revisions ||--o{ orders : "décrit la vente de"
  reservations |o--o{ orders : "devient"
  quotes |o--o{ orders : "aboutit à"
  quote_versions |o--o| orders : "est acceptée en"
  orders ||--o{ order_fees : "inclut"
  currencies ||--o{ orders : "exprime"
```

### Finance

```mermaid
erDiagram
  orders ||--o{ payments : "est payée par"
  payment_methods ||--o{ payments : "sert à"
  payments ||--o{ refunds : "est remboursé par"
  orders ||--o{ refunds : "est remboursée par"
  claims |o--o{ refunds : "motive"
  seller_companies |o--o{ commission_rules : "a pour exception"
  commission_rules ||--o{ commission_snapshots : "est appliquée dans"
  orders ||--o| commission_snapshots : "fige sa commission dans"
  seller_companies ||--o{ seller_ledger_entries : "a pour écritures"
  orders |o--o{ seller_ledger_entries : "génère"
  commission_snapshots |o--o{ seller_ledger_entries : "génère"
  refunds |o--o{ seller_ledger_entries : "génère"
  seller_companies ||--o{ payouts : "est payée par"
  seller_payout_details |o--o{ payouts : "reçoit"
  payouts ||--o{ payout_allocations : "couvre"
  seller_ledger_entries ||--o{ payout_allocations : "est couverte par"
```

### Opérations et traçabilité

```mermaid
erDiagram
  orders ||--o| deliveries : "est livrée par"
  deliveries ||--o{ delivery_events : "a pour historique"
  orders ||--o{ claims : "fait l'objet de"
  stored_files ||--o| documents : "est le fichier de"
  orders |o--o{ documents : "est décrite par"
  customer_profiles |o--o{ documents : "reçoit"
  seller_companies |o--o{ documents : "reçoit"
  users ||--o{ notifications : "reçoit"
  users |o--o{ status_transitions : "est l'auteur de"
  users |o--o{ audit_logs : "est l'auteur de"
```

`status_transitions` et `audit_logs` désignent leur objet par un type et un identifiant, sans clé
étrangère : ils couvrent toutes les tables. `outbox_events`, `platform_settings` et `currencies`
n'ont pas d'autre relation que celles montrées.

## 3. Ce que la base garantit

Chaque garantie porte un nom de règle, que l'erreur renvoie, et un test qui la prouve. Les tests
sont dans `tests/integration/schema/`. Chaque test vérifie le nom exact de la règle : il ne peut
pas réussir pour une autre raison.

### Stock : une unité, un seul acquéreur

| Garantie | Règle | Test |
|----------|-------|------|
| Une seule réservation active par véhicule | `reservations_active_vehicle_key` | `commerce` › reservations › allow one active reservation per vehicle |
| Une seule commande non annulée par véhicule | `orders_active_vehicle_key` | `commerce` › orders › allow one order in progress per vehicle |
| Pas de commande sur un véhicule réservé par un autre client | `orders_vehicle_not_reserved_by_other` | `commerce` › orders › cannot be created on a vehicle another customer has reserved |
| Pas de réservation sur un véhicule déjà commandé | `reservations_vehicle_not_ordered` | `commerce` › reservations › cannot be created on a vehicle that already has an order in progress |
| Une commande ne s'appuie que sur la réservation du même client, pour le même véhicule | `orders_reservation_id_vehicle_id_customer_id_fkey` | `commerce` › orders › cannot use the reservation of another customer |
| On ne vend qu'une révision approuvée | `orders_listing_revision_approved` | `commerce` › orders › sell an approved revision only, never a pending proposal |
| Rejouer une requête ne crée pas une seconde commande | `orders_idempotency_key_key` | `commerce` › orders › are not created twice when the same request is replayed |
| Un vendeur ne saisit pas deux fois la même unité | `vehicles_seller_identifier_key` | `catalogue` › vehicles › refuse the same unit twice for one seller |
| Un VIN n'est soumis ou publié qu'une fois | `vehicles_published_vin_key` | `catalogue` › vehicles › refuse a VIN already submitted or published by another seller |
| Un engin n'est pas forcé au format VIN | `vehicles_vin_format_check` | `catalogue` › vehicles › accept a machine with a serial number that is not a car VIN |

### Propriété et isolation

| Garantie | Règle | Test |
|----------|-------|------|
| Un véhicule appartient à un seul vendeur, pour toujours | `vehicles_write_once` | `catalogue` › vehicles › never change owner |
| Le vendeur d'une commande est le propriétaire du véhicule | `orders_vehicle_id_seller_company_id_fkey` | `commerce` › orders › name the seller that really owns the vehicle |
| Le vendeur d'un devis est le propriétaire du véhicule | `quotes_vehicle_id_seller_company_id_fkey` | `commerce` › quotes › name the seller that really owns the vehicle |
| Une société ou une unité référencée n'est pas supprimée | toutes les clés étrangères en `RESTRICT` | `conventions` › never deletes a row another row refers to ; `commerce` › orders › protect the vehicle they sold from deletion |
| Une société, une commande, un paiement, un remboursement, un reversement ne se suppriment jamais, même sans référence | `<table>_no_delete` (douze tables) | `protection` › rows that are never deleted |
| L'identifiant d'une ligne ne change jamais | `<table>_write_once` | `protection` › identifiers that never change |
| Un acheteur est un client | `orders_customer_id_fkey`, `customer_profiles_user_id_user_role_fkey` | `commerce` › orders › are placed by a customer ; `identity` › customer profiles › exist only for a customer account |
| Un vendeur a une société, les autres comptes n'en ont pas | `users_role_company_check` | `identity` › users › refuses a seller account that belongs to no company |
| Le rôle d'un compte ne change pas | `users_write_once` | `identity` › users › never lets the role of an account change |
| Un compte vendeur ne passe pas dans une autre société | `users_write_once` | `protection` › identifiers that never change › keeps a seller account in its own company |
| Une commande issue d'un devis reprend le client, le véhicule et la devise de ce devis | `orders_quote_id_customer_id_vehicle_id_fkey`, `orders_quote_version_id_quote_id_currency_code_fkey` | `cross-links` › orders that follow a quote |
| Une commande issue d'un devis cite une version que le client a acceptée | `orders_quote_version_accepted` | `cross-links` › orders that follow a quote › cannot cite a version the customer has not accepted |
| Un document va à une partie de ce dont il parle, et parle toujours de quelque chose | `documents_recipient_is_party`, `documents_source_check`, `documents_statement_recipient_check` | `cross-links` › documents |
| Une écriture de commission ou de remboursement cite la commission ou le remboursement de la même vente | `seller_ledger_entries_commission_snapshot_id_order_id_fkey`, `seller_ledger_entries_refund_id_order_id_fkey` | `cross-links` › seller ledger lines |
| Un remboursement appartient à la commande de son paiement, et suit une réclamation de cette commande | `refunds_payment_id_order_id_currency_code_fkey`, `refunds_claim_id_order_id_fkey` | `cross-links` › refunds |
| Une réclamation porte sur la commande de son auteur | `claims_order_id_customer_id_fkey` | `operations` › claims › are opened by the customer of the order |
| Un reversement ne couvre que les écritures de son vendeur, dans sa devise | `payout_allocations_entry_seller_currency_fkey` | `finance` › payout allocations › cover lines of the payout's own seller only ; … own currency only |
| Un reversement part vers les coordonnées de son propre vendeur | `payouts_payout_details_id_seller_company_id_fkey` | `finance` › payouts › are paid to details of the seller itself |
| Une écriture de vente a le vendeur et la devise de la vente | `seller_ledger_entries_order_seller_currency_fkey` | `finance` › seller ledger › credits the seller of the sale |
| La version publique d'un véhicule est l'une de ses propres révisions | `vehicles_current_revision_id_id_fkey` | `catalogue` › vehicles › cannot show the revision of another vehicle |

### Argent

| Garantie | Règle | Test |
|----------|-------|------|
| Aucun montant en virgule flottante ; chaque montant a sa devise | types des colonnes | `conventions` › stores no amount … as a floating-point number ; keeps a currency next to every amount |
| Un paiement, un frais, un remboursement ont la devise de leur parent | `payments_order_id_currency_code_fkey`, `order_fees_order_id_currency_code_fkey`, `refunds_payment_id_order_id_currency_code_fkey` | `finance` › payments › are in the currency of their order ; etc. |
| Une preuve n'est pas un encaissement | `payments_confirmation_check` | `finance` › payments › stay pending when only a proof was submitted ; cannot be confirmed without the administrator and the date |
| Le même virement n'est pas enregistré deux fois | `payments_method_external_reference_key` | `finance` › payments › refuse the same bank reference twice for one method |
| Rejouer une requête ne crée pas un second paiement | `payments_idempotency_key_key` | `finance` › payments › are not created twice when the same request is replayed |
| Un paiement confirmé reste tel quel | `payments_write_once`, `payments_confirmation_check` | `finance` › payments › keep … once recorded (trois cas) ; stay confirmed once confirmed |
| Une annulation n'est pas un remboursement | aucune règle ne lie les deux | `finance` › payments › survive the cancellation of their order |
| Seul un paiement confirmé se rembourse | `refunds_payment_confirmed` | `finance` › refunds › need a confirmed payment |
| Les remboursements d'un paiement ne dépassent pas ce paiement | `refunds_within_payment` | `finance` › refunds › cannot exceed what was received |
| Ce plafond ne se contourne ni en supprimant un remboursement, ni par une table temporaire du même nom | `refunds_no_delete`, fonctions à chemin de recherche fixé | `protection` › keeps the refundable amount of a payment ; guards that cannot be tricked |
| Approuver un remboursement n'est pas l'exécuter | `refunds_execution_check` | `finance` › refunds › are not executed by their approval |
| Un remboursement ne s'exécute pas deux fois | `refunds_write_once`, `refunds_execution_reference_key` | `finance` › refunds › cannot be executed twice ; cannot reuse the transfer |
| La commission d'une vente est figée | `commission_snapshots_permanent`, `commission_snapshots_order_id_key` | `finance` › commissions › freeze the rate and base of a sale |
| Une règle de commission ne se modifie pas | `commission_rules_permanent` | `finance` › commissions › change a rate by adding a rule |
| Une écriture vendeur n'est ni modifiée ni supprimée | `seller_ledger_entries_permanent` | `finance` › seller ledger › is permanent |
| Une correction est un ajustement signé, avec son motif | `seller_ledger_entries_adjustment_check` | `finance` › seller ledger › corrects a line with a signed adjustment |
| Une vente n'est créditée qu'une fois | `seller_ledger_entries_sale_order_key` | `finance` › seller ledger › credits a sale once |
| Une écriture est dans un seul reversement vivant | `payout_allocations_live_entry_key` | `finance` › payout allocations › put a ledger line in one live payout at most |
| Un échec libère les écritures sans effacer l'historique | `payout_allocations_write_once`, `payout_allocations_permanent` | `finance` › payout allocations › release the lines of a failed payout |
| Après l'approbation, une écriture n'est libérée que si le reversement a échoué | `payout_allocations_release_allowed` | `finance` › payout allocations › never release a line of a payout that is … (trois cas) |
| Une approbation ne se défait pas, et un échec est définitif | `payouts_approval_check`, `payouts_final_status` | `finance` › payouts › cannot go back before their approval ; stay failed once failed |
| On n'approuve que sur des coordonnées validées | `payouts_details_validated` | `finance` › payouts › cannot be approved on payout details an administrator has not validated |
| Des coordonnées validées ne se complètent pas après coup | `seller_payout_details_write_once` | `protection` › values fixed from the start › keeps validated payout details as validated |
| Ce qui est payé est ce qui a été approuvé | `payout_allocations_payout_open` | `finance` › payout allocations › cannot be added to a payout that is already approved |
| Approuver un reversement n'est pas l'exécuter | `payouts_approval_check`, `payouts_execution_check` | `finance` › payouts › are not executed by their approval |
| Un reversement ne s'exécute pas deux fois | `payouts_write_once`, `payouts_execution_reference_key` | `finance` › payouts › keep their execution as recorded ; cannot reuse the transfer |
| Rien ne devient payable par défaut | état initial `NOT_ELIGIBLE` | `finance` › payouts › start as not eligible |

### Admission, catalogue, livraison, traçabilité

| Garantie | Règle | Test |
|----------|-------|------|
| Une seule candidature active par adresse | `seller_applications_active_email_key` | `identity` › seller applications › refuses a second active application |
| Candidature, invitation et compte vendeur ont trois états distincts | trois colonnes, trois types | `identity` › groupes seller applications, seller invitations et seller companies |
| Un lien n'est valable que pour sa candidature | `seller_invitations_write_once`, `seller_invitations_token_hash_key` | `identity` › seller invitations › cannot be moved to another application |
| Un jeton ou un code n'est jamais stocké en clair | `seller_invitations_token_hash_check`, `otp_challenges_code_hash_check` | `identity` › … refuses a token / a code stored in clear |
| Un ancien code ne fonctionne plus | `otp_challenges_live_invitation_key` | `identity` › one-time codes › allows one live code per invitation |
| Une société n'est activée qu'une fois, par un administrateur nommé | `seller_companies_activation_check`, `seller_companies_write_once` | `identity` › seller companies › cannot be active without … ; keeps the author and the date |
| La proposition en attente vit à côté de la version approuvée | `listing_revisions_open_vehicle_key` | `catalogue` › listing revisions › leave the approved revision in place |
| Le public ne voit qu'une révision approuvée, et une révision jugée garde sa décision | `vehicles_current_revision_approved`, `listing_revisions_final_status` | `catalogue` › vehicles › cannot show the public a revision that is not approved ; listing revisions › keep the decision they received |
| Publication et situation commerciale sont indépendantes | deux colonnes, deux types | `catalogue` › vehicles › keep publication and commercial states independent |
| Une valeur d'attribut a le type de son attribut | `listing_attribute_values_attribute_type_fkey`, `listing_attribute_values_typed_check` | `catalogue` › typed attributes |
| Une commande garde prix, parties et conditions | `orders_write_once` | `commerce` › orders › keep … as it was when the sale was made (six cas) |
| « Livré » exige preuve ou justification, réceptionnaire et administrateur | `deliveries_delivered_check` | `operations` › deliveries › cannot be delivered without … |
| L'historique logistique ne se réécrit pas | `delivery_events_permanent` | `operations` › delivery events › are permanent |
| Un document a un seul destinataire | `documents_recipient_check` | `traceability` › documents › have exactly one recipient |
| Une notification n'est pas créée deux fois | `notifications_recipient_id_dedupe_key_key` | `traceability` › notifications › are not created twice |
| Historique des états et journal d'audit sont permanents | `status_transitions_permanent`, `audit_logs_permanent` | `traceability` › status history and audit log |
| Exactement trois rôles | type `user_role` | `conventions` › knows exactly the three business roles |

### Authentification

Règles de la migration `20261119120100_authentication_rules`. Tests :
`tests/integration/schema/authentication.test.ts`.

| Garantie | Règle |
|----------|-------|
| Aucun mot de passe, jeton, code ou secret n'est stocké en clair | `user_credentials_password_hash_check`, `sessions_token_hash_check`, `password_reset_tokens_token_hash_check`, `user_recovery_codes_code_hash_check`, `user_second_factors_secret_check` |
| Une session appartient à un compte, ou atteint une seule candidature, jamais les deux | `sessions_scope_check` |
| Une session ne change ni de compte, ni de nature, ni de fin ; une fermeture ne s'annule pas | `sessions_write_once` |
| Un seul lien de récupération utilisable par compte, utilisable une fois | `password_reset_tokens_live_user_key`, `password_reset_tokens_write_once` |
| Le secret et la confirmation d'un second facteur ne se remplacent pas | `user_second_factors_write_once` |
| Un code de secours utilisé le reste | `user_recovery_codes_write_once` |

## 4. Scénarios concurrents

Chaque scénario est rejoué par un test avec deux transactions réellement simultanées : chacune
ouvre sa propre connexion et aucune n'écrit avant que les deux soient ouvertes
(`runConcurrently`, dans `tests/integration/fixtures.ts`).

| Scénario | Ce qui se passe | Résultat | Test |
|----------|-----------------|----------|------|
| Deux clients réservent la même unité | L'index unique partiel fait attendre le second, puis le refuse | Une réservation ; l'autre reçoit `reservations_active_vehicle_key` | `commerce` › reservations › give the unit to one customer only when two reserve at the same moment |
| Deux clients achètent la même unité | Idem, sur les commandes | Une commande ; l'autre reçoit `orders_active_vehicle_key` | `commerce` › orders › give the unit to one customer only when two buy at the same moment |
| Un client réserve pendant qu'un autre achète | Les deux écritures modifient la ligne du véhicule : elles passent l'une après l'autre | Une seule attribution, aux trois niveaux d'isolation | `commerce` › orders › give the unit to one customer only when one reserves while another buys |
| Un client annule puis recommande pendant qu'un autre commande | L'annulation modifie aussi la ligne du véhicule : le second attend dès le début | Pas d'interblocage ; le premier garde l'unité, le second reçoit `orders_active_vehicle_key` | `commerce` › orders › let a customer cancel and order again while another customer orders, without a deadlock |
| Un achat convertit une réservation pendant que la tâche d'expiration l'expire | La fin d'une réservation ne touche pas au véhicule : la tâche d'expiration n'attend pas l'achat | Pas d'interblocage ; la commande existe, la réservation n'est plus active | `commerce` › orders › let a purchase convert a reservation while the expiry task expires it, without a deadlock |
| Le même virement est saisi deux fois | Index unique partiel sur le moyen et la référence | Un paiement ; l'autre reçoit `payments_method_external_reference_key` | `finance` › payments › record one payment only when the same transfer is entered twice |
| Deux remboursements dépassent ensemble le paiement | Les deux modifient la ligne du paiement : le second voit le premier | Un remboursement ; l'autre reçoit `refunds_within_payment`, aux trois niveaux d'isolation | `finance` › refunds › never refund more than the payment when two requests arrive at the same moment |
| Deux reversements prennent la même écriture | Index unique partiel sur l'écriture vivante | Une affectation ; l'autre reçoit `payout_allocations_live_entry_key` | `finance` › payout allocations › put a ledger line in one payout only when two payouts take it |

### Pourquoi « modifier la ligne parente »

Deux index uniques ne suffisent pas quand la règle porte sur deux tables (une réservation contre
une commande) ou sur une somme (les remboursements d'un paiement). Les fonctions
`guard_vehicle_attribution`, `guard_refund_ceiling` et `guard_payout_allocation` commencent donc
par modifier la ligne parente (le véhicule, le paiement, le reversement), puis vérifient.

Pour le véhicule, la ligne est modifiée quand une réservation ou une commande commence à le
bloquer, et quand une commande cesse de le bloquer. La fin d'une réservation ne la modifie pas :
l'achat qui convertit une réservation tient le véhicule puis la réservation, alors que la tâche
d'expiration tient d'abord la réservation ; prendre le véhicule à cet endroit verrouillerait les
deux lignes dans des ordres opposés. Les deux cas sont rejoués par les tests ci-dessus.

Un interblocage reste possible dans des enchaînements plus rares, par exemple expirer une
réservation puis réserver à nouveau la même unité dans une seule transaction. Il ne casse aucune
règle : PostgreSQL arrête l'une des deux transactions et `withTransaction` la rejoue.

- En `READ COMMITTED`, niveau par défaut, la seconde transaction attend la première, puis relit :
  elle voit la première et reçoit l'erreur de la règle.
- En `REPEATABLE READ` et en `SERIALIZABLE`, la seconde reçoit un conflit d'écriture.
  `withTransaction` la rejoue ; au second passage elle voit la première et reçoit l'erreur de la
  règle.

Un simple verrou de lecture (`SELECT … FOR UPDATE`) n'aurait pas suffi en `REPEATABLE READ` : la
seconde transaction aurait gardé son ancienne image de la base et n'aurait pas vu la première.

### Protocole pour les services

1. Toute opération sur le stock ou l'argent s'exécute dans `withTransaction`. Le niveau par défaut
   suffit ; `Serializable` reste permis.
2. Le service n'a pas à verrouiller lui-même : il écrit, et la base arbitre. Une violation porte
   un nom de règle ; le service la traduit en `ConflictError` (409) avec un message clair. Un
   conflit d'écriture est rejoué par `withTransaction`.
3. Ordre des écritures, pour éviter les interblocages : la réservation ou la commande d'abord,
   puis l'état commercial du véhicule. Le remboursement d'abord, puis ses écritures vendeur.
4. Avant d'exécuter un reversement, le service verrouille la ligne du reversement, puis relit ses
   affectations vivantes : le montant payé est celui des affectations lues après le verrou.
5. Une requête qui peut être rejouée (double clic, reprise après coupure) porte une clé
   d'idempotence. La seconde reçoit `…_idempotency_key_key` et le service renvoie le résultat de
   la première.

## 5. Ce que la base ne garantit pas

Ces règles restent à la charge des services, avec leurs propres tests.

| Règle | Lot |
|-------|-----|
| Les transitions d'état permises, et l'écriture d'une ligne `status_transitions` à chaque changement | Chaque lot |
| Une invitation n'est créée que pour une candidature acceptée | 07 |
| Les valeurs d'attributs d'un véhicule sont celles de sa catégorie, et les champs obligatoires sont remplis | 10 |
| Le contenu d'une révision ne change plus après sa soumission | 11 |
| Un numéro de série déjà connu chez un autre vendeur est signalé à l'administrateur | 11 |
| Le contenu d'une version de devis ne change plus après son envoi | 13 |
| La situation commerciale du véhicule suit ses réservations et ses commandes, et ne redevient « disponible » qu'après contrôle | 14, 19 |
| La commande issue d'un devis reprend le prix, la remise et les frais de la version acceptée | 14 |
| Le montant exécuté d'un reversement est égal à la somme de ses affectations vivantes | 17 |
| Les règles encore ouvertes : commission (BD-01), éligibilité (BD-02), paiement (BD-03), livraison (BD-04), réservation (BD-05), remboursement (BD-06) | 14 à 19 |

En production, le rôle PostgreSQL de l'application ne doit avoir ni `TRUNCATE` ni le droit de
désactiver les déclencheurs : ce sont les seuls moyens de contourner les lignes permanentes. Ce
réglage dépend de l'hébergement (BD-12) et sera fait au lot 25. Les fonctions de garde fixent
elles-mêmes leur chemin de recherche : une table temporaire qui porte le nom d'une vraie table ne
peut pas les tromper.

## 6. Données fictives

`pnpm db:seed` charge un jeu de démonstration dans la base de développement :

- deux devises (DJF sans décimale, USD à deux décimales) ;
- les six catégories proposées par le cahier, leurs 18 attributs et leurs choix ;
- un administrateur, un client, un vendeur actif (`@example.test`) ;
- un véhicule approuvé et disponible par catégorie, avec les champs de sa catégorie.

Le script refuse de s'exécuter si `NODE_ENV` vaut `production`, ou si la base n'est pas une base
locale dont le nom finit par `_dev` ou `_test`. Le relancer ne change rien. Il ne crée ni taux, ni
frais, ni moyen de paiement, ni délai, ni réservation, ni vente. Les catégories et les devises
qu'il charge sont des propositions de démonstration : elles ne tranchent ni BD-08 ni BD-11.

Les comptes fictifs n'ont pas de mot de passe : l'authentification arrive au lot 04.
