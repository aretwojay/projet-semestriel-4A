# 03 — Machine à États & Diagrammes de Séquence

## 1. Machines à États (Sans `AUTHORIZED` ni `3DS`, avec `CANCELLED`)

### 1.1 Cycle de vie d'une Transaction (10 états)

```mermaid
stateDiagram-v2
    [*] --> PENDING : POST /v1/transactions
    PENDING --> FRAUD_ANALYZING : Acheteur soumet sa carte / wallet
    PENDING --> CANCELLED : Acheteur annule sur la page de paiement
    PENDING --> EXPIRED : Lien / session expiré

    FRAUD_ANALYZING --> PROCESSING : Score ACCEPT (ou repli ACCEPT) -> envoi PSP
    FRAUD_ANALYZING --> MANUAL_REVIEW : Zone grise / règle par donnée / mode dégradé
    FRAUD_ANALYZING --> REFUSED : Blocklist ou score >= refus auto

    MANUAL_REVIEW --> PROCESSING : Analyste approuve (motif tracé) -> envoi PSP
    MANUAL_REVIEW --> REFUSED : Analyste rejette (motif tracé)

    PROCESSING --> CAPTURED : Callback PSP Capture SUCCEEDED
    PROCESSING --> REFUSED : Callback PSP Capture FAILED (distingué via failureReason)

    CAPTURED --> PARTIALLY_REFUNDED : Remboursement partiel SUCCEEDED sur Capture
    CAPTURED --> REFUNDED : Remboursement total SUCCEEDED sur Capture
    PARTIALLY_REFUNDED --> PARTIALLY_REFUNDED : Autre remboursement partiel SUCCEEDED
    PARTIALLY_REFUNDED --> REFUNDED : Solde capture remboursé à 0

    CANCELLED --> [*]
    REFUSED --> [*]
    REFUNDED --> [*]
    EXPIRED --> [*]
```

> **Distinction refus fraude vs échec bancaire PSP :** lorsqu'une capture échoue côté PSP (`captures.status = 'FAILED'`), la transaction rejoint l'état terminal `REFUSED`, mais `payment_events.failureReason` (`BANK_REFUSAL`, `INSUFFICIENT_FUNDS`, `PSP_TIMEOUT` vs `FRAUD_SCORE_HIGH`, `BLOCKLIST`, `MANUAL_REJECT`) et `POST /v1/feedback` (`pspOutcome`) conservent la cause exacte pour les tableaux de bord et le modèle Data.

### 1.2 Cycle de vie des Opérations (`Capture` et `Refund` — 3 états)

```mermaid
stateDiagram-v2
    [*] --> PENDING : Création opération + job PSP_SEND
    PENDING --> SUCCEEDED : Callback PSP SUCCEEDED
    PENDING --> FAILED : Callback PSP FAILED / Timeout
    SUCCEEDED --> [*]
    FAILED --> [*]
```

> **Compatibilité Contrat Data `v1.0.0` :** 3-D Secure ayant été retiré du périmètre, `apps/api` envoie systématiquement `threeDsOutcome: "NOT_REQUIRED"` dans `POST /v1/feedback` afin de rester 100 % conforme au contrat `v1.0.0`.

---

## 2. Séquence 1 — Paiement Nominal (Synchrone, Annulation, Redirection & Asynchrone)

```mermaid
sequenceDiagram
    autonumber
    actor Buyer as Acheteur
    participant MB as Backend Marchand (@byte/sdk)
    participant API as apps/api
    participant CHK as apps/web (Checkout)
    participant DATA as Moteur Fraude Data
    participant WRK as Worker Node.js (jobs)
    participant PSP as apps/psp-emulator
    participant PG as PostgreSQL

    MB->>API: POST /v1/transactions (OAuth2 + Idempotency-Key + returnUrl / cancelUrl)
    API->>PG: INSERT transactions (PENDING) + job SYNC_MONGO + pg_notify
    API-->>MB: 201 Created { id, checkoutUrl }
    MB-->>Buyer: Redirection HTTP vers checkoutUrl

    alt Acheteur annule avant de payer
        Buyer->>CHK: Clique "Annuler et retourner chez le marchand"
        CHK->>API: POST /v1/checkout/{token}/cancel
        API->>PG: UPDATE status = CANCELLED WHERE status = PENDING + job SYNC_MONGO
        API-->>CHK: 200 OK { cancelUrl }
        CHK-->>Buyer: Redirection vers cancelUrl
    else Acheteur confirme son paiement (carte test Luhn / wallet)
        Buyer->>CHK: Saisit carte de test (CVV jamais stocké) & valide
        CHK->>API: POST /v1/checkout/{token}/submit
        API->>PG: UPDATE status = FRAUD_ANALYZING WHERE status = PENDING (+ buyer_contacts chiffré)
        Note over API,PG: 0 ligne modifiée = déjà soumise, annulée ou expirée -> 409, aucun débit
        API->>DATA: POST /v1/score (minimisé, timeout 250ms)
        DATA-->>API: 200 OK { scoringId, globalScore, featureScores, sellerRiskScores }
        API->>PG: UPDATE status = PROCESSING WHERE status = FRAUD_ANALYZING + INSERT captures (PENDING, unique) + job PSP_SEND + pg_notify
        API-->>CHK: 202 Accepted { status: PROCESSING, returnUrl }

        WRK->>PG: Réveil LISTEN byte_jobs -> claim PSP_SEND
        WRK->>PSP: POST /psp/captures (Idempotency-Key = captureId, X-Correlation-Id)
        Note over PSP: Délai bancaire simulé configurable (~10s)
        PSP->>API: POST /internal/psp/callback (HMAC signé, SUCCEEDED)

        API->>PG: UPDATE captures = SUCCEEDED WHERE status = PENDING + INSERT capture_allocations (BigInt/Hamilton)
        API->>PG: UPDATE transactions (CAPTURED) + jobs (SYNC_MONGO, WEBHOOK_SEND, FRAUD_FEEDBACK) + pg_notify
        API-->>CHK: SSE -> statut CAPTURED (affichage confirmation + lien returnUrl)
        CHK-->>Buyer: Retour vers returnUrl du site marchand
    end
```

