# 02 — Modèle Conceptuel & Logique de Données (MCD / MLD)

## 1. Modèle Conceptuel de Données (MCD — PostgreSQL 16)

Le modèle est volontairement sobre autour de **14 tables normalisées** :
- Pas de ledger en partie double (`captures` et `refunds` portent directement les montants et parts vendeurs).
- Un remboursement (`REFUND`) pointe **obligatoirement** sur une `CAPTURE` réussie (`capture_id`), jamais sur l'intention initiale.
- L'e-mail acheteur est isolé dans **`buyer_contacts`** (chiffré au repos) afin d'appliquer l'effacement RGPD sans réécrire les journaux immuables MongoDB.

```mermaid
erDiagram
    MERCHANT ||--o{ USER : "emploie"
    MERCHANT ||--o{ SELLER : "référence"
    MERCHANT ||--o{ TRANSACTION : "encaisse"
    MERCHANT ||--o{ PAYMENT_LINK : "génère"
    MERCHANT ||--o{ IDEMPOTENCY_KEY : "protège"

    PAYMENT_LINK ||--o{ TRANSACTION : "crée"
    TRANSACTION ||--o| BUYER_CONTACT : "isole PII"

    TRANSACTION ||--o{ CAPTURE : "déclenche"
    CAPTURE ||--|{ CAPTURE_ALLOCATION : "ventile par vendeur"
    SELLER ||--o{ CAPTURE_ALLOCATION : "reçoit"

    CAPTURE ||--o{ REFUND : "est remboursée par"
    REFUND ||--|{ REFUND_ALLOCATION : "débite par vendeur"
    CAPTURE_ALLOCATION ||--o{ REFUND_ALLOCATION : "limite solde"
    SELLER ||--o{ REFUND_ALLOCATION : "est débité"

    CAPTURE ||--o{ DISPUTE : "est contestée via"
    TRANSACTION ||--o{ JOB : "planifie"
```

---

## 2. Modèle Logique de Données (MLD — PostgreSQL 16)

### 2.1 Comptes, Rôles, Contacts Acheteur & Vendeurs

| Table | Colonnes principales & types SQL | Contraintes & Index justifiés |
| :--- | :--- | :--- |
| `merchants` | `id TEXT PK`, `name TEXT`, `siren CHAR(9) UNIQUE`, `kbis_ref TEXT`, `status TEXT`, `is_marketplace BOOLEAN`, `settlement_currency CHAR(3)`, `app_id TEXT UNIQUE`, `app_secret_hash TEXT`, `app_secret_rotated_at TIMESTAMPTZ`, `webhook_url TEXT`, `webhook_secret_enc TEXT`, `fraud_policy JSONB`, `created_at TIMESTAMPTZ` | `CHECK (status IN ('PENDING','ACTIVE','SUSPENDED'))`, `CHECK (settlement_currency IN ('EUR','USD','GBP','CHF'))`. `webhook_secret_enc` chiffré AES-256-GCM. `fraud_policy` porte `autoAcceptMaxScore`, `autoRefuseMinScore`, `perFeatureReviewThresholds`, `allowlist`, `blocklist`, `degradedFallbackDecision`. |
| `users` | `id TEXT PK`, `merchant_id TEXT FK NULL`, `seller_id TEXT FK NULL`, `email TEXT UNIQUE`, `password_hash TEXT`, `role TEXT`, `created_at TIMESTAMPTZ` | `CHECK (role IN ('PLATFORM_ADMIN','MERCHANT_OWNER','MERCHANT_DEV_ANALYST','MARKETPLACE_SELLER'))`. `CHECK ((role = 'MARKETPLACE_SELLER') = (seller_id IS NOT NULL))`. Index `(merchant_id, role)`. `password_hash` en `argon2id`. |
| `buyer_contacts` | `transaction_id TEXT PK FK`, `email_enc TEXT`, `erased_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ` | **Seule table** stockant l'e-mail acheteur (chiffré au repos). Jamais copiée dans MongoDB ni transmise à Data/IA. Index partiel `WHERE erased_at IS NULL` pour la purge RGPD à 13 mois. |
| `sellers` | `id TEXT PK`, `merchant_id TEXT FK`, `display_name TEXT`, `category TEXT`, `country CHAR(2)`, `commission_bps INTEGER`, `onboarded_at TIMESTAMPTZ` | `CHECK (commission_bps BETWEEN 0 AND 5000)`. Index `(merchant_id, id)` pour isolation et résolution du référentiel Angle B (`seller_01`..`seller_13`, `merch_novatech_gear_house`). |
| `exchange_rates` | `(base_currency CHAR(3), target_currency CHAR(3), rate_date DATE) PK`, `rate_micros BIGINT`, `fetched_at TIMESTAMPTZ` | `CHECK (rate_micros > 0)`. Historisation quotidienne permettant de rejouer/auditer exactement le taux appliqué à chaque transaction. |

