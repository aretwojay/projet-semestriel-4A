# Architecture & Conception Logicielle — Plateforme Byte (`v1.0.0`)

> **Positionnement produit :** **Byte est une plateforme de paiement** (modèle Stripe / Stripe Connect), **et non une marketplace**.
> Nos marchands clients — **ByteMarket** (marketplace, Angle B, 13 vendeurs) et **NovaTech Gear** (vente directe high-tech, multi-devises) — gèrent leur catalogue, leurs paniers et leurs livraisons sur leur propre site (simulé par `apps/demo-merchant`). Byte gère exclusivement l'encaissement, la répartition financière entre vendeurs (`splits`), l'analyse de fraude, les captures, les remboursements, les litiges et les webhooks.

---

## Périmètre retenu (sobre et maîtrisable)

- **Tronc commun (/15 pts) :** API publique REST + OAuth2 `client_credentials`, page de paiement hébergée (`Checkout`), back-offices Admin, Marchand & vue Vendeur isolée (React + Tailwind dans `apps/web`), temps réel via **SSE**, émulateur PSP séparé (`apps/psp-emulator`), file asynchrone PostgreSQL `jobs` (`SKIP LOCKED` + `LISTEN/NOTIFY` + fallback `setTimeout` 500 ms), MongoDB (4 collections) pour les logs, l'audit et les vues de lecture, SDK serveur npm (`@byte/sdk`), site marchand de test (`apps/demo-merchant`), moteur de fraude Data + bouchon `apps/fraud-mock` + mode dégradé, service IA B8 (explication des scores fraude sans PII/PAN), Angle B (répartition multi-vendeurs et isolation ABAC par `sellerId`).
- **2 fonctionnalités supplémentaires (/5 pts) :**
  1. **Gestion des contestations (Disputes)** — cycle de vie `OPEN` / `WON` / `LOST`, impact solde, déjà alignée avec le contrat Data `v1.0.0`.
  2. **Liens & QR codes de paiement** — encaissement sans site marchand (`POST /v1/payment-links`).
- **Éléments volontairement retirés (anti sur-engineering) :**
  - **3-D Secure** : retiré car trop lourd côté Data et Checkout (Byte envoie systématiquement `threeDsOutcome: "NOT_REQUIRED"` au contrat Data `v1.0.0`).
  - **Statut `AUTHORIZED`** : flux direct en 1 étape (analyse fraude et revue manuelle avant capture PSP).
  - **Ledger en partie double (`ledger_entries`)** : `captures` et `refunds` (+ leurs allocations vendeurs) suffisent comme vérité financière.
  - **Redis / BullMQ** : remplacé par la table PostgreSQL `jobs` avec `LISTEN/NOTIFY` + fallback `setTimeout` 500 ms et un worker Node.js léger *(choix soumis à validation en comité J3 — voir [ADR-002](./adr/ADR-002-async-jobs-postgresql.md))*.

---

## Sommaire du dossier

| Document | Contenu |
| :--- | :--- |
| [00-cadrage-et-specifications-a1.md](./00-cadrage-et-specifications-a1.md) | **J1 & A1** : problématique reformulée, marchands chiffrés (avec secteur), Angle B, 4 rôles RBAC + Acheteur + Intégrateur, règles de remboursement/commissions, 10 user stories MoSCoW, analyse des risques P×I. |
| [01-architecture-applicative.md](./01-architecture-applicative.md) | **A2** : frontière Byte vs Marchand, topologie monorepo, **C4 Niveau 1 (Contexte) & Niveau 2 (Conteneurs)**, règle zéro accès DB partagé, worker `jobs` (`LISTEN/NOTIFY`, `locked_at`, réconciliation horaire), copie PG → MongoDB et SSE. |
| [02-modele-donnees-mcd-mld.md](./02-modele-donnees-mcd-mld.md) | **A2 / BDD** : MCD Mermaid, MLD PostgreSQL (**14 tables** dont `buyer_contacts`, types SQL, contraintes, index, rétention, volumétrie), **4 collections MongoDB** (`payment_events`, `webhook_deliveries`, `dashboard_views`, `audit_logs`) avec schémas JSON, et arrondis `BigInt` / Hamilton. |
| [03-machine-a-etats-et-sequences.md](./03-machine-a-etats-et-sequences.md) | **A1 / A2** : machine à états Transaction (**10 états**, incluant `CANCELLED`, sans `AUTHORIZED` ni `3DS`) et Opérations (**3 états**), + 4 diagrammes de séquence (paiement avec redirection/annulation, revue manuelle/mode dégradé paramétrable, remboursement sur capture, worker `jobs` `LISTEN/NOTIFY`). |
| [04-securite-rgpd-et-performances.md](./04-securite-rgpd-et-performances.md) | **A2 / Q3 / B6 / B8** : modèle de menaces STRIDE, protection des données de carte (Luhn test uniquement, zéro PAN/CVV), registre & droits RGPD (effacement, art. 22, AIPD), budgets de performance complets (API, fraude, SSE, Web Vitals Checkout & Back-office, IA B8). |
| [adr/](./adr/) | **8 ADR autonomes** (contexte, options évaluées, décision, conséquences). |

