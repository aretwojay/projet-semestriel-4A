# 03 — Machine à États & Diagrammes de Séquence

## 1. Machines à États (Sans `AUTHORIZED` ni `3DS`)

### 1.1 Cycle de vie d'une Transaction (9 états)

```mermaid
stateDiagram-v2
    [*] --> PENDING : POST /v1/transactions
    PENDING --> FRAUD_ANALYZING : Acheteur soumet sa carte
    PENDING --> EXPIRED : Lien expiré

    FRAUD_ANALYZING --> PROCESSING : Score ACCEPT -> envoi PSP
    FRAUD_ANALYZING --> MANUAL_REVIEW : Zone grise / règle / mode dégradé
    FRAUD_ANALYZING --> REFUSED : Blocklist ou score >= refus auto

    MANUAL_REVIEW --> PROCESSING : Analyste approuve -> envoi PSP
    MANUAL_REVIEW --> REFUSED : Analyste rejette

    PROCESSING --> CAPTURED : Callback PSP Capture SUCCEEDED
    PROCESSING --> REFUSED : Callback PSP Capture FAILED

    CAPTURED --> PARTIALLY_REFUNDED : Remboursement partiel sur Capture
    CAPTURED --> REFUNDED : Remboursement total sur Capture
    PARTIALLY_REFUNDED --> PARTIALLY_REFUNDED : Autre remboursement partiel
    PARTIALLY_REFUNDED --> REFUNDED : Solde capture remboursé

    REFUSED --> [*]
    REFUNDED --> [*]
    EXPIRED --> [*]
```

### 1.2 Cycle de vie des Opérations (`Capture` et `Refund`)

```mermaid
stateDiagram-v2
    [*] --> PENDING : Création opération + job PSP_SEND
    PENDING --> SUCCEEDED : Callback PSP SUCCEEDED
    PENDING --> FAILED : Callback PSP FAILED / Timeout
    SUCCEEDED --> [*]
    FAILED --> [*]
```

> **Compatibilité Contrat Data v1.0.0 :** 3-D Secure ayant été retiré, `apps/api` envoie systématiquement `threeDsOutcome: "NOT_REQUIRED"` dans `POST /v1/feedback` afin de rester 100 % conforme au contrat co-signé.

---

## 2. Séquence 1 — Paiement Nominal Asynchrone

```mermaid
sequenceDiagram
    autonumber
    participant MB as Backend Marchand (@byte/sdk)
    participant API as apps/api
    participant CHK as apps/web (Checkout)
    participant DATA as Moteur Fraude Data
    participant WRK as Worker Node.js (jobs)
    participant PSP as apps/psp-emulator
    participant PG as PostgreSQL

    MB->>API: POST /v1/transactions (OAuth2 + Idempotency-Key)
    API->>PG: INSERT transactions (PENDING) + job SYNC_MONGO
    API-->>MB: 201 Created { id, checkoutUrl }

    CHK->>API: Soumission carte de test
    API->>PG: UPDATE status = FRAUD_ANALYZING
    API->>DATA: POST /v1/score (timeout 250ms)
    DATA-->>API: 200 OK { scoringId, globalScore, featureScores }
    API->>PG: UPDATE status = PROCESSING + INSERT captures (PENDING) + job PSP_SEND
    API-->>CHK: Paiement en cours de traitement

    WRK->>PG: Lit job PSP_SEND
    WRK->>PSP: POST /psp/captures
    Note over PSP: Simule délai bancaire (~10s)
    PSP->>API: POST /internal/psp/callback (HMAC signé, SUCCEEDED)

    API->>PG: UPDATE captures (SUCCEEDED) + INSERT capture_allocations (Hamilton)
    API->>PG: UPDATE transactions (CAPTURED) + jobs (SYNC_MONGO, WEBHOOK_SEND, FRAUD_FEEDBACK)
    API-->>CHK: SSE -> statut CAPTURED
```

---

## 3. Séquence 2 — Revue Manuelle & Mode Dégradé

```mermaid
sequenceDiagram
    autonumber
    participant API as apps/api
    participant DATA as Moteur Fraude Data
    participant BO as apps/web (Back-office)
    participant PG as PostgreSQL

    API->>DATA: POST /v1/score (timeout 250ms)
    alt Score en zone grise ou règle par donnée
        DATA-->>API: 200 OK (score -> MANUAL_REVIEW)
        API->>PG: status = MANUAL_REVIEW + jobs (SYNC_MONGO, WEBHOOK_SEND)
    else Timeout > 250ms ou erreur 503
        DATA--xAPI: Indisponible
        API->>PG: degraded_mode = true, status = MANUAL_REVIEW + jobs (SYNC_MONGO, WEBHOOK_SEND)
    end

    API-->>BO: SSE -> alerte nouvelle transaction en revue
    BO->>API: POST /transactions/{id}/review { decision: APPROVE }
    API->>PG: status = PROCESSING + INSERT captures (PENDING) + job PSP_SEND
```

---

## 4. Séquence 3 — Remboursement Basé sur une Capture

```mermaid
sequenceDiagram
    autonumber
    participant MB as Backend Marchand / Back-office
    participant API as apps/api
    participant PG as PostgreSQL
    participant WRK as Worker Node.js (jobs)
    participant PSP as apps/psp-emulator

    MB->>API: POST /v1/captures/{captureId}/refunds (Idempotency-Key)
    API->>PG: SELECT capture FOR UPDATE + allocations + refunds PENDING et SUCCEEDED
    API->>API: Vérifie solde restant ; si PROPORTIONAL -> Hamilton (BigInt)
    API->>PG: INSERT refunds (PENDING) + INSERT refund_allocations + job PSP_SEND
    API-->>MB: 202 Accepted { id, captureId, status: PENDING }

    WRK->>PSP: POST /psp/refunds
    PSP->>API: Callback PSP (SUCCEEDED)
    API->>PG: UPDATE refunds (SUCCEEDED)
    API->>PG: UPDATE transactions (PARTIALLY_REFUNDED ou REFUNDED) + jobs (SYNC_MONGO, WEBHOOK_SEND, FRAUD_FEEDBACK)
```

---

## 5. Séquence 4 — Worker Simple (`jobs` PostgreSQL)

```mermaid
sequenceDiagram
    autonumber
    participant WRK as Worker Node.js (boucle setTimeout 2s)
    participant PG as PostgreSQL (jobs)
    participant PSP as apps/psp-emulator
    participant MG as MongoDB
    participant MB as Webhook Marchand
    participant DATA as Moteur Fraude Data

    WRK->>PG: Prise atomique batch PENDING -> PROCESSING (FOR UPDATE SKIP LOCKED, LIMIT 10)
    alt type = PSP_SEND
        WRK->>PSP: POST /psp/captures ou /psp/refunds
    else type = SYNC_MONGO
        WRK->>MG: Upsert payment_events / dashboard_views
    else type = WEBHOOK_SEND
        WRK->>MB: POST webhookUrl (X-Byte-Signature HMAC)
        WRK->>MG: Insert webhook_deliveries (statut, latence)
    else type = FRAUD_FEEDBACK
        WRK->>DATA: POST /v1/feedback (feedbackId idempotent)
    end

    alt Succès
        WRK->>PG: UPDATE jobs SET status='DONE'
    else Échec (< 6 tentatives)
        WRK->>PG: attempts++ ; run_at = NOW() + backoff (10s..2h)
    else 6 échecs
        WRK->>PG: UPDATE jobs SET status='FAILED' (rejouable depuis back-office)
    end
```
