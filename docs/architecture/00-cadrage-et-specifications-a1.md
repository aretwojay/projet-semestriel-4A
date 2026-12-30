# 00 — Cadrage J1 & Spécifications Fonctionnelles (Livrable A1)

> **Marque Fintech :** **Byte (`byte`)** — *« Le paiement qui fait avancer vos ambitions »*
> **Angle « signature » :** **Angle B — La Marketplace** (déclaré à J1, à verrouiller au comité J3)
> **Architecture de référence :** `v1.0.0` — PostgreSQL + table `jobs` / `LISTEN/NOTIFY`, MongoDB 4 collections, SSE, sans Redis/BullMQ ni 3-D Secure
> **Périmètre :** Tech Lead (Dev) — L'équipe Data (Risque & Fraude) conçoit le moteur de scoring et le pipeline analytique, reliée exclusivement par le contrat HTTP/JSON versionné `v1.0.0`.

---

## 1. Problématique Reformulée (Cohérente Dev ↔ Data)

> *« Comment concevoir et exploiter **Byte**, une plateforme de paiement en ligne sobre, sécurisée et résiliente, capable d'encaisser et de rembourser au centime près des paniers multi-vendeurs (Angle B — Marketplace) via une API publique et un SDK serveur, tout en traçant chaque opération de bout en bout entre PostgreSQL et MongoDB et en appliquant en temps réel (< 300 ms p95) les scores d'un moteur de fraude paramétrable par marchand — sans jamais bloquer l'acheteur en cas de panne ? »*

Cette reformulation s'articule directement avec la problématique de l'équipe Data : *« les Tech Lead font circuler les paiements et appliquent les décisions métier ; les Data mesurent le risque acheteur et vendeur à partir de signaux strictement pseudonymisés et améliorent le modèle grâce à la boucle de rétroaction asynchrone. »*

---

## 2. Sujet J1 — Marchands Fictifs Chiffrés & Angle B

### 2.1 Marchands de Référence

Les deux marchands de secteurs distincts alimentent les démonstrations, le site de test (`apps/demo-merchant`), le seed PostgreSQL et le contrat Dev ↔ Data (`section 2`).

| `merchantId` | Nom | Secteur | Modèle | Panier moyen | Volume mensuel | Pays des acheteurs | Devise (encaissement → règlement) |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `merch_bytemarket` | **ByteMarket** | **Marketplace généraliste** (Maison & Déco, Mode, Beauté, Culture, Enfants, High-tech) | Marketplace, **13 vendeurs** (`seller_01`..`seller_13`) | `129,00 €` (`12900` cts) | `12 000` tx / mois | `FR` 65 %, `BE` 15 %, `DE` 12 %, `ES` 8 % | `EUR` → `EUR` |
| `merch_novatech_gear` | **NovaTech Gear** | **E-commerce spécialisé High-tech** (vente directe B2C) | Vente directe, vendeur maison (`merch_novatech_gear_house`) | `89,00 €` (`8900` cts) | `25 000` tx / mois | `US` 40 %, `GB` 30 %, `FR` 20 %, `CH` 10 % | `EUR`, `USD`, `GBP`, `CHF` → `EUR` |

**Volumétrie combinée de référence :** `37 000` transactions/mois (`444 000` tx/an). Sur la fenêtre de génération Data de 14 mois (`2025-11-01` → `2026-12-31`), cela représente environ `518 000` transactions.

### 2.2 Verrouillage de l'Angle B — La Marketplace

- **≥ 10 vendeurs simulés :** `13` vendeurs simulés pour `merch_bytemarket` (`seller_01` à `seller_13`, dont `seller_11` à `seller_13` inscrits en novembre 2026 portant les scénarios de fraude vendeur : vendeur fictif, ventes fantômes, collusion). `merch_novatech_gear` utilise l'identifiant technique unique `merch_novatech_gear_house` (`commission_bps = 0`).
- **Répartition paiements et remboursements vérifiée par tests automatisés :** suite TDD dans `apps/api/test/domain/money.test.ts` (23 tests incluant 2 000 exécutions randomisées seedées sur `BigInt` et la méthode de Hamilton).
- **Isolation stricte des données par vendeur :** filtrage ABAC obligatoire sur `jwt.sellerId` sur PostgreSQL, MongoDB et SSE pour le rôle `MARKETPLACE_SELLER`.

