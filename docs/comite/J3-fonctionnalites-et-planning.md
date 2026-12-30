# Byte — Fonctionnalités supplémentaires et planning des sprints

> Comité de lancement J3 · Décembre 2026 · Groupe 4A Tech Lead (Angle B — Marketplace)
> Décidé au comité du 18/12/2026 : **GO**, **2 fonctionnalités supplémentaires validées**, **PostgreSQL pour les jobs (ADR-002)** et retrait du 3-D Secure. Le calendrier des sprints a été ajusté le 30/12/2026 (section 3).

---

## 1. Fonctionnalités supplémentaires retenues (notées /5)

Le sujet récompense « 2 ou 3 fonctionnalités justifiées et abouties » plutôt que l'accumulation. Sur l'architecture retenue, nous retenons **2 bonus complets**, directement alignés avec les besoins de nos deux marchands et avec le contrat Dev ↔ Data `v1.0.0` :

| # | Fonctionnalité | Besoin marchand | Pourquoi elle est réaliste | Déjà prêt |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Gestion des contestations (Disputes)** | **ByteMarket** : instruire les litiges acheteurs (`OPEN` → `WON` / `LOST`), tracer les pièces justificatives et refléter l'impact sur le solde marchand/vendeur. | Table `disputes` ancrée sur `capture_id` ; les événements `DISPUTE_OPENED` / `DISPUTE_RESOLVED` et champs `dispute*` sont **déjà présents dans le contrat Data `v1.0.0`**. | Contrat Data §4.4, OpenAPI `POST /v1/captures/{captureId}/disputes`, prototype marchand & admin |
| 2 | **Liens et QR codes de paiement** | **NovaTech Gear** : encaisser sans site e-commerce (salon, vente directe, service client). | Réutilise `/checkout/:token` et `POST /v1/payment-links` ; autonome et très visuel en démonstration. | Table `payment_links`, OpenAPI, prototype dédié |

**Volontairement retirés du périmètre bonus (anti sur-engineering) :**
- **3-D Secure simulé** : retiré du périmètre (Byte transmet `threeDsOutcome: "NOT_REQUIRED"` au contrat Data `v1.0.0` ; la zone intermédiaire passe en validation manuelle motivée).
- **Observabilité avancée (OTel / alertes)** : les journaux structurés `pino` et l'en-tête `X-Correlation-Id` font partie du socle qualité (tronc commun Q1–Q3), sans surcharger la liste des bonus.

> **Rappel :** le **service d'IA (B8)** fait partie du tronc commun, pas des fonctionnalités supplémentaires. Il est planifié au Sprint 3 (assistant d'explication des décisions de fraude à partir des `featureScores` et `reasonCodes`, zéro donnée personnelle ni carte transmise).

---

## 2. Où nous en sommes

| Fait (sur `docs/fraud-contract` / `main`) | Reste à faire pour l'étape 2 |
| :--- | :--- |
| Dossier complet : J1/A1 (`00`), A2 (`01`–`04`, C4 L1/L2, MCD/MLD 14 tables + 4 collections Mongo, STRIDE/RGPD, budgets perf), **8 ADR autonomes**, Design System mis à jour, OpenAPI publique + Webhooks enrichis, contrat Data `v1.0.0` + `validate_contract.py` (CI prête), prototype interactif **6 écrans** (dont Back-office Admin et Config Fraude) | Fusionner la PR #61 (API de scoring Data) ; aligner le générateur Data sur `merch_*` / 13 vendeurs / hashs 64 car. |
| Socle API (`@byte/api`) : config Zod, `X-Correlation-Id`, RFC 9457, redaction Pino étendue, migrations PG, `docker-compose.yml` (PG 16 + Mongo 7), CI (`typecheck` + `build` + `test` + `contracts` + `data-tests`) | Tranche 1 : tables domaine, OAuth2/JWT, `POST /v1/transactions`, `apps/fraud-mock` |
| Calculs d'argent `money.ts` (`BigInt` + Hamilton) : **23/23 tests unitaires verts** (dont 2 000 tirages randomisés) + **6/6 tests socle** Testcontainers PostgreSQL (**29 tests API au total**) + **10/10 tests Data** | Cycle complet (PSP émulé, worker `jobs` `LISTEN/NOTIFY`, copie `SYNC_MONGO` + réconciliation horaire, SSE, remboursements sur capture, litiges, liens QR, `apps/web`, `@byte/sdk`, IA B8) |