### 2.2 Paiements, Captures, Remboursements, Litiges & Liens QR

| Table | Colonnes principales & types SQL | Contraintes & Index justifiés |
| :--- | :--- | :--- |
| `transactions` | `id TEXT PK (tx_...)`, `merchant_id TEXT FK`, `payment_link_id TEXT FK NULL`, `order_ref TEXT`, `amount_cents BIGINT`, `currency CHAR(3)`, `status TEXT`, `correlation_id TEXT`, `fraud_scoring_id TEXT NULL`, `fraud_score INTEGER NULL`, `fraud_feature_scores JSONB NULL`, `degraded_mode BOOLEAN`, `requested_splits JSONB`, `sequence_counter BIGINT DEFAULT 0`, `expires_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ` | `CHECK (amount_cents > 0)`, `CHECK (fraud_score IS NULL OR fraud_score BETWEEN 0 AND 100)`, `CHECK (status IN ('PENDING','CANCELLED','EXPIRED','FRAUD_ANALYZING','MANUAL_REVIEW','PROCESSING','CAPTURED','PARTIALLY_REFUNDED','REFUNDED','REFUSED'))`. Index `(merchant_id, created_at DESC)` (pagination curseur), `(status, expires_at)` (expiration). |
| `captures` | `id TEXT PK (cap_...)`, `transaction_id TEXT FK`, `psp_ref TEXT UNIQUE NULL`, `amount_cents BIGINT`, `currency CHAR(3)`, `settlement_amount_cents BIGINT`, `settlement_currency CHAR(3)`, `fx_rate_micros BIGINT`, `status TEXT`, `captured_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ` | `CHECK (amount_cents > 0 AND settlement_amount_cents > 0)`, `CHECK (status IN ('PENDING','SUCCEEDED','FAILED'))`. Index unique partiel `UNIQUE (transaction_id) WHERE status IN ('PENDING','SUCCEEDED')` : au plus une capture **en cours ou réussie** par transaction. Une seconde soumission est donc rejetée avant tout envoi au PSP. |
| `capture_allocations` | `id TEXT PK`, `capture_id TEXT FK`, `seller_id TEXT FK`, `gross_cents BIGINT`, `commission_cents BIGINT`, `net_cents BIGINT`, `settlement_gross_cents BIGINT`, `settlement_commission_cents BIGINT`, `settlement_net_cents BIGINT` | `UNIQUE (capture_id, seller_id)`, `CHECK (gross_cents > 0 AND commission_cents >= 0 AND net_cents >= 0)`, `CHECK (commission_cents + net_cents = gross_cents)`, `CHECK (settlement_commission_cents + settlement_net_cents = settlement_gross_cents)`. Index `(seller_id, capture_id)` (isolation vendeur ABAC). |
| `refunds` | `id TEXT PK (ref_...)`, `capture_id TEXT FK NOT NULL`, `mode TEXT`, `amount_cents BIGINT`, `reason TEXT`, `status TEXT`, `psp_ref TEXT UNIQUE NULL`, `created_at TIMESTAMPTZ` | `CHECK (amount_cents > 0)`, `CHECK (mode IN ('PROPORTIONAL','TARGETED'))`, `CHECK (reason IN ('CUSTOMER_REQUEST','FRAUD_SUSPECTED','SELLER_ISSUE','DUPLICATE','OTHER'))`, `CHECK (status IN ('PENDING','SUCCEEDED','FAILED'))`. Index `(capture_id, status)` (contrôle rapide `PENDING + SUCCEEDED <= captures.amount_cents` sous `SELECT FOR UPDATE`). |
| `refund_allocations` | `id TEXT PK`, `refund_id TEXT FK`, `capture_allocation_id TEXT FK`, `seller_id TEXT FK`, `refund_cents BIGINT`, `commission_refund_cents BIGINT`, `net_refund_cents BIGINT` | `UNIQUE (refund_id, capture_allocation_id)`, `CHECK (refund_cents > 0 AND commission_refund_cents >= 0 AND net_refund_cents >= 0)`, `CHECK (commission_refund_cents + net_refund_cents = refund_cents)`. Index `(capture_allocation_id)` et `(seller_id, refund_id)`. **Commission restituée au prorata** : plafonds par vendeur `capture_allocations.gross_cents` (remboursement) et `commission_cents` (commission rendue). |
| `disputes` | `id TEXT PK (dsp_...)`, `capture_id TEXT FK`, `amount_cents BIGINT`, `reason TEXT`, `status TEXT`, `evidence_summary TEXT NULL`, `opened_at TIMESTAMPTZ`, `resolved_at TIMESTAMPTZ NULL` | `CHECK (amount_cents > 0)`, `CHECK (reason IN ('FRAUDULENT_USE','NOT_RECEIVED','NOT_AS_DESCRIBED','DUPLICATE','OTHER'))`, `CHECK (status IN ('OPEN','WON','LOST'))`. Index `(capture_id, status)` (bonus Disputes). |
| `payment_links` | `id TEXT PK (pl_...)`, `merchant_id TEXT FK`, `label TEXT`, `token_hash TEXT UNIQUE`, `amount_cents BIGINT`, `currency CHAR(3)`, `requested_splits JSONB`, `qr_payload TEXT`, `expires_at TIMESTAMPTZ`, `status TEXT` | `CHECK (amount_cents > 0)`, `CHECK (status IN ('ACTIVE','PAID','EXPIRED'))`. Index `(merchant_id, status, expires_at)` (bonus Liens & QR codes). |

