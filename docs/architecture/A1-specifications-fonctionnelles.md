# Byte (`byte`) — Livrable A1 : Spécifications Fonctionnelles & Règles de Gestion

> **Marque Fintech :** **Byte (`byte`)** — *« Le paiement qui fait avancer vos ambitions »*
> **Angle « signature » :** **Angle B — La Marketplace** (split multi-vendeurs, commissions, remboursements partiels/totaux répartis, 13 vendeurs sur ByteMarket, isolation stricte par `sellerId`)
> **Périmètre :** Tech Lead (Dev) — L'équipe Data gère le modèle de scoring et le pipeline analytique de son côté, reliée exclusivement via le contrat HTTP/JSON co-signé.

---

## 1. Acteurs, Rôles & Parcours

| Acteur / Rôle | Identifiant RBAC | Responsabilités & Périmètre d'Accès |
| :--- | :--- | :--- |
| **Administrateur Plateforme** | `PLATFORM_ADMIN` | Validation des marchands (SIREN/Kbis), activation des comptes, supervision KPIs globaux, recherche transverse, impersonation d'un marchand pour diagnostic (tracée dans MongoDB et limitée à 15 min). |
| **Marchand Propriétaire** | `MERCHANT_OWNER` | Inscription, gestion des clés `APP_ID` / `APP_SECRET`, paramétrage des règles de fraude et du mode dégradé, gestion des remboursements, création de liens/QR codes, gestion de son équipe. |
| **Développeur / Analyste Marchand** | `MERCHANT_DEV_ANALYST` | Consultation des transactions/journaux, configuration des URLs de webhook et rejeu manuel, file de validation manuelle fraude, intégration SDK (sans régénération des secrets de production ni gestion des rôles). |
| **Vendeur Tiers Marketplace** | `MARKETPLACE_SELLER` | Accès **strictement isolé** à ses propres lignes de split, commissions prélevées, remboursements imputés et statuts de règlement (`sellerId === jwt.sellerId`). Aucune visibilité sur les autres vendeurs. |
| **Acheteur** | *Public (Jeton Checkout)* | Sélection du moyen de paiement sur la page hébergée `byte`, saisie carte Luhn ou Apple/Google Pay, validation éventuelle du challenge 3-D Secure, paiement via lien/QR code. |
| **Intégrateur Technique Marchand** | *Client OAuth2* | Consommation de l'API publique via `@byte/sdk` (OAuth2 `client_credentials` + JWT courte durée), vérification des signatures HMAC `X-Byte-Signature`. |

---

## 2. Diagrammes de Séquence (Parcours Synchrone & Asynchrone)

### 2.1 Parcours Synchrone — Création, Split Marketplace, Évaluation Fraude & 3-D Secure

```mermaid
sequenceDiagram
    autonumber
    actor Buyer as Acheteur
    participant Site as Site Marchand (@byte/sdk)
    participant API as Byte API (Express)
    participant PG as PostgreSQL (Source de vérité)
    participant Fraud as Moteur Fraude Data (250 ms max)
    participant Checkout as Page Paiement Hébergée (byte)

    Site->>API: POST /v1/transactions (Idempotency-Key, items[], commissionBps)
    API->>API: computeMarketplaceSplit() (centimes entiers)
    API->>PG: Transaction SQL : INSERT transactions + seller_splits + outbox
    API-->>Site: 201 Created { transactionId, checkoutUrl, expiresAt }
    Site-->>Buyer: Redirection vers checkoutUrl
    Buyer->>Checkout: Ouvre page paiement (BYT-48292, 129,00 €)
    Buyer->>Checkout: Soumet carte de test Luhn + CVV
    Checkout->>API: POST /v1/checkout/{token}/submit
    API->>API: tokenizeAndMaskCard() (zéro PAN/CVV conservé)
    API->>Fraud: POST /v1/score (payload minimisé, timeout 250ms)
    alt Réponse sous 250 ms
        Fraud-->>API: { globalScore, featureScores, modelVersion }
        API->>API: evaluateFraudDecision(policy)
    else Timeout / Erreur 5xx
        API->>API: Mode dégradé -> policy.degradedFallbackDecision
    end
    alt Décision == CHALLENGE_3DS
        API-->>Checkout: 200 { nextAction: "THREE_DS", challengeUrl }
        Buyer->>Checkout: Valide OTP 3-D Secure simulé
        Checkout->>API: POST /v1/checkout/{token}/3ds/verify
    end
    API->>PG: UPDATE status (AUTHORIZED | MANUAL_REVIEW | REFUSED) + INSERT outbox
    API-->>Checkout: Redirection returnUrl / cancelUrl
```

