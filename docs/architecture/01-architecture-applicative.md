# 01 — Architecture Applicative & Frontières

## 1. Frontière Métier : Byte (Paiement) vs Marchand (Commerce)

- **Côté Marchand (`apps/demo-merchant` + `@byte/sdk`) :** gère les produits, le panier, le client, la livraison. Quand l'acheteur clique sur « Payer », le backend du marchand appelle Byte via `@byte/sdk` avec un `orderRef`, un montant en centimes, et (si marketplace) la ventilation financière `sellers[]`.
- **Côté Byte (`apps/api` + `apps/web`) :** ne connaît ni produits ni stock. Byte génère une session de paiement hébergée (`/checkout/:token`), appelle le moteur de fraude Data, envoie la capture à l'émulateur PSP, calcule les parts vendeurs, gère les remboursements/litiges et envoie les webhooks.

---

## 2. Topologie Simple du Monorepo (5 Modules)

```text
projet-semestriel-4A/
├── apps/
│   ├── api/            # Backend Express/TS + Worker Node.js (table jobs) + SSE + IA
│   ├── psp-emulator/   # Service Node.js distinct simulant le PSP (~10s, callbacks signés)
│   ├── web/            # Front React + Tailwind (Checkout /checkout/:token, Marchand, Admin)
│   └── demo-merchant/  # Site marchand de test consommant @byte/sdk (ByteMarket / NovaTech)
├── packages/
│   └── sdk/            # @byte/sdk — SDK serveur Node.js pur (OAuth2, API, vérif HMAC)
└── docs/
    ├── architecture/   # Dossier de conception (ce dossier)
    └── contracts/      # OpenAPI, Contrat Dev<->Data v1.0.0, Catalogue Webhooks
```

- **Pourquoi un seul front `apps/web` ?** Il regroupe les 3 espaces (`/checkout/:token`, `/merchant/*`, `/admin/*`) pour partager directement le Design System Tailwind sans configurer de monorepo UI complexe, tout en restant 100 % découplé du backend (appels HTTP/JSON et SSE uniquement).
- **Pourquoi `@byte/sdk` est indépendant du front ?** C'est un paquet Node.js pur (`fetch` natif + `node:crypto`, zéro dépendance React/DOM) utilisé uniquement par le **serveur** du marchand pour obtenir un token OAuth2, créer un paiement, demander un remboursement et vérifier la signature HMAC des webhooks.

---

## 3. Diagramme d'Architecture (C4 — Conteneurs)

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
        BO["Back-office Marchand & Admin"]
    end

    subgraph ByteBack["Backend Byte"]
        API["apps/api (REST + SSE + Domaine + IA)"]
        WRK["Worker Node.js (boucle sur table jobs)"]
        PSP["apps/psp-emulator (Node.js distinct)"]
    end

    subgraph DB["Persistance Byte"]
        PG[("PostgreSQL 16 (Vérité financière + jobs)")]
        MG[("MongoDB (Logs, historique, vues lecture)")]
    end

    subgraph Ext["Services Externes"]
        DATA["Moteur Fraude Data (/v1/score, /v1/feedback)"]
        AI["API IA (Explication fraude sans PII)"]
    end

    SDK -->|"OAuth2 + REST + Idempotency-Key"| API
    CHK -->|"Soumission carte"| API
    BO -->|"REST + SSE temps réel"| API

    API <-->|"ACID"| PG
    API -->|"Lecture rapide"| MG
    API -->|"Synchrone <= 250ms"| DATA
    API -->|"Explication scores"| AI

    WRK <-->|"Poll table jobs"| PG
    WRK -->|"PSP_SEND"| PSP
    PSP -->|"Callback HTTP signé"| API
    WRK -->|"SYNC_MONGO (copie PG -> Mongo)"| MG
    WRK -->|"WEBHOOK_SEND (HMAC)"| M_BACK
    WRK -->|"FRAUD_FEEDBACK"| DATA
```

---

## 4. Choix Techniques Clés (Simples et Défendables)

### 4.1 Worker PostgreSQL `jobs` (sans Redis ni BullMQ)
- Au lieu d'ajouter Redis et BullMQ, une table `jobs` dans PostgreSQL stocke les 4 tâches asynchrones : `PSP_SEND`, `SYNC_MONGO`, `WEBHOOK_SEND`, `FRAUD_FEEDBACK`.
- **Avantage majeur :** le job est inséré **dans la même transaction SQL** que la transaction ou la capture (zéro perte de message si l'API redémarre).
- Un simple worker Node.js (boucle séquentielle `setTimeout` toutes les 2 secondes après fin du lot) lit les jobs `PENDING` dont `run_at <= NOW()`, les passe atomiquement à `PROCESSING` (`UPDATE ... WHERE id IN (SELECT ... FOR UPDATE SKIP LOCKED)`), les exécute et replanifie en cas d'échec avec un délai croissant (`10s`, `30s`, `2m`, `10m`, `30m`, `2h`). Après 6 échecs, le job passe à `FAILED` et reste rejouable en un clic depuis le back-office.

### 4.2 Copie PostgreSQL → MongoDB (`SYNC_MONGO`)
- **Sens unique :** PostgreSQL est l'unique source de vérité financière. MongoDB ne sert qu'à la lecture rapide (historique d'événements, logs webhooks, vues KPIs du dashboard).
- **Mécanisme :** à chaque changement d'état important, `apps/api` crée un job `SYNC_MONGO`. Le worker fait un `upsert` idempotent (clé `eventId` ou `transactionId`) dans MongoDB.
- **Reprise après panne :** si MongoDB est indisponible, le job reste `PENDING` dans PostgreSQL et se rejoue automatiquement dès que MongoDB revient, sans bloquer les paiements.

### 4.3 Temps réel par SSE (Server-Sent Events)
- Les back-offices ont uniquement besoin de **recevoir** les mises à jour (statut paiement, nouvelle revue manuelle, alerte mode dégradé), pas d'envoyer des flux binaires bidirectionnels.
- **SSE vs WebSocket :** SSE passe par HTTP standard, gère nativement la reconnexion et le rattrapage (`Last-Event-ID`), et s'isole facilement par `merchantId` (et `sellerId`) via le JWT du back-office. Côté Checkout (`/checkout/:token`), le flux SSE s'authentifie via le `token` de session signé de la transaction.