### 2.3 Robustesse & File Asynchrone

| Table | Colonnes principales & types SQL | Contraintes & Index justifiés |
| :--- | :--- | :--- |
| `idempotency_keys` | `(merchant_id TEXT, key TEXT) PK`, `request_hash CHAR(64)`, `response_status INTEGER`, `response_body JSONB`, `expires_at TIMESTAMPTZ` | Index `expires_at` pour purge quotidienne (> 30 jours). Rejet HTTP `409` si même clé avec `request_hash` différent. |
| `jobs` | `id BIGSERIAL PK`, `transaction_id TEXT FK NULL`, `correlation_id TEXT`, `sequence_number BIGINT NULL`, `type TEXT`, `payload JSONB`, `status TEXT`, `attempts INTEGER DEFAULT 0`, `run_at TIMESTAMPTZ`, `locked_at TIMESTAMPTZ NULL`, `last_error TEXT NULL`, `created_at TIMESTAMPTZ` | `CHECK (type IN ('PSP_SEND','SYNC_MONGO','WEBHOOK_SEND','FRAUD_FEEDBACK','RECONCILE_MONGO'))`, `CHECK (status IN ('PENDING','PROCESSING','DONE','FAILED'))`. **Index partiel** `CREATE INDEX idx_jobs_runnable ON jobs (run_at) WHERE status = 'PENDING'` + `idx_jobs_stale ON jobs (locked_at) WHERE status = 'PROCESSING'` (récupération crash 60 s via `SKIP LOCKED`). |

### 2.4 Politique de Rétention, Archivage & Volumétrie (Base J1 : 37 000 tx/mois)

- **Projection volumétrie (444 000 tx/an) :**
  - PostgreSQL : ~444k `transactions`, ~444k `captures`, ~800k `capture_allocations` (ByteMarket ~2–3 vendeurs/panier), ~45k `refunds`, ~2M `jobs` (purgés à 30 j après `DONE`). Volume estimé : **~1,2 Go/an** (hors archivage).
  - MongoDB : ~2,5M `payment_events` (~1 Ko/doc), ~1M `webhook_deliveries` (TTL 90 j), ~100k `audit_logs`. Volume estimé : **~3,5 Go/an** actif (stabilisé grâce aux TTL).
- **Rétention :** `buyer_contacts` (13 mois puis effacement/anonymisation), `transactions`/`captures`/`refunds`/`disputes` (10 ans, obligation comptable), `jobs` `DONE` (purge 30 jours), `idempotency_keys` (purge 30 jours).

---

## 3. Modèle Documentaire (MongoDB 7 — 4 Collections)

