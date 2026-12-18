# Byte (`byte`) — Livrable A2 : Dossier d'Architecture Technique

> **Design System associé :** [DA-byte-design-system.md](../design/DA-byte-design-system.md)
> **Spécifications fonctionnelles :** [A1-specifications-fonctionnelles.md](A1-specifications-fonctionnelles.md)

---

## 1. Schémas d'Architecture au Format C4

### 1.1 Niveau 1 — Diagramme de Contexte

```mermaid
flowchart LR
    Buyer(["Acheteur\n(Navigateur / Mobile)"])
    Merchant(["Marchand & Analyste\n(Back-Office Byte)"])
    Seller(["Vendeur Tiers\n(Vue Isolée Angle B)"])
    Admin(["Administrateur Byte\n(Alex Martin)"])

    BytePlatform[["Plateforme Byte\n(API, Checkout, Workers, Back-Offices)"]]
    DataFraud[["Moteur de Fraude\n(Équipe Data — Externe HTTP)"]]
    PSPEmulator[["Émulateur PSP Bancaire\n(Service Node.js Distinct)"]]
    AIService[["Service IA Externe\n(Explicabilité & Assistant SDK)"]]

    Buyer -->|Paie / 3DS / Lien QR| BytePlatform
    Merchant -->|Gère règles, clés, refunds| BytePlatform
    Seller -->|Consulte ses ventes isolées| BytePlatform
    Admin -->|Valide Kbis, supervise KPIs| BytePlatform

    BytePlatform -->|Score synchrone <250ms + Feedback| DataFraud
    BytePlatform -->|Capture / Refund asynchrone| PSPEmulator
    PSPEmulator -->|Notification HTTP HMAC| BytePlatform
    BytePlatform -->|Scores anonymisés| AIService
```

### 1.2 Niveau 2 — Diagramme de Conteneurs

```mermaid
flowchart TB
    subgraph ClientSide["Front-Ends React + Tailwind (@byte/ui)"]
        Checkout["apps/checkout\n(Checkout + 3DS + QR)"]
        BackOffice["apps/backoffice\n(Admin / Marchand / Vendeur)"]
        TestSite["apps/merchant-test-site\n(ByteMarket + @byte/sdk)"]
    end

    subgraph BackendServices["Services Node.js / Express (TypeScript)"]
        API["apps/api\nOAuth2/JWT, RBAC, REST OpenAPI,\nFraude sync, SSE, IA B8"]
        Workers["apps/workers (BullMQ)\nOutbox Relay, PSP Dispatch,\nWebhooks HMAC, FX, Réconciliation"]
        PSP["apps/psp-emulator\nDélai configurable + scénarios Luhn"]
        FraudMock["apps/fraud-mock (Dev)\nBouchon conforme contrat Data"]
    end

    subgraph DataStores["Persistance & Bus"]
        PG[("PostgreSQL 16\nSource de vérité financière\n+ outbox_events")]
        Mongo[("MongoDB 7\nJournal événements, Vues lecture,\nLogs webhooks & audit")]
        Redis[("Redis 7\nFiles BullMQ + Pub/Sub SSE")]
    end

    Checkout & BackOffice -->|HTTPS REST + SSE| API
    TestSite -->|@byte/sdk + Webhooks HMAC| API
    API -->|Transactions ACID + Outbox| PG
    API -->|Scoring <250ms| FraudMock
    API -->|Lectures rapides| Mongo
    API -->|Subscribe SSE| Redis

    Workers -->|Poll/Claim Outbox| PG
    Workers -->|Queues & SSE Pub| Redis
    Workers -->|Upsert idempotent| Mongo
    Workers -->|Capture / Refund| PSP
    PSP -->|Callback HMAC| API
```

---

## 2. Modèle de Données Documenté & Justifié

### 2.1 PostgreSQL 16 — Source de Vérité Financière (Modèle Normalisé)