> **Point en cours (côté équipe Data, accepté le 30/12/2026, issue #51) :** le générateur présent dans `data/` (`VoltMarket`/`TicketNest`, 11 vendeurs au total, EUR flottants, hashs 24 car., `shipping_address_hash`) doit être aligné sur le référentiel ci-dessus et la section 2 du contrat `v1.0.0`.

---

## 3. Acteurs, Rôles & Parcours

| Acteur / Rôle | Identifiant RBAC | Parcours principal & Périmètre d'accès |
| :--- | :--- | :--- |
| **Administrateur Plateforme** | `PLATFORM_ADMIN` | Consulte les KPIs globaux multi-marchands, examine les dossiers d'inscription marchand (SIREN + justificatif Kbis) et active les comptes (notification e-mail), suit l'ensemble des transactions/litiges, déclenche une **impersonation marchand de diagnostic** tracée dans `audit_logs` et limitée à 15 min (actions destructrices bloquées). |
| **Marchand Propriétaire** | `MERCHANT_OWNER` | S'inscrit avec SIREN/Kbis, gère les identifiants `APP_ID` / `APP_SECRET` (secret affiché une seule fois, régénération révoquant l'ancien), paramètre la politique fraude (seuils, règles par donnée, listes blanches/noires, décision de repli en mode dégradé), déclenche les remboursements sur captures, crée des liens/QR codes, suit et résout les contestations (`disputes`), gère les utilisateurs de son équipe. |
| **Développeur / Analyste Marchand** | `MERCHANT_DEV_ANALYST` | Consulte les transactions, journaux d'événements et statuts, configure l'URL de webhook et rejoue manuellement les livraisons en échec, traite la **file de validation manuelle fraude** (acceptation ou refus motivé tracé), suit les explications IA sans PII/PAN. Ne peut ni régénérer `APP_SECRET` ni modifier les rôles. |
| **Vendeur Tiers Marketplace** | `MARKETPLACE_SELLER` | Se connecte au back-office avec un `seller_id` rattaché à son compte. Accès **strictement isolé** à ses propres `capture_allocations` et `refund_allocations` (`sellerId === jwt.sellerId`). Aucune visibilité sur les autres vendeurs ni sur la politique fraude globale. |
| **Acheteur** | *Public (Jeton checkout signé, TTL limité)* | Est redirigé vers `/checkout/:token`, consulte le récapitulatif et la ventilation vendeurs, choisit carte de test (validée Luhn) ou wallet simulé, **confirme ou annule** (`CANCELLED`), puis est redirigé vers `returnUrl` ou `cancelUrl` du site marchand. |
| **Intégrateur Technique Marchand** | *Client OAuth2 (`APP_ID`/`APP_SECRET`)* | Obtient un JWT courte durée (15 min) via `POST /oauth/token` (`client_credentials`), intègre `@byte/sdk` côté serveur pour créer des transactions (`Idempotency-Key`), demander des remboursements sur `captureId` et vérifier les signatures HMAC-SHA256 `X-Byte-Signature` des webhooks entrants. |

Les diagrammes de séquence synchrones et asynchrones et la machine à états complète (10 états Transaction, 3 états Opération) figurent dans [03-machine-a-etats-et-sequences.md](./03-machine-a-etats-et-sequences.md).

---

## 4. Règles de Gestion des Remboursements & Split Marketplace (Angle B)

Implémentation canonique : [../../apps/api/src/domain/money.ts](../../apps/api/src/domain/money.ts) (`BigInt` exact, zéro flottant).

1. **Centimes entiers et commission initiale :**
   - Tout montant monétaire est stocké en centimes entiers (`BIGINT` / `INTEGER`).
   - Pour chaque vendeur, la commission est arrondie *half-up* en arithmétique entière exacte :
     `commissionCents = Number((BigInt(grossCents) * BigInt(commissionBps) + 5_000n) / 10_000n)`
   - Le net vendeur vaut exactement `netCents = grossCents - commissionCents` (donc `commissionCents + netCents === grossCents`).
   - Les lignes d'un même `sellerId` sont fusionnées ; des `commissionBps` contradictoires lèvent `InvalidAmountError`.
2. **Conversion vers la devise de règlement (`exchange_rates`, taux quotidien en `rate_micros` avec `1.0 = 1_000_000`) :**
   - `payoutGrossCents` et `payoutCommissionCents` sont convertis en entier (`+ 500_000n / 1_000_000n`), puis ventilés par vendeur via la méthode de **Hamilton (plus fort reste)** pour garantir `Σ payout.commissionCents === payoutCommissionCents`, `Σ payout.netCents === payoutGrossCents - payoutCommissionCents` et zéro valeur négative.
3. **Ancrage obligatoire sur la Capture (`capture_id`) :**
   - Un remboursement (`POST /v1/captures/{captureId}/refunds`) ne peut cibler qu'une capture au statut `SUCCEEDED`. On ne rembourse jamais une intention `PENDING`, `MANUAL_REVIEW` ou `REFUSED`.
