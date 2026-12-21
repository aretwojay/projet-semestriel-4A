# Architecture & Conception Logicielle — Plateforme Byte (`v1.0.0`)

> **Positionnement produit :** **Byte est une plateforme de paiement** (modèle Stripe / Stripe Connect), **et non une marketplace**.
> Nos marchands clients — **ByteMarket** (marketplace, Angle B) et **NovaTech Gear** (e-commerce direct) — gèrent leur catalogue, leurs paniers et leurs livraisons sur leur propre site (simulé par `apps/demo-merchant`). Byte gère exclusivement l'encaissement, la répartition financière entre vendeurs (`splits`), l'analyse de fraude, les captures, les remboursements, les litiges et les webhooks.

---

## Périmètre retenu (sobre et maîtrisable)

- **Tronc commun (/15 pts) :** API publique REST + OAuth2 `client_credentials`, page de paiement hébergée (`Checkout`), back-offices Admin & Marchand (React + Tailwind), temps réel via **SSE**, émulateur PSP séparé, file de tâches asynchrone via PostgreSQL, MongoDB pour les logs et vues de lecture, SDK serveur npm (`@byte/sdk`), site marchand de test, moteur de fraude Data + mode dégradé, service IA (explication des scores fraude sans PII/PAN), Angle B (répartition multi-vendeurs et isolation par `sellerId`).
- **2 bonus (/5 pts) :**
  1. **Gestion des contestations (Disputes)** — déjà alignée avec le contrat Data (`OPEN` / `WON` / `LOST`).
  2. **Liens & QR codes de paiement** — simple, visuel et autonome.
- **Éléments volontairement retirés (anti sur-engineering) :**
  - **3-D Secure** : retiré car trop lourd côté Data et Checkout (Byte envoie `threeDsOutcome: "NOT_REQUIRED"` au contrat Data v1.0.0).
  - **Statut `AUTHORIZED`** : flux direct en 1 étape (analyse fraude et revue manuelle avant capture PSP).
  - **Ledger en partie double (`ledger_entries`)** : `captures` et `refunds` (+ leurs allocations vendeurs) suffisent comme vérité financière.
  - **Redis / BullMQ** : remplacé par une table PostgreSQL `jobs` et un worker Node.js simple.

---

## Sommaire du dossier

| Document | Contenu |
| :--- | :--- |
| [01-architecture-applicative.md](./01-architecture-applicative.md) | Frontière Byte vs Marchand, topologie simple (5 modules), diagramme C4 Conteneurs, worker `jobs`, temps réel SSE et copie PostgreSQL → MongoDB. |
| [02-modele-donnees-mcd-mld.md](./02-modele-donnees-mcd-mld.md) | MCD lisible (13 tables PostgreSQL), MLD, 3 collections MongoDB (`payment_events`, `webhook_deliveries`, `dashboard_views`) et règles d'arrondis (Hamilton). |
| [03-machine-a-etats-et-sequences.md](./03-machine-a-etats-et-sequences.md) | Machine à états Transaction (9 états) et Capture/Refund (3 états), et 4 diagrammes de séquence (paiement, revue manuelle/dégradé, remboursement sur capture, worker `jobs`). |

---

## Registre des Décisions d'Architecture (ADR)

| ID | Sujet | Décision retenue | Pourquoi c'est simple et défendable |
| :--- | :--- | :--- | :--- |
| **ADR-01** | **PostgreSQL vs MongoDB & copie** | **PostgreSQL** pour toutes les données financières et transactionnelles ; **MongoDB** pour `payment_events`, `webhook_deliveries` et `dashboard_views`. Copie unidirectionnelle PG → MongoDB via le job `SYNC_MONGO`. | Respecte le sujet A2 sans surcouche CDC (Debezium/Kafka) : chaque transition PG crée un job idempotent qui met à jour MongoDB. |
| **ADR-02** | **Traitements asynchrones** | Une table PostgreSQL `jobs` + un worker Node.js simple (`setInterval`, 4 types : `PSP_SEND`, `SYNC_MONGO`, `WEBHOOK_SEND`, `FRAUD_FEEDBACK`). | Zéro Redis, zéro BullMQ à installer ou déboguer : les jobs sont créés dans la même transaction SQL que le paiement. |
| **ADR-03** | **Temps réel back-office** | **SSE (Server-Sent Events)** sur canaux authentifiés et isolés par marchand/vendeur (`Last-Event-ID` pour le rattrapage). | Flux unidirectionnel Serveur → Navigateur : plus léger que WebSocket, natif HTTP, reconnexion automatique intégrée au navigateur. |
| **ADR-04** | **Cycle de vie & Remboursements** | Suppression de `AUTHORIZED` et `3DS`. Les remboursements pointent obligatoirement sur une **Capture réussie** (`capture_id`), jamais sur le panier initial (`POST /v1/captures/{captureId}/refunds`). | On ne rembourse que ce qui a été réellement encaissé par le PSP. |
| **ADR-05** | **Arrondis & Multi-devises** | Montants en **centimes entiers**. Répartition proportionnelle (FX, remboursements) via la **méthode du plus grand reste (Hamilton)** en `BigInt`. Taux de change récupérés 1 fois/jour (`exchange_rates`). | Garantit `Σ parts === total` au centime près, sans perte ni création d'argent. |
| **ADR-06** | **Découpage Front / Back / SDK** | **Back** (`apps/api` + `apps/psp-emulator`), **Front** unifié (`apps/web` React/Tailwind), **SDK serveur** autonome (`packages/sdk` — `@byte/sdk` sans DOM), **Site de test** (`apps/demo-merchant`). | Séparation nette des responsabilités sans multiplier les dépôts ni dupliquer le Design System. |