| Table | Rôle & Colonnes Clés | Contraintes & Index Justifiés |
| :--- | :--- | :--- |
| `merchants` | `id`, `name`, `siren`, `kbis_ref`, `status`, `settlement_currency`, `webhook_url`, `webhook_secret_enc`, `default_commission_bps` | `UNIQUE(siren)`, `CHECK (default_commission_bps BETWEEN 0 AND 5000)` |
| `merchant_users` | `id`, `merchant_id`, `seller_id` (nullable), `email`, `password_hash`, `role` | `UNIQUE(email)`, FK `merchants`, index `(merchant_id, role)` |
| `buyer_contacts` | `transaction_id`, `email_enc`, `pseudonym_key_id`, `erased_at` | PK `transaction_id` ; seule table contenant l'e-mail acheteur (chiffré), effaçable sans toucher au journal (section 4.2) |
| `api_credentials` | `id`, `merchant_id`, `app_id`, `app_secret_hash`, `revoked_at` | `UNIQUE(app_id)` — secret jamais stocké en clair |
| `marketplace_sellers` | `id`, `merchant_id`, `display_name`, `category`, `country`, `commission_bps`, `iban_mask`, `status` | Index `(merchant_id, status)` pour isolation vendeur |
| `transactions` | `id`, `merchant_id`, `order_ref`, `idempotency_key`, `correlation_id`, `amount_cents`, `currency`, `settlement_amount_cents`, `status`, `fraud_score`, `fraud_decision`, `degraded_mode` | `UNIQUE(merchant_id, idempotency_key)`, `CHECK (amount_cents > 0)`, index `(merchant_id, created_at DESC)` |
| `transaction_seller_splits` | `id`, `transaction_id`, `seller_id`, `gross_cents`, `commission_cents`, `net_cents` | `CHECK (gross_cents = commission_cents + net_cents)`, index `(seller_id, transaction_id)` |
| `operations` | `id`, `transaction_id`, `type` (`CAPTURE` \| `REFUND`), `amount_cents`, `status`, `psp_reference` | `CHECK (amount_cents > 0)`, index `(transaction_id, type, status)` |
| `operation_seller_reversals` | `id`, `operation_id`, `seller_id`, `gross_refund_cents`, `commission_reversal_cents`, `net_reversal_cents` | Garantit la traçabilité des remboursements partiels multiples par vendeur |
| `payment_links` | `id`, `merchant_id`, `token`, `amount_cents`, `currency`, `seller_splits_json`, `expires_at`, `status` | `UNIQUE(token)` |
| `fraud_policies` | `merchant_id` (PK), `auto_accept_max`, `challenge_3ds_max`, `auto_refuse_min`, `per_feature_json`, `degraded_fallback` | Validation stricte des bornes `0 <= accept < 3ds < refuse <= 100` |
| `fx_daily_rates` | `base_currency`, `quote_currency`, `rate_date`, `rate_micros` | `PRIMARY KEY(base_currency, quote_currency, rate_date)` |
| `outbox_events` | `event_id` (PK), `aggregate_type`, `aggregate_id`, `merchant_id`, `seller_ids`, `correlation_id`, `sequence_number`, `event_type`, `payload_json`, `status`, `attempts`, `published_at` | Index partiel `CREATE INDEX idx_outbox_pending ON outbox_events (created_at) WHERE published_at IS NULL` |

### 2.2 MongoDB 7 — Journal, Historiques & Vues de Lecture