### 2.2 Parcours Asynchrone — Outbox PG → MongoDB, PSP Émulé, SSE & Webhooks

```mermaid
sequenceDiagram
    autonumber
    participant PG as PostgreSQL (outbox_events)
    participant Relay as Outbox Relay Worker (BullMQ)
    participant Mongo as MongoDB (Journal & Vues)
    participant SSE as Flux Temps Réel SSE
    participant PSPW as PSP Dispatch Worker
    participant PSP as Émulateur PSP Node.js
    participant WHW as Webhook Worker

    Relay->>PG: Poll / Claim batch outbox_events (FOR UPDATE SKIP LOCKED)
    Relay->>Mongo: Upsert idempotent event_journal + transaction_read_views
    Relay->>SSE: Publish event sur canal isolé merchantId / sellerIds
    PG-->>PSPW: Job BullMQ psp.capture (si AUTHORIZED)
    PSPW->>PSP: POST /psp/charge (X-Correlation-Id, Idempotency-Key)
    Note over PSP: Délai configurable (ex. 10s) + scénario Luhn
    PSP-->>API: POST /internal/psp/webhook (HMAC signé)
    API->>PG: Transaction SQL -> CAPTURED + operation SUCCEEDED + outbox
    WHW->>Site: POST merchant.webhookUrl (X-Byte-Signature: t=...,v1=...)
    alt Échec livraison HTTP (!2xx)
        WHW->>WHW: Retry backoff exponentiel + log MongoDB (rejeu manuel possible)
    end
```

---

## 3. Machine à États Documentée (Transactions & Opérations)

### 3.1 États d'une Transaction
- `CREATED` → `AWAITING_PAYMENT_METHOD` (ouverture session checkout ou lien/QR)
- `AWAITING_PAYMENT_METHOD` → `FRAUD_ANALYZING` (soumission carte masquée) | `CANCELLED` | `EXPIRED`
- `FRAUD_ANALYZING` → `AUTHORIZED` (`ACCEPT` ou repli accepté) | `FRAUD_CHALLENGE_3DS` | `MANUAL_REVIEW` | `REFUSED`
- `FRAUD_CHALLENGE_3DS` → `AUTHORIZED` (challenge réussi) | `REFUSED` (échec 3DS)
- `MANUAL_REVIEW` → `AUTHORIZED` (validation humaine motivée) | `REFUSED` (refus humain motivé)
- `AUTHORIZED` → `CAPTURED` (notification PSP succès) | `FAILED` (refus bancaire / fonds insuffisants / timeout PSP)
- `CAPTURED` → `PARTIALLY_REFUNDED` (remboursement partiel) | `REFUNDED` (remboursement total)
- `PARTIALLY_REFUNDED` → `PARTIALLY_REFUNDED` (autre remboursement partiel) | `REFUNDED` (solde capturé soldé à 0)

### 3.2 États des Opérations (`CAPTURE` et `REFUND`)
- Précondition `CAPTURE` : transaction exactement en statut `AUTHORIZED` (jamais `MANUAL_REVIEW` ni `FRAUD_CHALLENGE_3DS`).
- Précondition `REFUND` : transaction en statut `CAPTURED` ou `PARTIALLY_REFUNDED`.
- Cycle opération : `PENDING` → `PROCESSING` → `SUCCEEDED` | `FAILED`.

---

## 4. Règles de Gestion des Remboursements & Split Marketplace (Angle B)

1. **Calcul en centimes entiers uniquement :** Aucun flottant. La commission d'un vendeur vaut `round((grossCents * commissionBps) / 10000)` et son net vaut `grossCents - commissionCents`.
2. **Conservation stricte des centimes :** Lors d'un remboursement partiel `PROPORTIONAL`, le montant demandé est réparti au prorata des soldes restants par vendeur via la méthode du **plus fort reste (Hamilton)** afin que `somme(vendeurs.grossRefundCents) === totalRefundCents`.
3. **Plafonds cumulés global et par vendeur :**
   - `cumulRembourséGlobal + nouveauRemboursement <= montantCapturéGlobal`
   - Pour chaque vendeur : `cumulRembourséVendeur + nouveauRemboursementVendeur <= montantCapturéVendeur`
   - Un remboursement `TARGETED` dépassant le solde restant d'un seul vendeur est rejeté même si le total global reste disponible.