4. **Répartition des remboursements partiels multiples (Hamilton) :**
   - En mode `PROPORTIONAL`, `shareRefundBySeller` répartit le montant demandé au prorata des soldes restants par vendeur (les vendeurs déjà à 0 sont ignorés ; le centime indivisible va au plus fort reste, égalité départagée par ordre lexicographique UTF-16 de `sellerId`).
   - En mode `TARGETED`, le marchand précise explicitement `lines: [{ sellerId, amountCents }]` dont la somme doit égaler `totalAmountCents`.
5. **Plafonds cumulés et réservation des remboursements `PENDING` :**
   - Sous verrou transactionnel `SELECT ... FROM captures WHERE id = $1 FOR UPDATE`, la somme des remboursements **`PENDING` + `SUCCEEDED`** est vérifiée :
     - Global : `cumulGlobalPendingOuSucceeded + nouveau <= captures.amount_cents`
     - Par vendeur : `cumulVendeurPendingOuSucceeded + nouveauVendeur <= capture_allocations.gross_cents`
   - Tout dépassement (y compris sur un seul vendeur en `TARGETED`) est rejeté en HTTP `422` (`refund-limit-exceeded`) même si le solde global reste suffisant.
6. **Règle explicite sur la commission Byte lors d'un remboursement :**
   - **Byte restitue sa commission au prorata du montant remboursé** : le vendeur ne rend que le net correspondant, et son solde ne devient jamais négatif du seul fait d'un remboursement. C'est l'application directe du sujet (paiement réparti entre vendeurs et commission, « remboursements répartis en conséquence »).
   - Pour chaque vendeur, sur le solde de la vente (brut et commission restants après déduction des remboursements `PENDING` + `SUCCEEDED`) : `commissionRemboursée = arrondi half-up(remboursement × commissionRestante / brutRestant)` et `netRemboursé = remboursement − commissionRemboursée` (`splitRefund`, `money.ts`).
   - Le remboursement qui solde la vente restitue exactement la commission restante : aucun écart d'arrondi ne s'accumule entre remboursements partiels. Un remboursement `FAILED` libère sa réservation (brut et commission).
   - **Exemple :** `seller_01` a vendu 69,00 € (commission 8,28 €, net reçu 60,72 €). Un remboursement total lui débite 60,72 € et Byte rend 8,28 € ; un remboursement de 34,50 € débite 30,36 € et Byte rend 4,14 €.
   - **Contrepartie assumée :** Byte ne gagne rien sur une vente intégralement remboursée.
7. **Remboursement total :**
   - Dès que `SUM(refunds.amount_cents WHERE status = 'SUCCEEDED') === captures.amount_cents`, la transaction passe à `REFUNDED` et toute nouvelle demande est rejetée.

---

## 5. User Stories Priorisées (MoSCoW) & Critères d'Acceptation

| ID | Priorité | En tant que... | Je veux... | Critères d'Acceptation |
| :--- | :---: | :--- | :--- | :--- |
| **US-01** | **Must** | Marchand / Admin | Soumettre mon inscription (société, SIREN, justificatif Kbis, URLs, devise) et être activé par un administrateur | Compte créé en `PENDING` ; l'admin valide/active → notification e-mail simulée ; `APP_ID`/`APP_SECRET` générés (`APP_SECRET` affiché une seule fois, stocké hashé `argon2id`). |
| **US-02** | **Must** | Intégrateur | Obtenir un JWT courte durée (`POST /oauth/token`) et créer une transaction idempotente (`POST /v1/transactions`) | JWT `aud: "byte-public-api"` TTL 15 min ; `Idempotency-Key` obligatoire : même clé + même payload → rejeu réponse mémorisée ; même clé + payload différent → HTTP `409`. |
| **US-03** | **Must** | Acheteur | Payer par carte de test (Luhn) ou **annuler** sur la page hébergée responsive aux couleurs du marchand | Expiration/CVV vérifiés côté client et serveur ; CVV jamais stocké ; annulation → statut `CANCELLED` + redirection `cancelUrl` ; confirmation → `FRAUD_ANALYZING` puis `PROCESSING` et redirection `returnUrl`. |
| **US-04** | **Must** | Marchand Marketplace | Encaisser un panier multi-vendeurs et déclencher des remboursements partiels/totaux sur une Capture | 13 vendeurs ByteMarket ; split exact en centimes entiers (`BigInt`) ; modes `PROPORTIONAL` (Hamilton) et `TARGETED` ; rejet `422` si dépassement solde global ou vendeur (`PENDING + SUCCEEDED`). |
| **US-05** | **Must** | Vendeur Marketplace | Consulter uniquement mes ventes, commissions et remboursements | Jeton `MARKETPLACE_SELLER` filtré sur `jwt.sellerId` en PostgreSQL, MongoDB et SSE ; accès aux données d'un autre vendeur → HTTP `403`. |
| **US-06** | **Must** | Marchand / Analyste | Paramétrer les règles fraude (seuils, règles par donnée, listes, repli dégradé) et traiter la file de validation manuelle | Seuils `autoAcceptMax` / `autoRefuseMin`, seuils `featureScores`, `allowlist`/`blocklist`, `degradedFallbackDecision` ; en revue manuelle : 6 scores par famille affichés, motif obligatoire, auteur + date tracés dans `audit_logs`, envoi PSP uniquement après `APPROVE`. |
| **US-07** | **Must** | Intégrateur / Analyste | Recevoir les notifications PSP asynchrones, les webhooks HMAC signés (retries + rejeu) et les mises à jour temps réel SSE | `apps/psp-emulator` (~10 s, callback HMAC) ; `WEBHOOK_SEND` (6 retries `10s..2h`) journalisé dans MongoDB `webhook_deliveries` avec rejeu manuel ; flux SSE isolé par `merchantId`/`sellerId` avec `Last-Event-ID` (< 2 s). |
| **US-08** | **Should** *(Bonus 1)* | Marchand / Admin | Ouvrir et résoudre une contestation (`disputes` : `OPEN` → `WON` / `LOST`) liée à une capture | Pièce justificative simulée, impact visible sur le solde marchand/vendeur, envoi automatique `DISPUTE_OPENED` / `DISPUTE_RESOLVED` vers `/v1/feedback` et webhook `dispute.*`. |
| **US-09** | **Should** *(Bonus 2)* | Marchand | Créer un lien et un QR code de paiement partageables sans site web | `POST /v1/payment-links` génère un lien signé + `qrPayload` (expiration configurable) ; paiement suivi en temps réel via SSE et webhook `payment_link.paid`. |
| **US-10** | **Should** | Administrateur | Diagnostiquer un compte marchand via une impersonation tracée et limitée | Session temporaire (15 min max), bannière persistante visible, actions destructrices (régénération des secrets, remboursements, litiges, décisions et politique de fraude, suppression) interdites, journalisation immuable dans MongoDB `audit_logs`. |