| Collection | Rôle | Stratégie d'Index & Rétention |
| :--- | :--- | :--- |
| `event_journal` | Journal immuable de bout en bout permettant de reconstituer chaque paiement via `correlationId` | Index unique `eventId`, index `(correlationId, sequenceNumber)`, index `(merchantId, occurredAt DESC)`. Rétention active 12 mois + archivage froid. |
| `transaction_read_views` | Vue dénormalisée optimisée pour la recherche temps réel des back-offices (incluant `sellerIds` pour l'isolation Angle B) | Index `(merchantId, createdAt DESC)`, index multikey `(sellerIds, createdAt DESC)`, index texte sur `orderRef`. |
| `webhook_delivery_logs` | Historique des tentatives HTTP vers les marchands, codes retour, latence et bouton de rejeu manuel | Index `(merchantId, transactionId, attemptedAt DESC)`, TTL 90 jours sur les corps de réponse. |
| `audit_impersonation_logs` | Journal d'audit des sessions d'impersonation admin et décisions manuelles de fraude | Index `(adminUserId, startedAt DESC)` — rétention légale non purgée automatiquement. |

---

## 3. Stratégie de Copie Intelligente PostgreSQL → MongoDB

- **Sens & Déclencheur :** Flux strictement unidirectionnel **PostgreSQL → MongoDB** via le pattern **Transactional Outbox**. Chaque mutation métier dans PostgreSQL insère dans la même transaction ACID une ligne dans `outbox_events` contenant `sequenceNumber` incrémental par `aggregateId`.
- **Mécanisme de propagation :** Un worker dédié (`outbox-relay-worker`) lit les lots non publiés avec `FOR UPDATE SKIP LOCKED`, publie vers Redis/BullMQ et pousse dans MongoDB, puis notifie le canal SSE Redis.
- **Délai de propagation visé :** `p95 < 500 ms` (et affichage temps réel back-office `< 2 s`).
- **Gestion des doublons & de l'ordre :**
  - Clé de déduplication unique `eventId` dans MongoDB (`insertOne` idempotent / `updateOne` avec `$setOnInsert`).
  - L'upsert sur `transaction_read_views` applique une garde optimiste `lastSequenceNumber < envelope.sequenceNumber` pour ignorer tout événement arrivé hors ordre.
- **Reprise après panne & Réconciliation :**
  - En cas de panne MongoDB ou Redis, les lignes restent `PENDING` dans `outbox_events` (zéro perte). Après 5 échecs, passage en `DEAD_LETTER` avec alerte opérateur.
  - Un job planifié (`reconciliation-cron-worker`) compare toutes les heures les agrégats PostgreSQL (nombre de transactions et somme `amount_cents` par statut sur la fenêtre glissante) avec `transaction_read_views` dans MongoDB et rejoue automatiquement les deltas détectés.

---

## 4. Sécurité dès la Conception (Modèle de Menaces STRIDE & RGPD)

### 4.1 Modèle de menaces STRIDE

| Menace STRIDE | Surface Ciblée | Mesure de Mitigation Intégrée |
| :--- | :--- | :--- |
| **Spoofing** | API publique, Webhooks PSP & Marchand | OAuth2 `client_credentials` + JWT signés courte durée (15 min) ; Webhooks signés HMAC-SHA256 avec horodatage (`t=...,v1=...`, fenêtre anti-rejeu 300 s). |
| **Tampering** | Montants checkout, splits, règles | Montants en centimes recalculés côté serveur depuis la base ; `CHECK` SQL sur les sommes ; paramètres webhook validés par Zod. |
| **Repudiation** | Décisions manuelles, impersonation, remboursements | Journal MongoDB immuable (`event_journal`, `audit_impersonation_logs`) horodaté avec `actorId`, `correlationId` et motif obligatoire. |
| **Information Disclosure** | Données carte (PAN/CVV), isolation vendeurs | Zéro stockage/log du PAN complet et du CVV ; pseudonymisation HMAC `cardFingerprint` ; filtre obligatoire `sellerId` dans le middleware ABAC et les canaux SSE. |
| **Denial of Service** | API publique, moteur de fraude Data | Rate limiting par `APP_ID` / IP ; timeout strict `250 ms` sur le moteur de fraude avec bascule en mode dégradé sans bloquer le checkout. |
| **Elevation of Privilege** | Back-office Admin / Marchand / Vendeur | RBAC strict à 4 rôles testé automatiquement ; impersonation limitée à 15 min et interdite sur les actions destructrices. |

### 4.2 Données personnelles et RGPD

> Les qualifications juridiques ci-dessous (rôles, bases légales, durées) sont des hypothèses de conception raisonnées pour un projet pédagogique. Elles seraient à valider avec un délégué à la protection des données avant toute mise en production.

#### Rôles
- **Le marchand** est responsable du traitement des données de ses acheteurs (il vend, il encaisse).
- **Byte** agit comme **sous-traitant** du marchand pour l'exécution du paiement, et comme **responsable de traitement** pour la prévention de la fraude et la sécurité de sa plateforme.
- **L'équipe Data** (moteur de scoring) et le **service IA externe** sont des **sous-traitants de Byte**. Ils ne reçoivent que des données pseudonymisées (contrat Dev ↔ Data v1.0.0, section 3) et aucune donnée en clair.

#### Registre des traitements
| Donnée | Où elle est stockée | Finalité | Base légale (art. 6) | Durée de conservation |
| :--- | :--- | :--- | :--- | :--- |
| E-mail de l'acheteur | PostgreSQL, table dédiée `buyer_contacts` (chiffrée au repos), jamais dans MongoDB | Reçu de paiement, contact en cas de litige | Exécution du contrat (marchand) | 13 mois après le paiement (délai de contestation carte), puis anonymisation |
| Empreintes pseudonymisées (`buyerEmailHash`, `cardFingerprint`, `ipHash`, `deviceFingerprintHash`) | PostgreSQL, MongoDB, moteur Data | Détection de la fraude | Intérêt légitime (art. 6.1.f, considérant 47) | 13 mois, puis suppression de la clé de pseudonymisation correspondante |
| Pays de l'IP, de la carte, de facturation et de livraison | PostgreSQL, moteur Data | Détection de la fraude | Intérêt légitime | 13 mois |
| Numéro de carte complet, cryptogramme | **Jamais stockés** ni journalisés (contrôle de Luhn puis empreinte HMAC immédiate) | — | — | — |
| Transactions, opérations et ventilation par vendeur | PostgreSQL | Comptabilité, preuve des paiements | Obligation légale (art. 6.1.c) | 10 ans (pièces comptables) |
| Comptes utilisateurs back-office (e-mail, rôle, hash du mot de passe) | PostgreSQL `merchant_users` | Accès sécurisé au back-office | Exécution du contrat (marchand) | Durée du compte, puis 1 an |
| Journaux techniques et d'audit (`event_journal`, `audit_impersonation_logs`) | MongoDB | Traçabilité, sécurité, preuve des décisions | Intérêt légitime / obligation légale | 1 an pour les journaux techniques ; durée de la relation contractuelle + 5 ans pour l'audit des décisions |
| Journaux de livraison des webhooks | MongoDB `webhook_delivery_logs` | Support et rejeu | Exécution du contrat | 90 jours (TTL, section 2.2) |

#### Minimisation et pseudonymisation
- Le journal MongoDB et les vues de lecture ne contiennent **que des identifiants techniques et des empreintes**, jamais l'e-mail ni l'IP en clair.
- Les empreintes utilisent un HMAC-SHA256 avec un secret (`PSEUDONYM_PEPPER`, `CARD_FINGERPRINT_SECRET`) stocké hors base, ce qui empêche de retrouver la donnée par force brute à partir de la base seule.
- Les logs applicatifs masquent `authorization`, `pan`, `cvv` et `client_secret`, et les réponses d'erreur ne renvoient jamais le corps reçu (vérifié par un test automatique).

#### Droits des personnes
- **Accès et portabilité** : l'acheteur exerce ses droits auprès du marchand ; Byte fournit au marchand un export de ses transactions (sans les données des autres vendeurs).
- **Rectification** : limitée à l'e-mail de contact ; les montants et événements financiers ne sont pas modifiables, on les corrige par une nouvelle opération (remboursement).
- **Effacement face au journal immuable** : le journal MongoDB n'est jamais réécrit. L'effacement consiste à **supprimer l'e-mail de `buyer_contacts`** et à **détruire la clé de pseudonymisation propre à l'acheteur** : les événements restent dans le journal mais ne peuvent plus être reliés à une personne (effacement par destruction de clé). Les données comptables sont conservées au titre de l'obligation légale (exception de l'art. 17.3.b).
- **Décision automatisée (art. 22)** : un refus automatique (score ≥ seuil `autoRefuseMin`) est une décision fondée uniquement sur un traitement automatisé. Parades : la zone intermédiaire passe par 3-D Secure ou par une **validation humaine motivée** ; l'acheteur refusé peut demander un réexamen humain via le marchand ; les motifs (`reasonCodes`) sont conservés et explicables.