Toutes les collections excluent formellement toute donnée de carte (PAN/CVV), e-mail ou IP en clair.

### 3.1 `payment_events` (Journal chronologique immuable)
```json
{
  "eventId": "evt_01JBYT48292_004",
  "transactionId": "tx_9a1b2c3d4e5f60718293a4b5c6d7e8f9",
  "merchantId": "merch_bytemarket",
  "sellerIds": ["seller_01", "seller_02"],
  "correlationId": "corr_01JBYT48292",
  "sequenceNumber": 4,
  "eventType": "transaction.captured",
  "fromStatus": "PROCESSING",
  "toStatus": "CAPTURED",
  "failureReason": null,
  "payload": { "captureId": "cap_01JBYT", "amountCents": 12900, "currency": "EUR", "degradedMode": false },
  "occurredAt": "2026-12-18T14:02:11.240Z",
  "projectedAt": "2026-12-18T14:02:11.410Z"
}
```
- **Index :** `UNIQUE(eventId)`, `(correlationId, sequenceNumber)`, `(merchantId, occurredAt DESC)`, multikey `(sellerIds, occurredAt DESC)`.
- **Rétention :** 12 mois actif, puis export/archivage froid.

### 3.2 `webhook_deliveries` (Journal des livraisons & rejeu manuel)
```json
{
  "deliveryId": "whd_01JBYT_01",
  "eventId": "evt_01JBYT48292_004",
  "merchantId": "merch_bytemarket",
  "transactionId": "tx_9a1b2c3d4e5f60718293a4b5c6d7e8f9",
  "correlationId": "corr_01JBYT48292",
  "eventType": "payment.succeeded",
  "targetUrl": "https://demo-merchant.local/webhooks/byte",
  "attempt": 1,
  "httpStatus": 200,
  "latencyMs": 42,
  "status": "DELIVERED",
  "payload": { "type": "payment.succeeded", "data": { "transactionId": "tx_...", "captureId": "cap_..." } },
  "deliveredAt": "2026-12-18T14:02:11.550Z"
}
```
- **Index :** `(merchantId, deliveredAt DESC)`, `(transactionId, deliveredAt DESC)`, `(status, deliveredAt DESC)`, **TTL 90 jours** sur `deliveredAt` (sauf métadonnées résumées).

### 3.3 `dashboard_views` (Vues de lecture KPIs & recherche)

La collection contient deux types de documents, distingués par `kind`. `sequenceNumber` est monotone **par transaction** : la garde d'ordre n'a donc de sens que sur le document d'une transaction, jamais sur un agrégat qui en mélange plusieurs.

**`TRANSACTION`** : dernier état connu d'une transaction (recherche et source des agrégats).
```json
{
  "_id": "tx:tx_9a1b2c3d4e5f60718293a4b5c6d7e8f9",
  "kind": "TRANSACTION",
  "merchantId": "merch_bytemarket",
  "day": "2026-12-18",
  "status": "PARTIALLY_REFUNDED",
  "lastSequenceNumber": 6,
  "capturedCents": 12900,
  "refundedCents": 3500,
  "refusedForFraud": false,
  "degradedMode": false,
  "sellers": [
    { "sellerId": "seller_01", "grossCents": 6900, "refundedCents": 0 },
    { "sellerId": "seller_02", "grossCents": 3500, "refundedCents": 3500 },
    { "sellerId": "seller_03", "grossCents": 2500, "refundedCents": 0 }
  ]
}
```

**`DAY`** : agrégat par jour, pour le marchand (`sellerId: null`) ou pour un vendeur.
```json
{
  "_id": "day:merch_bytemarket:2026-12-18",
  "kind": "DAY",
  "merchantId": "merch_bytemarket",
  "sellerId": null,
  "day": "2026-12-18",
  "grossCapturedCents": 4820000,
  "refundedCents": 185000,
  "txCount": 374,
  "capturedCount": 362,
  "refusedFraudCount": 4,
  "manualReviewPendingCount": 2,
  "degradedCount": 0,
  "updatedAt": "2026-12-18T14:02:11.420Z"
}
```

