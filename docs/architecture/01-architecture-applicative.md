# 01 — Architecture Applicative & Frontières

## 1. Frontière Métier & Règle d'Or Inter-Équipes

- **Côté Marchand (`apps/demo-merchant` + `@byte/sdk`) :** gère les produits, le panier, le client et la livraison. Lorsque l'acheteur clique sur « Payer », le backend marchand appelle Byte via `@byte/sdk` avec un `orderRef`, un montant en centimes, et (si marketplace) la ventilation financière `sellers[]`.
- **Côté Byte (`apps/api` + `apps/web`) :** ne connaît ni produits ni stock. Byte génère une session de paiement hébergée (`/checkout/:token`), appelle le moteur de fraude Data, envoie la capture à l'émulateur PSP, calcule les parts vendeurs, gère les remboursements/litiges et envoie les webhooks.
- **Règle d'or Dev ↔ Data (zéro partage de base) :** l'équipe Tech Lead (`PostgreSQL` / `MongoDB`) et l'équipe Data (stockage analytique / modèle ML) **ne lisent ni n'écrivent jamais directement dans les bases de l'autre équipe**. Tous les échanges passent exclusivement par HTTP/JSON (`POST /v1/score`, `POST /v1/feedback`, `GET /health`) selon le contrat versionné `v1.0.0`.

---

## 2. Topologie Simple du Monorepo (5 Modules + Bouchon Fraude)

```text
projet-semestriel-4A/
├── apps/
│   ├── api/            # Backend Express/TS + Worker Node.js (table jobs) + SSE + IA B8
│   ├── psp-emulator/   # Service Node.js distinct simulant le PSP (~10s, callbacks HMAC)
│   ├── fraud-mock/     # Bouchon HTTP conforme au contrat Data v1.0.0 (dev / démo / CI)
│   ├── web/            # Front React + Tailwind (Checkout, Back-offices Marchand/Admin/Vendeur)
│   └── demo-merchant/  # Site marchand de test consommant @byte/sdk (ByteMarket / NovaTech Gear)
├── packages/
│   └── sdk/            # @byte/sdk — SDK serveur Node.js pur (OAuth2, API, vérif HMAC)
├── data/               # Périmètre équipe Data (générateur, dictionnaire, tests)
└── docs/
    ├── architecture/   # Dossier de conception complet (00 à 04 + adr/)
    ├── contracts/      # OpenAPI publique, Contrat Dev<->Data v1.0.0, Catalogue Webhooks
    ├── design/         # Direction artistique, tokens Tailwind & maquettes de marque
    ├── prototype/      # Prototype interactif J3 (prototype.html)
    └── comite/         # Gouvernance, planning et compte rendu J3
```

- **Pourquoi un seul front `apps/web` ?** Il regroupe les 4 vues (`/checkout/:token`, `/merchant/*`, `/admin/*`, `/seller/*`) pour partager directement les tokens et composants Tailwind sans dupliquer le Design System, tout en restant 100 % découplé du backend (HTTP/JSON + SSE uniquement).
- **Pourquoi `@byte/sdk` est indépendant du front ?** C'est un paquet Node.js pur (`fetch` natif + `node:crypto`, zéro dépendance React/DOM) consommé uniquement par le **serveur** du marchand pour obtenir un token OAuth2, créer une transaction, demander un remboursement sur `captureId` et vérifier la signature HMAC des webhooks.

---

## 3. Schémas d'Architecture au Format C4

### 3.1 C4 Niveau 1 — Diagramme de Contexte

```mermaid
flowchart LR
    Buyer(["Acheteur\n(Navigateur / Mobile)"])
    Merchant(["Marchand & Analyste\n(Back-Office Byte)"])
    Seller(["Vendeur Tiers\n(Vue Isolée Angle B)"])
    Admin(["Administrateur Byte\n(Alex Martin)"])
    MerchantSite[["Site Marchand\n(apps/demo-merchant + @byte/sdk)"]]

    BytePlatform[["Plateforme Byte\n(API, Worker, Checkout, Back-Offices)"]]
    DataFraud[["Moteur de Fraude\n(Équipe Data — Externe HTTP)"]]
    PSPEmulator[["Émulateur PSP Bancaire\n(Service Node.js Distinct)"]]
    AIService[["Service IA Externe\n(Explication scores fraude B8)"]]

    Buyer -->|Paie ou annule / Lien QR| BytePlatform
    Buyer -->|Achète sur la boutique| MerchantSite
    MerchantSite -->|OAuth2 REST + Idempotency-Key| BytePlatform
    BytePlatform -->|Webhooks signés HMAC| MerchantSite

    Merchant -->|Règles fraude, refunds, litiges| BytePlatform
    Seller -->|Consulte ses ventes isolées| BytePlatform
    Admin -->|Valide Kbis, supervise, impersonation| BytePlatform

    BytePlatform -->|POST /v1/score <= 250ms + /v1/feedback| DataFraud
    BytePlatform -->|Captures / Remboursements async| PSPEmulator
    PSPEmulator -->|Callback HTTP HMAC| BytePlatform
    BytePlatform -->|Scores sans PII/PAN| AIService
```