#### Analyse d'impact (AIPD)
Le scoring de fraude est un profilage à grande échelle qui peut conduire à refuser un paiement : une **analyse d'impact relative à la protection des données** est prévue avant toute mise en production (art. 35). Elle reprendra ce registre, le modèle STRIDE ci-dessus et les engagements du contrat Dev ↔ Data.

---

## 5. Budgets de Performance Chiffrés (Cibles Étape 1)

| Indicateur | Seuil Cible (Budget) | Outil de Vérification |
| :--- | :---: | :--- |
| Décision de fraude de bout en bout (Dev) | `p95 < 300 ms` | Métriques OpenTelemetry / Prometheus |
| Latence du moteur de fraude Data | `p95 ≤ 150 ms`, `p99 ≤ 220 ms`, coupure à `250 ms` (contrat Dev ↔ Data `v1.0.0`) | Champ `latencyMs` de la réponse et histogramme côté client |
| Taux de mode dégradé | `≤ 1 %` des appels sur 24 h | Compteur `degradedMode: true` |
| Propagation Outbox PG → MongoDB | `p95 < 500 ms` | Horodatage `occurredAt` vs `projectedAt` |
| Mise à jour temps réel Back-Office (SSE) | `< 2 000 ms` après événement | Test E2E + métrique client SSE |
| Page de paiement hébergée (`apps/checkout`) | `LCP < 1.5 s`, `INP < 100 ms`, `CLS < 0.05` | Lighthouse CI |
| Poids initial JS/CSS page de paiement | `< 180 Ko` gzippé | Vite bundle analyzer + budget CI |
