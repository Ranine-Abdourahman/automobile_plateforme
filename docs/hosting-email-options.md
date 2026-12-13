# Hébergement et e-mail : comparaison pour décider

Préparé le 13 décembre 2026 pour les décisions BD-12 (hébergement), CT-03 (service d'e-mail) et,
en partie, CT-04 (stockage). Document d'aide à la décision : **rien n'est choisi tant que le porteur
du projet n'a pas tranché**.

Les prix viennent des pages officielles quand elles ont pu être lues, sinon de comparatifs récents
(liens en fin de document). Ils sont hors taxes, en dollars ou en euros selon le fournisseur, et
**changent souvent** : plusieurs hausses ont eu lieu en 2026. À revérifier sur la page officielle le
jour de la commande.

## 1. Ce que la plateforme demande

| Besoin | Pourquoi | Conséquence pour le choix |
|--------|----------|---------------------------|
| Une application Next.js toujours allumée | Le site | Tout hébergeur Node.js |
| Un **worker** permanent (ou lancé chaque minute) | E-mails, fin des blocages de commande, documents PDF | Exclut les offres « sans serveur » seules (type Vercel) |
| PostgreSQL 18 | La base | Base gérée ou installée sur le serveur ; vérifier que la version 18 est proposée |
| **Fichiers privés partagés entre le site et le worker** | Le worker crée les PDF, le site les sert ; justificatifs, photos, preuves de remise | Soit une seule machine (dossier commun), soit un stockage objet (adaptateur à développer, CT-04) |
| HTTPS, sauvegardes hors du serveur | Sécurité, reprise (`deployment.md`) | Sauvegarde automatique ou copie de `pnpm ops:backup` ailleurs |
| Deux environnements séparés | Préproduction et production (`deployment.md`) | Coût à prévoir deux fois (la préproduction peut être plus petite) |

**Où héberger ?** Djibouti Telecom échange son trafic aux points d'échange France-IX de Paris et de
Marseille, et les câbles sous-marins vers l'Europe passent par la mer Rouge : un hébergement en
**France** (ou en Allemagne) est le choix naturel. Aucune mesure de latence n'a été trouvée : faire
un test simple depuis Djibouti (ping vers une machine d'essai de chaque fournisseur) avant de
signer.

## 2. Hébergement : quatre façons de faire

### A. Un serveur virtuel (VPS) en France, tout sur la même machine

Le site, le worker, PostgreSQL et le dossier des fichiers tournent sur un même serveur. C'est la
forme pour laquelle le code est déjà prêt (stockage `local`, `deployment.md`).

| Fournisseur | Offre | Prix indicatif | Remarques |
|-------------|-------|----------------|-----------|
| **OVHcloud** (français) | VPS-1 : 4 vCPU, 8 Go, 75 Go | 6,49 € HT/mois (prix d'avril 2026, blog officiel) | Centres en France ; trafic illimité ; sauvegarde automatique en option (prix à vérifier) |
| OVHcloud | VPS-2 | 9,99 € HT/mois (même source) | Marge pour la production |
| Hetzner (allemand) | Serveurs partagés | à partir de 5,49 € HT/mois | **Déconseillé pour l'instant** : fortes hausses en 2026 et certaines offres indiquées « non disponibles » à la commande |

- **Pour** : le moins cher (préproduction + production ≈ 16 € HT/mois chez OVHcloud), aucun
  développement à faire, fichiers partagés naturellement.
- **Contre** : il faut **quelqu'un pour administrer le serveur** (mises à jour de sécurité, pare-feu,
  surveillance, sauvegardes copiées ailleurs). Sans cette personne, c'est un risque réel.

### B. Une plateforme gérée (PaaS) : Render ou Railway

Le fournisseur fait tourner le site, le worker et la base ; pas de serveur à administrer.

| Fournisseur | Ce qu'il faudrait | Prix indicatif |
|-------------|-------------------|----------------|
| **Render** | Site (512 Mo à 2 Go) 7 à 25 $ ; worker 7 $ ; PostgreSQL 1 Go 19 $ ; disque 0,25 $/Go | ≈ 35 à 55 $/mois par environnement ; formule Pro 25 $/mois pour travailler à plusieurs |
| Railway | Formule Hobby 5 $ ou Pro 20 $, puis consommation | ≈ 20 à 40 $/mois selon les comparatifs |

- **Pour** : rien à administrer, sauvegardes de base incluses chez Render (restauration à un
  instant donné sur 3 à 7 jours selon la formule).
- **Contre** : un disque n'est attaché qu'à **un seul** service : le site et le worker ne peuvent
  pas partager les fichiers. Il faut donc d'abord **développer l'adaptateur de stockage objet**
  (CT-04) et payer ce stockage. Coût mensuel 3 à 6 fois plus élevé que A. Vérifier que PostgreSQL 18
  et une région européenne (Francfort) sont proposés.

### C. Mixte : un serveur pour l'application, une base gérée

| Fournisseur | Ce qu'il faudrait | Prix indicatif |
|-------------|-------------------|----------------|
| DigitalOcean (Francfort ou Amsterdam) | Serveur 2 vCPU / 4 Go 24 $ + PostgreSQL géré 1 Go 15 $ | ≈ 39 $/mois par environnement |

- **Pour** : la base (la partie la plus précieuse) est sauvegardée et entretenue par le
  fournisseur ; fichiers partagés sur le serveur.
- **Contre** : il reste un serveur à administrer ; plus cher que A.

### D. Hébergement à Djibouti

Le Djibouti Data Center (neutre, relié aux câbles sous-marins) et Djibouti Telecom proposent de
l'hébergement. Avantage : la proximité des utilisateurs. Inconvénients : il s'agit surtout
d'hébergement de matériel (il faut fournir et administrer le serveur), et aucun prix public n'a été
trouvé. **À demander sur devis**, surtout si une règle impose de garder les données à Djibouti
(question à poser au conseil juridique, non tranchée ici).

### Exclu : Vercel et les offres « sans serveur » seules

Pas de processus permanent pour le worker ni de dossier de fichiers durable : il faudrait réécrire
une partie de l'application.

## 3. Service d'e-mail (SMTP)

Le code envoie par **SMTP standard** (CT-03) : tous les services ci-dessous conviennent sans
développement. Quel que soit le choix, il faut **un nom de domaine** (BD-12) pour authentifier les
envois (enregistrements SPF, DKIM et DMARC), sinon les messages finissent en indésirables.

| Service | Gratuit | Premier palier payant | Remarques |
|---------|---------|-----------------------|-----------|
| **Brevo** (français) | 300 e-mails/jour (tous envois confondus) | à partir de 9 $/mois, sans limite par jour | Interface et support en français ; pied de page Brevo sur l'offre gratuite selon les comparatifs |
| Mailjet (origine française) | 6 000/mois, 200/jour | ≈ 9 $/mois | Logo Mailjet sur l'offre gratuite |
| **Postmark** | 100/mois (essais) | 15 $/mois pour 10 000 | Réputation de meilleure délivrabilité pour les e-mails transactionnels |
| Amazon SES | — | 0,10 à 0,16 $ les 1 000 | Le moins cher en volume, mais réglage technique (compte AWS, sortie du « bac à sable », gestion des rebonds) |
| Resend | 3 000/mois, 100/jour | 20 $/mois pour 50 000 | Simple, orienté développeurs |
| Scaleway (Paris) | — | prix non confirmé (page officielle inaccessible) | Hébergé en France |

**Volume à prévoir** : codes de connexion, invitations, accusés et notifications de commande. Au
lancement, les offres gratuites de 200 à 300 e-mails par jour suffisent tant que l'activité reste
modeste ; le volume réel se lira dans Administration › Envois.

**Pour la préproduction** : aucun e-mail ne doit atteindre une vraie boîte.

- **Mailpit** (logiciel libre, gratuit) installé sur le serveur de préproduction : il capture
  tous les messages et les montre dans une page web. Idéal avec l'option A ou C.
- Mailtrap (service en ligne) : 50 messages/mois gratuits, 17 $/mois pour 500. Utile avec
  l'option B.

## 4. Recommandation

**Hébergement**

- **Si une personne (ou un prestataire local) peut administrer un serveur Linux** : option **A,
  OVHcloud VPS en France**. Un VPS-1 pour la préproduction, un VPS-2 pour la production, PostgreSQL
  sur chacun, et une copie quotidienne de `pnpm ops:backup` hors du serveur. Environ 16 € HT/mois,
  aucun développement préalable, mise en ligne la plus rapide.
- **Si personne ne peut administrer** : option **B, Render (région Francfort)**, après le
  développement de l'adaptateur de stockage objet. Plus cher (≈ 70 à 110 $/mois pour les deux
  environnements), mais rien à entretenir.

**E-mail**

- **Brevo** pour commencer (gratuit, en français, SMTP), passage au palier payant pour retirer les
  limites. **Postmark** si les messages arrivent mal ou si le volume grandit.
- **Mailpit** sur la préproduction.

## 5. Questions à trancher

1. Budget mensuel accepté pour l'hébergement et l'e-mail ?
2. Qui administre le serveur (personne interne, prestataire, personne) ? C'est ce qui départage A et B.
3. Les données doivent-elles rester à Djibouti (question juridique) ?
4. Nom de domaine choisi (nécessaire pour l'e-mail et le HTTPS) ?
5. Volume attendu les premiers mois (vendeurs, annonces, commandes) ?

## Sources

- OVHcloud, évolution des prix VPS : https://blog.ovhcloud.com/en/posts/pricing-evolution-of-public-cloud-bare-metal-and-vps-at-ovhcloud/
- Render, tarifs officiels : https://render.com/pricing
- Hetzner Cloud, page officielle : https://www.hetzner.com/cloud/ ; hausses 2026 : https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/
- Railway, formules : https://docs.railway.com/pricing/plans
- DigitalOcean, comparatif 2026 : https://betterstack.com/community/guides/web-servers/digitalocean-review/
- Brevo, comparatif 2026 : https://smtpcompared.com/reviews/brevo/
- Mailjet et Resend, comparatif 2026 : https://freetier.co/articles/free-email-sending-tiers-2026
- Postmark et Amazon SES, comparatif 2026 : https://www.mailblast.io/blog/ses/amazon-ses-vs-postmark
- Mailtrap, tarifs officiels : https://mailtrap.io/pricing/
- Djibouti Telecom et France-IX : https://franceix.net/en/events-and-news/press/djibouti-telecom-peers-france-ix-paris-and-marseille-internet-ex/
- Djibouti Data Center : https://inflect.com/datacenters/emea/djibouti