> **Note B8 (Tronc commun) :** l'assistant IA d'explication des décisions de fraude à partir des `featureScores` et `reasonCodes` (sans aucune donnée de carte ni donnée personnelle) est prévu au Sprint 3 (hors bonus).

---

## 6. Analyse des Risques Fonctionnels & Techniques (Triée par Criticité)

| Risque | Type | Probabilité (1–5) | Impact (1–5) | Criticité (P×I) | Parade Technique & Organisationnelle |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Retard ou indisponibilité du moteur de fraude Data | Tech / Projet | 4 | 5 | **20** | Contrat `v1.0.0` + bouchon `apps/fraud-mock` + `AbortController` `250 ms` + repli immédiat `policy.degradedFallbackDecision` journalisé (`degradedMode: true`). |
| Perte ou désynchronisation d'événement entre PostgreSQL et MongoDB | Tech | 3 | 5 | **15** | Job `SYNC_MONGO` inséré dans la **même transaction SQL** + `pg_notify('byte_jobs')` + `locked_at` (reprise 60 s) + `sequence_number` + réconciliation horaire `RECONCILE_MONGO`. |
| Panne, timeout ou callback en double de l'émulateur PSP | Fonctionnel / Tech | 3 | 4 | **12** | Callback HMAC idempotent (transition ignorée si déjà appliquée), retries `PSP_SEND` (6 paliers `10s..2h`), statut `FAILED` rejouable en back-office. |
| Écart de centimes sur splits FX ou remboursements partiels multiples | Fonctionnel | 3 | 4 | **12** | Centimes entiers `BigInt`, méthode de Hamilton, test de propriété seedé (2 000 runs) + réservation `PENDING + SUCCEEDED` sous `SELECT FOR UPDATE`. |
| Fuite de données de carte (PAN/CVV) dans les logs, erreurs ou vers Data/IA | Sécurité | 2 | 5 | **10** | Cartes de test Luhn uniquement, suppression immédiate du CVV, HMAC `cardFingerprint`, redaction Pino testée, réponses RFC 9457 sans corps brut, `additionalProperties: false`. |
| Rupture d'isolation des données entre vendeurs (Angle B) | Sécurité / Métier | 2 | 5 | **10** | Middleware ABAC imposant `sellerId === jwt.sellerId` sur SQL, MongoDB et SSE pour `MARKETPLACE_SELLER` + tests automatisés d'isolation. |
| Échec de récupération quotidienne des taux de change FX | Fonctionnel | 2 | 4 | **8** | Conservation du dernier taux valide dans `exchange_rates` avec alerte opérateur (`fetched_at` > 36 h) et repli manuel admin sans bloquer les paiements EUR. |
| Contestation / chargeback tardif après remboursement partiel | Fonctionnel | 2 | 3 | **6** | `disputes` rattaché à `capture_id`, suivi distinct de `cumulativeRefundedCents` (contrat Data §4.4) et alerte back-office. |