---

## 3. Séquence 2 — Revue Manuelle & Mode Dégradé Paramétrable

```mermaid
sequenceDiagram
    autonumber
    participant API as apps/api
    participant DATA as Moteur Fraude Data
    participant BO as apps/web (Back-office Marchand)
    participant MG as MongoDB (audit_logs)
    participant PG as PostgreSQL

    API->>DATA: POST /v1/score (timeout AbortController 250ms)
    alt Score zone grise ou règle par donnée dépassée
        DATA-->>API: 200 OK (featureScores / globalScore -> MANUAL_REVIEW)
        API->>PG: status = MANUAL_REVIEW + jobs (SYNC_MONGO, WEBHOOK_SEND) + pg_notify
    else Timeout > 250ms ou erreur HTTP 5xx
        DATA--xAPI: Indisponible
        API->>API: Applique merchant.fraud_policy.degradedFallbackDecision (défaut MANUAL_REVIEW)
        API->>PG: degraded_mode = true, status = selon repli + jobs (SYNC_MONGO, WEBHOOK_SEND, FRAUD_FEEDBACK) + pg_notify
    end

    API-->>BO: SSE -> notification instantanée (< 2s)
    BO->>API: POST /transactions/{id}/review { decision: APPROVE | REJECT, reason }
    API->>PG: WHERE status = MANUAL_REVIEW : si APPROVE -> PROCESSING + INSERT captures (PENDING, unique) + job PSP_SEND, sinon REFUSED
    API->>PG: INSERT job SYNC_MONGO (audit_logs: auteur, date, motif) + job FRAUD_FEEDBACK
    API-->>MG: Projection asynchrone audit_logs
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
    API->>PG: SELECT capture FOR UPDATE + capture_allocations + refunds (PENDING + SUCCEEDED)
    API->>API: Vérifie solde restant, si PROPORTIONAL -> shareRefundBySeller (Hamilton BigInt), puis splitRefund par vendeur
    Note over API: Commission restituée au prorata, solde (brut et commission) réservé dès PENDING
    API->>PG: INSERT refunds (PENDING) + INSERT refund_allocations + job PSP_SEND + pg_notify
    API-->>MB: 202 Accepted { id, captureId, status: PENDING }

    WRK->>PSP: POST /psp/refunds (Idempotency-Key = refundId)
    PSP->>API: POST /internal/psp/callback (HMAC signé, SUCCEEDED | FAILED)
    API->>PG: UPDATE refunds = SUCCEEDED ou FAILED WHERE status = PENDING
    API->>PG: Si SUCCEEDED -> transactions (PARTIALLY_REFUNDED ou REFUNDED) + jobs (SYNC_MONGO, WEBHOOK_SEND, FRAUD_FEEDBACK)
```

---

## 5. Séquence 4 — Worker PostgreSQL `jobs` (`LISTEN/NOTIFY` & Reprise Crash)

```mermaid
sequenceDiagram
    autonumber
    participant PG as PostgreSQL (jobs)
    participant WRK as Worker Node.js (LISTEN byte_jobs + fallback 500ms)
    participant API as apps/api (LISTEN byte_sse)
    participant PSP as apps/psp-emulator
    participant MG as MongoDB
    participant MB as Webhook Marchand
    participant DATA as Moteur Fraude Data

    PG-->>WRK: NOTIFY byte_jobs (ou tick fallback setTimeout 500ms)
    WRK->>PG: Prise atomique lot 10 (PENDING & run_at<=NOW, ou PROCESSING & locked_at<NOW-60s) FOR UPDATE SKIP LOCKED
    alt type = PSP_SEND
        WRK->>PSP: POST /psp/captures ou /psp/refunds (Idempotency-Key = id de l'opération)
    else type = SYNC_MONGO
        WRK->>MG: payment_events (eventId unique), projection par transaction, recalcul des agrégats du jour, audit_logs
        WRK->>PG: NOTIFY byte_sse (payload minimal < 2 Ko)
        PG-->>API: Push SSE isolé par merchantId / sellerId
    else type = WEBHOOK_SEND
        WRK->>MB: POST webhookUrl (X-Byte-Signature HMAC, timeout 5s)
        WRK->>MG: Insert webhook_deliveries (statut, latence)
    else type = FRAUD_FEEDBACK
        WRK->>DATA: POST /v1/feedback (feedbackId idempotent)
    else type = RECONCILE_MONGO (horaire)
        WRK->>PG: Agrégats COUNT & SUM(amount_cents) par statut
        WRK->>MG: Compare vues et ré-enfile tout delta en SYNC_MONGO
    end

    alt Succès
        WRK->>PG: UPDATE jobs SET status='DONE', locked_at=NULL
    else Échec (< 6 tentatives)
        WRK->>PG: attempts + 1, status='PENDING', locked_at=NULL, run_at=NOW() + backoff (10s..2h)
    else 6 échecs
        WRK->>PG: UPDATE jobs SET status='FAILED', locked_at=NULL (rejouable en 1 clic)
    end
```