---

## Registre des Décisions d'Architecture (ADR)

| ID | Fichier | Sujet | Décision retenue |
| :--- | :--- | :--- | :--- |
| **ADR-001** | [ADR-001-postgresql-mongodb-sync.md](./adr/ADR-001-postgresql-mongodb-sync.md) | PostgreSQL / MongoDB & copie | PostgreSQL vérité financière + MongoDB 4 collections ; copie unidirectionnelle `SYNC_MONGO` dans la même transaction SQL, `sequence_number` + réconciliation horaire. |
| **ADR-002** | [ADR-002-async-jobs-postgresql.md](./adr/ADR-002-async-jobs-postgresql.md) | File asynchrone | Table PostgreSQL `jobs` (`SKIP LOCKED` + `LISTEN/NOTIFY` + fallback `setTimeout` 500 ms + `locked_at` 60 s). Alternative BullMQ/Redis documentée si le jury exige un broker externe. |
| **ADR-003** | [ADR-003-realtime-protocol-sse.md](./adr/ADR-003-realtime-protocol-sse.md) | Protocole temps réel | **SSE** (`Last-Event-ID`, tickets éphémères / cookies `HttpOnly` + token checkout, HTTP/2, pont worker → API via `LISTEN/NOTIFY`), comparé à WebSocket `ws`, Socket.io et Long Polling. |
| **ADR-004** | [ADR-004-end-to-end-idempotency.md](./adr/ADR-004-end-to-end-idempotency.md) | Idempotence de bout en bout | 4 niveaux : table `idempotency_keys` (`UNIQUE`), no-op machine à états, index unique `eventId` MongoDB, `X-Byte-Event-Id` webhooks. |
| **ADR-005** | [ADR-005-fraud-engine-sla-degraded.md](./adr/ADR-005-fraud-engine-sla-degraded.md) | Moteur de fraude & mode dégradé | Appel synchrone `POST /v1/score` (`AbortController` `250 ms`), repli paramétrable par marchand, `apps/fraud-mock`, sans 3DS (`threeDsOutcome: "NOT_REQUIRED"`). |
| **ADR-006** | [ADR-006-secrets-oauth2-jwt-rbac.md](./adr/ADR-006-secrets-oauth2-jwt-rbac.md) | Secrets, OAuth2, JWT & RBAC | `argon2id`, AES-256-GCM pour `webhook_secret_enc`, double audience JWT (`HS256` ≥ 32 car.), 4 rôles RBAC + isolation ABAC `sellerId`. |
| **ADR-007** | [ADR-007-capture-anchored-refunds-and-hamilton.md](./adr/ADR-007-capture-anchored-refunds-and-hamilton.md) | Remboursements & arrondis | Flux direct sans `AUTHORIZED`/3DS, remboursements ancrés sur `capture_id`, centimes entiers `BigInt`, Hamilton, commission restituée au prorata. |
| **ADR-008** | [ADR-008-monorepo-topology-and-bonuses.md](./adr/ADR-008-monorepo-topology-and-bonuses.md) | Topologie monorepo & bonus | `apps/web` unifié + `@byte/sdk` Node pur + `apps/demo-merchant`, 2 bonus : **Disputes** + **Liens & QR codes**. |