- **Mise à jour, à chaque job `SYNC_MONGO` :**
  1. insertion de l'événement dans `payment_events` (un `eventId` déjà présent est ignoré, puis les étapes suivantes sont rejouées sans risque) ;
  2. remplacement du document `TRANSACTION` uniquement si `lastSequenceNumber < event.sequenceNumber`. L'événement porte l'état complet de la transaction : en sauter un plus ancien ne perd rien ;
  3. **recalcul complet** des documents `DAY` concernés (`$match` sur `merchantId` + `day`, `$group`, puis remplacement). Aucun compteur n'est incrémenté : le résultat ne dépend ni de l'ordre, ni du nombre de rejeux.
- **Concurrence :** les étapes 2 et 3 s'exécutent sous `pg_advisory_xact_lock(hashtext(merchantId || day))`, pour qu'un worker ne remplace pas un agrégat récent par un calcul plus ancien.
- **`day` :** jour de création de la transaction (UTC). Un remboursement ultérieur est rattaché au jour de la vente.
- **Isolation vendeur :** un `MARKETPLACE_SELLER` lit ses documents `DAY` (`sellerId` = le sien) ; un document `TRANSACTION` ne lui est renvoyé que réduit à sa propre entrée de `sellers[]`.
- **Index :** `UNIQUE(merchantId, sellerId, day)` partiel sur `kind = "DAY"`, `(merchantId, day)` partiel sur `kind = "TRANSACTION"`, `(sellerId, day DESC)`.

### 3.4 `audit_logs` (Décisions manuelles fraude & impersonation Admin)
```json
{
  "auditId": "aud_01JBYT_99",
  "action": "IMPERSONATION_STARTED",
  "actorUserId": "usr_admin_alex",
  "actorRole": "PLATFORM_ADMIN",
  "targetMerchantId": "merch_bytemarket",
  "targetTransactionId": null,
  "reason": "Diagnostic webhook timeout signalé par le support",
  "expiresAt": "2026-12-18T14:17:00.000Z",
  "correlationId": "corr_01JBYT_ADMIN",
  "occurredAt": "2026-12-18T14:02:00.000Z"
}
```
- **Actions tracées :** `MANUAL_REVIEW_APPROVED`, `MANUAL_REVIEW_REJECTED`, `MERCHANT_ACTIVATED`, `FRAUD_POLICY_UPDATED`, `API_SECRET_ROTATED`, `IMPERSONATION_STARTED`, `IMPERSONATION_ENDED`.
- **Index :** `(actorUserId, occurredAt DESC)`, `(targetMerchantId, occurredAt DESC)`. **Rétention :** durée de la relation contractuelle + 5 ans (pas de purge TTL automatique).

---

## 4. Règles d'Arrondis Exactes (`BigInt` & Méthode de Hamilton)

Pour éviter que *« la somme des arrondis soit différente de l'arrondi des sommes »* (implémenté dans `apps/api/src/domain/money.ts`) :

1. **Tout est en centimes entiers** (`BIGINT` en base, `BigInt` en mémoire pour toute multiplication/division intermédiaire).
2. **Commission par ligne vendeur (arrondi entier exact *half-up*, zéro flottant) :**
   - `commission_i = Number((BigInt(gross_i) * BigInt(bps_i) + 5_000n) / 10_000n)`
   - `net_i = gross_i - commission_i`
3. **Répartition d'un total $T$ sur $N$ vendeurs (conversion FX ou remboursement proportionnel) :**
   - Part entière $q_i = \lfloor \frac{T \cdot w_i}{W} \rfloor$ et reste $r_i = (T \cdot w_i) \bmod W$ calculés en `BigInt`.
   - Les $K = T - \sum q_i$ centimes restants sont attribués un par un aux vendeurs ayant les plus grands restes $r_i$ (égalité départagée par ordre lexicographique UTF-16 de `sellerId`).
   - **Exemple vérifié :** `100` cts répartis à parts égales sur 3 vendeurs donne `34 + 33 + 33 = 100` cts exacts.
4. **Règle de commission sur remboursement (`splitRefund`) :** la commission est restituée au prorata, sur le solde restant de la vente du vendeur (brut $G$ et commission $C$ restants, `PENDING` + `SUCCEEDED` déduits) :
   - `commission_refund = Number((2n * BigInt(refund) * BigInt(C) + BigInt(G)) / (2n * BigInt(G)))` (*half-up* exact), `net_refund = refund - commission_refund`.
   - Quand `refund = G`, la formule rend exactement $C$ : la somme des commissions rendues égale la commission prélevée, quel que soit le nombre de remboursements partiels.
