# 02 — Modèle Conceptuel & Logique de Données (MCD / MLD)

## 1. Modèle Conceptuel de Données (MCD — PostgreSQL)

Le modèle est volontairement resserré autour de **13 tables lisibles** :
- Pas de table de ledger en partie double (`captures` et `refunds` portent directement les montants et parts vendeurs).
- Un remboursement (`REFUND`) pointe **obligatoirement** sur une `CAPTURE` réussie (`capture_id`), jamais sur la demande initiale.

```mermaid
erDiagram
    MERCHANT ||--o{ USER : "emploie"
    MERCHANT ||--o{ SELLER : "référence"
    MERCHANT ||--o{ TRANSACTION : "encaisse"
    MERCHANT ||--o{ PAYMENT_LINK : "génère"
    MERCHANT ||--o{ IDEMPOTENCY_KEY : "protège"

    PAYMENT_LINK ||--o{ TRANSACTION : "crée"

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

### 2.1 Comptes, Rôles & Vendeurs
| Table | Colonnes principales | Rôle & Contraintes |
| :--- | :--- | :--- |
| `merchants` | `id` (PK), `name`, `siren`, `status` (`PENDING\|ACTIVE`), `is_marketplace`, `settlement_currency`, `app_id`, `app_secret_hash`, `webhook_url`, `webhook_secret`, `fraud_policy` (`JSONB`) | Regroupe le marchand, ses identifiants OAuth2, sa config webhook et ses seuils fraude. |
| `users` | `id` (PK), `merchant_id` (FK nullable), `seller_id` (FK nullable), `email`, `password_hash`, `role` (`ADMIN\|MERCHANT_OWNER\|ANALYST`) | Authentification back-office distincte de l'API. Si `seller_id` est renseigné, les requêtes sont isolées sur ce vendeur. |
| `sellers` | `id` (PK), `merchant_id` (FK), `display_name`, `category`, `country`, `commission_bps` | Vendeurs d'un marchand marketplace (ex. `seller_01`..`seller_13` pour ByteMarket). |
| `exchange_rates` | `(base_currency, target_currency)` (PK), `rate_micros`, `fetched_at` | Taux de change mis à jour quotidiennement par une tâche planifiée. |

### 2.2 Paiements, Captures, Remboursements & Litiges
| Table | Colonnes principales | Rôle & Contraintes |
| :--- | :--- | :--- |
| `transactions` | `id` (PK), `merchant_id` (FK), `payment_link_id` (FK nullable), `order_ref`, `amount_cents`, `currency`, `status`, `correlation_id`, `fraud_score`, `fraud_feature_scores` (`JSONB`), `degraded_mode`, `requested_splits` (`JSONB`), `created_at` | Intention de paiement + résultat du scoring fraude. |
| `captures` | `id` (PK `cap_...`), `transaction_id` (FK), `psp_ref`, `amount_cents`, `currency`, `settlement_amount_cents`, `settlement_currency`, `fx_rate_micros`, `status` (`PENDING\|SUCCEEDED\|FAILED`), `captured_at` | Opération d'encaissement PSP. Au plus une capture `SUCCEEDED` par transaction. |
| `capture_allocations` | `id` (PK), `capture_id` (FK), `seller_id` (FK), `gross_cents`, `commission_cents`, `net_cents`, `settlement_gross_cents`, `settlement_commission_cents`, `settlement_net_cents` | Parts vendeurs **figées au moment de la capture** (`commission_cents + net_cents = gross_cents` et idem en devise de règlement). Pour les marchands en vente directe (`is_marketplace = false`, ex. NovaTech Gear), une ligne unique référence le vendeur maison (`merch_novatech_gear_house`). |
| `refunds` | `id` (PK `ref_...`), **`capture_id` (FK NOT NULL)**, `mode` (`PROPORTIONAL\|TARGETED`), `amount_cents`, `reason`, `status` (`PENDING\|SUCCEEDED\|FAILED`), `psp_ref`, `created_at` | Remboursement ancré sur une capture (exprimé dans `captures.currency`). Somme des remboursements `PENDING` + `SUCCEEDED` `<= captures.amount_cents`. |
| `refund_allocations` | `id` (PK), `refund_id` (FK), `capture_allocation_id` (FK), `seller_id` (FK), `refund_cents` | Détail par vendeur d'un remboursement (en `captures.currency`), inséré dès la création (`PENDING`) et borné par le solde restant sur `capture_allocation_id` (en comptant `PENDING` + `SUCCEEDED`). |
| `disputes` | `id` (PK `dsp_...`), `capture_id` (FK), `amount_cents`, `reason`, `status` (`OPEN\|WON\|LOST`), `opened_at`, `resolved_at` | Gestion des contestations (bonus retenu). |
| `payment_links` | `id` (PK `pl_...`), `merchant_id` (FK), `label`, `amount_cents`, `currency`, `requested_splits` (`JSONB`), `qr_payload`, `expires_at`, `status` (`ACTIVE\|PAID\|EXPIRED`) | Liens et QR codes de paiement (bonus retenu) ; `requested_splits` conserve la ventilation vendeurs jusqu'au paiement. |

### 2.3 Robustesse & Asynchrone
| Table | Colonnes principales | Rôle & Contraintes |
| :--- | :--- | :--- |
| `idempotency_keys` | `(merchant_id, key)` (PK), `request_hash`, `response_status`, `response_body` (`JSONB`), `expires_at` | Empêche toute création en double lors des retries réseau. |
| `jobs` | `id` (PK), `transaction_id` (FK nullable), `type` (`PSP_SEND\|SYNC_MONGO\|WEBHOOK_SEND\|FRAUD_FEEDBACK`), `payload` (`JSONB`), `status` (`PENDING\|PROCESSING\|DONE\|FAILED`), `attempts`, `run_at`, `last_error` | File asynchrone simple dans PostgreSQL (`PROCESSING` empêche la double exécution). |

---

## 3. Modèle Documentaire (MongoDB — 3 Collections)

MongoDB est utilisé exactement pour les besoins de lecture et d'historique du sujet :

1. **`payment_events`** : journal chronologique complet de chaque transaction (`correlationId`, `transactionId`, `eventType`, `fromStatus`, `toStatus`, `payload`, `occurredAt`). Permet de reconstituer tout le parcours d'un paiement.
2. **`webhook_deliveries`** : historique des tentatives d'envoi webhook (`eventId`, `merchantId`, `eventType`, `targetUrl`, `attempt`, `httpStatus`, `latencyMs`, `payload`, `deliveredAt`). Sert au diagnostic et au rejeu manuel depuis le back-office.
3. **`dashboard_views`** : compteurs pré-agrégés par marchand (et par vendeur) pour afficher instantanément les KPIs (volume, taux de conversion, refus fraude, montant remboursé) sans requêtes lourdes sur PostgreSQL.

---

## 4. Règles d'Arrondis (Méthode de Hamilton)

Pour éviter que *« la somme des arrondis soit différente de l'arrondi des sommes »* :

1. **Tout est en centimes entiers** (`integer` en base, `BigInt` pour les divisions).
2. **Commissions par ligne vendeur :** `commission_i = Math.round(gross_i * bps_i / 10000)` et `net_i = gross_i - commission_i`.
3. **Répartition d'un total $T$ sur $N$ vendeurs (remboursement proportionnel ou conversion FX) :**
   - On calcule la part entière $q_i = \lfloor \frac{T \cdot w_i}{W} \rfloor$ et le reste $r_i = (T \cdot w_i) \bmod W$.
   - Les $K = T - \sum q_i$ centimes restants sont distribués un par un aux vendeurs ayant les plus grands restes $r_i$ (en cas d'égalité, tri alphabétique sur `sellerId`).
   - **Exemple :** `100` cts répartis à parts égales sur 3 vendeurs donne `34 + 33 + 33 = 100` cts exacts.