### 3.2 C4 Niveau 2 — Diagramme de Conteneurs

```mermaid
flowchart LR
    subgraph Merchant["Site Marchand de Test (apps/demo-merchant)"]
        M_FRONT["Front Marchand (Panier)"]
        M_BACK["Backend Marchand"]
        SDK["@byte/sdk (Node.js pur)"]
        M_FRONT --> M_BACK
        M_BACK --> SDK
    end

    subgraph ByteFront["Frontend Byte (apps/web — React + Tailwind)"]
        CHK["Checkout Hébergé (/checkout/:token)"]
        BO["Back-offices Marchand, Admin & Vendeur Isolé"]
    end

    subgraph ByteBack["Backend Byte (Docker Compose)"]
        API["apps/api (REST + SSE + Domaine + IA B8)"]
        WRK["Worker Node.js (table jobs + LISTEN/NOTIFY)"]
        PSP["apps/psp-emulator (Node.js distinct)"]
        FMOCK["apps/fraud-mock (Bouchon dev contrat v1.0.0)"]
    end

    subgraph DB["Persistance Byte"]
        PG[("PostgreSQL 16 (Vérité financière + jobs)")]
        MG[("MongoDB 7 (Logs, audit, vues lecture)")]
    end

    subgraph Ext["Services Externes"]
        DATA["Moteur Fraude Data (/v1/score, /v1/feedback)"]
        AI["API IA Externe (Explication fraude sans PII)"]
    end

    SDK -->|"OAuth2 + REST + Idempotency-Key"| API
    CHK -->|"Soumission carte / annulation + SSE"| API
    BO -->|"REST + SSE temps réel"| API

    API <-->|"ACID + pg_notify"| PG
    API -->|"Lecture rapide"| MG
    API -->|"Synchrone <= 250ms"| DATA
    API -.->|"Profil dev / CI"| FMOCK
    API -->|"Scores anonymisés (timeout 3s)"| AI

    PG -->|"LISTEN byte_jobs / byte_sse"| WRK
    PG -->|"LISTEN byte_sse (relais vers clients)"| API
    WRK <-->|"Claim SKIP LOCKED + locked_at"| PG
    WRK -->|"PSP_SEND"| PSP
    PSP -->|"Callback HTTP HMAC"| API
    WRK -->|"SYNC_MONGO (PG -> MongoDB)"| MG
    WRK -->|"WEBHOOK_SEND (HMAC)"| M_BACK
    WRK -->|"FRAUD_FEEDBACK"| DATA
```

---

## 4. Mécanismes Techniques Clés