---

## 3. Calendrier des sprints & point d'attention audit croisé

Le sujet fixe 3 dates non négociables : **audit croisé** (branche `audit/perf-2026-12-14` créée le 14/12, rapport à remettre au plus tard le **26/12/2026**), **rendu le 26/01/2027** et **soutenance le 02/02/2027**.

> **⚠️ Contraintes de calendrier assumées et tracées :**
> 1. La date de gel de branche pour l'audit croisé (**lun 14/12/2026**, PDF p. 9–10) précède le comité J3 du **18/12/2026** : l'audit croisé de notre branche porte donc sur l'état socle au 14/12, et le plan d'optimisation sera réévalué à l'issue du Sprint 2 (démo J4).
> 2. Le **Sprint 3 est condensé à 7 jours** (lun 18/01 → dim 24/01) afin de respecter le gel J5 du 24/01 et le dépôt des rendus le 26/01 (écart assumé par rapport au format indicatif de 2 semaines).

**Planning ajusté le 30/12/2026.** La démo J4 exige le SDK et le back-office en temps réel : ils passent au Sprint 2, et la copie vers MongoDB au Sprint 3. Planning initial et motifs : [compte rendu, section 5](./J3-compte-rendu-comite.md).

| Sprint | Dates | Objectif (démontrable en fin de sprint) | Modules | Revue commune Data |
| :--- | :--- | :--- | :--- | :--- |
| **1** | lun 21/12 → dim 03/01 | **Créer une transaction et payer** : migrations 14 tables, seed ByteMarket (13 vendeurs) / NovaTech Gear, OAuth2 `client_credentials` + JWT, `POST /v1/transactions` idempotent, `/checkout/:token` (confirmation + annulation `CANCELLED`), bouchon `apps/fraud-mock` | B1, B2, début B4 | **lun 04/01** *(contrat cosigné le 30/12)* |
| **2** | lun 04/01 → ven 15/01 | **Parcours J4 de bout en bout** : `@byte/sdk` minimal appelé depuis un panier de démonstration, `apps/psp-emulator`, worker PG `jobs` (`LISTEN/NOTIFY` + `locked_at` 60 s), vrai moteur Data + mode dégradé + file manuelle, webhooks HMAC (retries + rejeu), écran transactions `apps/web` en temps réel (SSE), remboursement partiel sur `capture_id` | B3, B4, B6, débuts B5 et B7 | **ven 15/01 = démo J4** |
| **3** *(7 j)* | lun 18/01 → dim 24/01 | **Finitions, bonus & livrables** : copie `SYNC_MONGO` + réconciliation horaire, rattrapage SSE, reste des back-offices React/Tailwind (`apps/web`), `apps/demo-merchant` complet, **service IA B8**, **Liens & QR** (bonus 2), **Disputes** (bonus 1), traitement de l'audit reçu, rapports Q1–Q3 | B5, B7, B8, Bonus 1 & 2, Q1–Q3 | ven 22/01 |
| **Gel J5** | dim 24/01 | Gel de version, dossier PDF finalisé | — | — |
| **Rendu** | **mar 26/01** | Dépôt de l'ensemble des rendus | Toutes | — |
| **Soutenance** | mar 02/02 | Présentation 30 min (groupe mixte Tech Lead + Data) | Toutes | — |

---

## 4. Risques Planning & Parades

| Risque | Parade |
| :--- | :--- |
| Période des fêtes (Sprint 1) | Sprint 1 recentré sur la tranche verticale « créer une transaction et payer ». |
| Désalignement générateur Data (`VoltMarket`/`TicketNest`, `shipping_address_hash`) | Bouchon `apps/fraud-mock` conforme à `v1.0.0` dès le Sprint 1 ; alignement accepté par Data le 30/12 (issue #51), à vérifier à la revue commune du 04/01. |
| Sprint 3 condensé (7 jours) | Priorité stricte au tronc commun (`SYNC_MONGO`, B5, B7, B8) et aux rapports ; si le temps manque, réduire d'abord la portée des deux bonus. |
| Besoin ultérieur d'un broker externe (PG `jobs` retenu au comité du 18/12) | Interface `JobQueue` abstraite permettant une bascule vers Redis 7 + BullMQ ([ADR-002](../architecture/adr/ADR-002-async-jobs-postgresql.md)). |