4. **Remboursement total :** Dès que le cumul remboursé égale le montant capturé, la transaction passe en `REFUNDED` et toute demande ultérieure est rejetée (`RefundLimitExceededError`).

---

## 5. User Stories Priorisées (MoSCoW) & Critères d'Acceptation

| ID | Priorité | En tant que... | Je veux... | Critères d'Acceptation |
| :--- | :---: | :--- | :--- | :--- |
| **US-01** | **Must** | Marchand | M'inscrire avec mon SIREN/Kbis et recevoir `APP_ID`/`APP_SECRET` après validation admin | Validation admin obligatoire ; `APP_SECRET` affiché une seule fois, stocké hashé (Argon2/SHA256 salé). |
| **US-02** | **Must** | Intégrateur | Authentifier mes appels via OAuth2 `client_credentials` et créer une transaction avec `Idempotency-Key` | JWT courte durée (15 min) ; deux requêtes identiques avec la même clé renvoient la même transaction sans doublon. |
| **US-03** | **Must** | Marchand Marketplace | Répartir chaque panier entre plusieurs vendeurs et rembourser partiellement par vendeur | 13 vendeurs ByteMarket ; split exact au centime près ; rejet si dépassement solde vendeur. |
| **US-04** | **Must** | Vendeur Marketplace | Consulter uniquement mes propres transactions et remboursements | Tout appel avec un token `MARKETPLACE_SELLER` filtre strictement sur `jwt.sellerId` (HTTP 403 sinon). |
| **US-05** | **Must** | Marchand | Paramétrer les seuils fraude, les règles par donnée et le mode dégradé | Seuils `autoAccept`, `3DS`, `autoRefuse`, listes blanches/noires, décision de repli journalisée si timeout > 250ms. |
| **US-06** | **Must** | Analyste Marchand | Traiter la file de validation manuelle avec scores par donnée et déclencher l'envoi PSP après accord | Motif obligatoire ; auteur + horodatage enregistrés ; PSP appelé uniquement après approbation. |
| **US-07** | **Should** | Acheteur | Valider un challenge 3-D Secure simulé si le score de risque est intermédiaire | Page 3-D Secure DA `byte` déclenchée dans la bande `31–65` ; échec -> `REFUSED`, succès -> `AUTHORIZED`. |
| **US-08** | **Should** | Marchand | Générer un lien et un QR code de paiement sans intégration site web | Lien court signé + QR code SVG partageable ; paiement suivi en temps réel via SSE. |
| **US-09** | **Should** | Administrateur | Diagnostiquer un compte marchand via une impersonation tracée et limitée | Session temporaire (15 min max), bannière visible, trace immuable dans MongoDB `audit_impersonation_logs`. |

---

## 6. Analyse des Risques Fonctionnels et Techniques

| Risque | Probabilité (1–5) | Impact (1–5) | Criticité | Parade Technique & Organisationnelle |
| :--- | :---: | :---: | :---: | :--- |
| Retard ou indisponibilité du moteur de fraude de l'équipe Data | 4 | 5 | **20** | Contrat figé à J3 + service `fraud-mock` Dev + timeout client `250 ms` + bascule automatique vers `degradedFallbackDecision`. |
| Perte ou duplication d'opération entre PostgreSQL et MongoDB | 3 | 5 | **15** | Pattern Transactional Outbox atomique dans la même transaction SQL + worker BullMQ idempotent (`eventId` unique) + cron de réconciliation. |
| Fuite de données de carte (PAN/CVV) dans les logs ou vers Data/IA | 2 | 5 | **10** | Suppression immédiate du CVV, validation Luhn, pseudonymisation HMAC `cardFingerprint`, tests unitaires bloquant toute clé `pan`/`cvv`. |
| Rupture d'isolation des données entre vendeurs de la marketplace | 2 | 5 | **10** | Middleware ABAC imposant `sellerId = jwt.sellerId` sur toutes les requêtes SQL/Mongo/SSE pour `MARKETPLACE_SELLER` + tests automatisés dédiés. |
| Écart de centimes sur splits et remboursements partiels multiples | 3 | 4 | **12** | Centimes entiers obligatoires, méthode du plus fort reste (Hamilton) et suite TDD dédiée. |