### 4.1 Worker PostgreSQL `jobs` (`LISTEN/NOTIFY` + Reprise après panne)
- Sans Redis ni BullMQ, la table PostgreSQL `jobs` porte les 5 tâches asynchrones : `PSP_SEND`, `SYNC_MONGO`, `WEBHOOK_SEND`, `FRAUD_FEEDBACK` et la tâche planifiée horaire `RECONCILE_MONGO`.
- **Insertion atomique :** chaque mutation métier insère ses jobs **dans la même transaction SQL**, puis émet `SELECT pg_notify('byte_jobs', job_id)` (zéro perte si le processus redémarre).
- **Réveil rapide & sobriété :** le worker écoute `LISTEN byte_jobs` (latence quasi nulle, **< 100 ms** au lieu d'un polling 2 s) avec un **fallback `setTimeout` de 500 ms** uniquement pour traiter les retries planifiés (`run_at <= NOW()`) ou une notification manquée.
- **Verrouillage & reprise après crash (`locked_at`) :**
  - Prise atomique par lot de 10 : `UPDATE jobs SET status='PROCESSING', locked_at=NOW() WHERE id IN (SELECT id FROM jobs WHERE (status='PENDING' AND run_at <= NOW()) OR (status='PROCESSING' AND locked_at < NOW() - INTERVAL '60 seconds') ORDER BY run_at LIMIT 10 FOR UPDATE SKIP LOCKED)`.
  - Si le worker plante en plein traitement, le job est automatiquement récupéré au bout de **60 secondes** (`visibility timeout`).
- **Backoff & rejeu :** 6 tentatives espacées (`10s`, `30s`, `2m`, `10m`, `30m`, `2h`). Au-delà de 6 échecs, passage à `FAILED` avec alerte et bouton de rejeu manuel en un clic depuis le back-office.

> *Validé au comité J3 du 18/12/2026 :* le choix PostgreSQL `jobs` vs broker externe (BullMQ/Redis) est argumenté dans [ADR-002](./adr/ADR-002-async-jobs-postgresql.md), avec un plan de bascule si un broker dédié devenait nécessaire.

### 4.2 Copie Intelligente PostgreSQL → MongoDB (`SYNC_MONGO`)
| Aspect | Spécification retenue |
| :--- | :--- |
| **Sens & données copiées** | Strictement unidirectionnel **PostgreSQL → MongoDB**. Copie des transitions d'état et métadonnées métier vers `payment_events` et pré-agrégations vers `dashboard_views` ; résultats de livraison HTTP vers `webhook_deliveries` ; décisions manuelles et impersonations vers `audit_logs`. |
| **Données exclues (sécurité/RGPD)** | **Jamais copiés dans MongoDB :** `buyer_contacts.email_enc`, PAN, CVV, adresse IP en clair, `app_secret_hash`, `webhook_secret_enc`. Seules les empreintes pseudonymisées et les IDs techniques transitent. |
| **Déclencheur** | Insertion d'un job `SYNC_MONGO` dans la **même transaction ACID** que la mutation PostgreSQL + `pg_notify('byte_jobs')`. |
| **Délai de propagation visé** | **`p95 < 500 ms`** entre commit PostgreSQL et disponibilité dans MongoDB (mise à jour SSE back-office **`< 2 000 ms`**). |
| **Doublons & ordre** | Chaque événement porte un `eventId` unique (index unique MongoDB → insertion idempotente) et un `sequenceNumber` monotone par `transaction_id`. La garde d'ordre (`lastSequenceNumber < event.sequenceNumber`) s'applique à la projection **par transaction** ; les agrégats journaliers sont ensuite recalculés depuis ces projections, jamais incrémentés (voir [02, section 3.3](./02-modele-donnees-mcd-mld.md)). Un événement rejoué ou reçu en retard ne peut donc ni être compté deux fois, ni masquer celui d'une autre transaction. |
| **Reprise après panne** | Si MongoDB est arrêté, les jobs `SYNC_MONGO` restent `PENDING` (ou sont retentés via backoff `10s..2h` et `locked_at` 60 s) : **les paiements ne sont jamais bloqués**. À la reprise, le worker dépile le retard. |
| **Contrôle de cohérence (réconciliation)** | Tâche planifiée horaire (`RECONCILE_MONGO`) comparant PostgreSQL et MongoDB sur la fenêtre glissante (nombre de transactions et `SUM(amount_cents)` par statut et par marchand). Tout delta détecté génère un job `SYNC_MONGO` correctif et une entrée d'alerte dans les logs structurés. |

### 4.3 Temps Réel par SSE (Server-Sent Events) & Pont Worker → API
- Les back-offices ont uniquement besoin de **recevoir** les mises à jour (statut paiement, nouvelle revue manuelle, alerte mode dégradé, litige) ; les actions passent par des appels REST `POST` classiques idempotents.
- **Pont inter-processus sans Redis :** après traitement d'un job (`SYNC_MONGO`, `PSP_SEND`), le worker exécute `NOTIFY byte_sse, '<json minimal>'`. `apps/api` maintient un `LISTEN byte_sse` et diffuse uniquement aux connexions SSE autorisées (`merchantId`, et `sellerId` si `MARKETPLACE_SELLER`).
- **Authentification & rattrapage :**
  - Back-office : ticket SSE éphémère (TTL 30 s émis via endpoint REST authentifié JWT) ou cookie `HttpOnly; SameSite=Strict` compatible `EventSource`.
  - Checkout (`/checkout/:token`) : authentifié par le `token` de session signé de la transaction.
  - Reconnexion automatique native + rattrapage des événements manqués dans `payment_events` via l'en-tête `Last-Event-ID`.
  - Regroupement (`batching`) sur **100 ms** en cas de rafale pour préserver la sobriété réseau (détails dans [ADR-003](./adr/ADR-003-realtime-protocol-sse.md)).
