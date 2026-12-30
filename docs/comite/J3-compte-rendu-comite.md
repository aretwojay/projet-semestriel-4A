# Compte rendu — Comité de lancement commun J3 (Go / No-Go)

> Comité tenu le 18/12/2026. Rédigé après la séance ; les cases `☐` et champs entre crochets `[…]` ne sont pas encore renseignés.
>
> La section 2.1 liste ce qui a été présenté le 18/12 (contenu de `main` ce jour-là). La section 2.2 liste ce qui a été ajouté ensuite.

| | |
|---|---|
| **Date** | Vendredi 18 décembre 2026 · passage à 17h30 |
| **Lieu** | Décode |
| **Projet** | **Byte** — plateforme de paiement en ligne · **Angle B (Marketplace)** |
| **Rédacteur** | Ruben Kabanga Muya |
| **Version** | 2.0 — à valider par les référents Tech Lead et Data |

---

## 1. Participants

| Rôle | Nom | Présent |
|---|---|:---:|
| Référent technique Tech Lead | Ruben Kabanga Muya | ☑ |
| Équipe Tech Lead | Havila Iris Ayivodji | ☑ |
| Équipe Tech Lead | Amidou Gregori Badiane | ☑ |
| Coach | Karl | ☑ |
| Référent technique Data | Boubacar Dembele | Absent |

L'équipe Data n'était pas présente à ce passage.

---

## 2. Livrables

### 2.1 Présentés le 18/12/2026 (contenu de `main`)

| Livrable | Contenu | Emplacement | Présenté |
|---|---|---|:---:|
| **Prototype** | 6 écrans : marque, checkout, 3-D Secure, back-office fraude, marketplace, lien / QR de paiement | `docs/prototype/prototype.html` | ☑ |
| **Socle API** | Configuration, corrélation des requêtes, format d'erreur, migrations PostgreSQL, calculs d'argent (`money.ts`) et tests | `apps/api/` | ☑ |
| **Générateur Data** | Génération de transactions synthétiques, échantillons, dictionnaire de données et tests | `data/` | ☑ |
| **Infra & CI** | Docker Compose et intégration continue | `docker-compose.yml`, `.github/workflows/ci.yml` | ☑ |

### 2.2 Ajoutés après la séance (PR #53)

Ces livrables n'étaient pas sur `main` le 18/12 et n'ont pas été présentés au comité.

| Livrable | Contenu | Emplacement |
|---|---|---|
| **J1 / A1** — Cadrage & Spécifications | Marque Byte, problématique reformulée, Angle B, ByteMarket (13 vendeurs) & NovaTech Gear (secteurs & chiffres), 4 rôles RBAC + Acheteur + Intégrateur, règles remboursements/commissions `BigInt`/Hamilton, 10 US MoSCoW, risques P×I | `docs/architecture/00-cadrage-et-specifications-a1.md` |
| **A2** — Architecture & 8 ADRs | C4 L1 & L2, MCD/MLD (14 tables PG dont `buyer_contacts` + 4 collections MongoDB), copie `SYNC_MONGO` (`LISTEN/NOTIFY` + `locked_at` + réconciliation horaire), STRIDE, RGPD, budgets de performance (API, Web Vitals, SSE, IA B8), 8 ADR autonomes | `docs/architecture/` (`README.md`, `01`–`04`, `adr/ADR-001..008`) |
| **A3** — API publique & Webhooks | OpenAPI 3.1 (`POST /v1/captures/{captureId}/refunds`, `TransactionDetail`, opérations GET, `disputes`, `429` rate limit, RFC 9457) ; catalogue 9 webhooks signés HMAC + enveloppe & exemples | `docs/contracts/openapi-public-v1.yaml` & `webhooks-catalog-v1.md` |
| **A3** — Contrat Data `v1.0.0` | Scoring, feedback, SLA, SemVer ; script `validate_contract.py` validant les 2 OpenAPI, les schémas JSON et 10 exemples (câblé en CI) | `docs/contracts/dev-data-v1/CONTRAT-VERITE-DEV-DATA-v1.md` |
| **A3** — Design System & Prototype | Charte `apps/web` (espacements, garde-fous marchand, RGAA, catalogue composants) ; nouvelle version du prototype, 6 écrans sans 3DS : Marque, Back-office Marchand (4 vues incl. Config Fraude/Remboursements/Litiges/Webhooks), **Back-office Admin** (Kbis/impersonation), Checkout responsive multi-marchands avec annulation, Lien/QR, Site test ByteMarket (13 vendeurs) | `docs/design/DA-byte-design-system.md` & `docs/prototype/prototype.html` |

---

## 3. Décisions techniques & contrat Dev ↔ Data

### 3.1 Décisions prises en séance

| # | Décision | Prise en compte dans la PR #53 |
| :-: | :--- | :--- |
| 1 | **PostgreSQL pour les jobs** | Table `jobs`, sans Redis ni BullMQ ([ADR-002](../architecture/adr/ADR-002-async-jobs-postgresql.md)) |
| 2 | **Retirer le 3-D Secure** | Retiré du prototype et de la machine à états ; `threeDsOutcome` vaut toujours `NOT_REQUIRED` |
| 3 | **Dissocier Byte d'une marketplace** | Byte est la plateforme de paiement ; ByteMarket (marketplace) et NovaTech Gear (vente directe) sont deux de ses marchands |
| 4 | **Mieux gérer les remboursements** | Remboursements rattachés à une capture, plafonnés par vendeur, commission restituée au prorata ([ADR-007](../architecture/adr/ADR-007-capture-anchored-refunds-and-hamilton.md)) |

### 3.2 Contrat Dev ↔ Data `v1.0.0` — 4 points de la section 0

Le contrat n'était pas sur `main` le 18/12. Ces points restent à trancher avec l'équipe Data (cible : revue commune du 04/01/2027).

| # | Point | Décision Data | Échéance |
| :-: | :--- | :--- | :--- |
| 1 | Référentiel commun (`merch_bytemarket` 13 vendeurs, `merch_novatech_gear`, centimes entiers, hashs 64 car.) vs générateur `data/` actuel (`VoltMarket`/`TicketNest`, EUR flottants, 24 car.) | ☐ Accepté ☐ Modifié : [ ] | 04/01/2027 |
| 2 | Champ `refundReason` obligatoire sur `REFUND_SETTLED` | ☐ Accepté ☐ Modifié : [ ] | 04/01/2027 |
| 3 | Latence `p99 ≤ 220 ms` (coupure client Dev `250 ms`) | ☐ Accepté ☐ Modifié : [ ] | 04/01/2027 |
| 4 | **`shipping_address_hash`** (biais entraînement / inférence : présent dans `generate_transactions.py`, absent de `POST /v1/score`) | ☐ Retiré du modèle ML ☐ Ajout `MINOR 1.1.0` | 04/01/2027 |

### 3.3 Co-signature (PR #53)
- Contrat `v1.0.0` **candidat, non cosigné** à ce jour : signature après levée des 4 points §0 et approbation de la PR #53 par chaque référent.
- ☐ Co-signature après levée des 4 points §0, validation des précisions d'architecture (`threeDsOutcome: "NOT_REQUIRED"`, retries `10s..2h`) et fusion de la PR #53 dans `main`.
- ☐ Co-signature reportée au `[date]` (motif : `[ ]`).
- Permaliens GitHub des reviews (`#pullrequestreview-...`) : `[ ]`.

---

## 4. Fonctionnalités supplémentaires (/5 pts)

| Fonctionnalité | Décision du comité |
|---|---|
| **Gestion des contestations (Disputes)** — `OPEN` / `WON` / `LOST`, impact solde, feedback Data | ☑ Validée |
| **Liens et QR codes de paiement** — encaissement sans site marchand (`POST /v1/payment-links`) | ☑ Validée |
| *Hors bonus* : 3-D Secure | ☑ Retrait décidé (section 3.1) |

Détail : `docs/comite/J3-fonctionnalites-et-planning.md`.

---

## 5. Planning des sprints

### 5.1 Planning initial

| Sprint | Dates | Objectif | Revue commune Data |
|---|---|---|---|
| **1** | 21/12 → 01/01 | Créer une transaction et payer (B1, B2, `apps/fraud-mock`, `CANCELLED`) | 04/01 *(clôture §0)* |
| **2** | 04/01 → 15/01 | Cycle complet : PSP, worker `jobs`, `SYNC_MONGO` + réconciliation, webhooks HMAC, fraude + mode dégradé, remboursements sur capture, SSE | 15/01 = **démo J4** |
| **3** *(7 j)* | 18/01 → 24/01 | Back-offices `apps/web`, `@byte/sdk` + `apps/demo-merchant`, IA B8, Disputes, Liens/QR, audit reçu, rapports Q1–Q3 | 22/01 |
| **Gel J5** | 24/01 | Gel de la version | — |
| **Rendu** | **26/01** | Dépôt des rendus | — |

### 5.2 Ajustement du 30/12/2026

Ajustement décidé par l'équipe Tech Lead après la séance. **Il remplace le planning initial.** Les dates du gel, du rendu et de la soutenance ne changent pas.

| Sprint | Dates | Objectif | Revue commune Data |
|---|---|---|---|
| **1** | 21/12 → 03/01 | Créer une transaction, page de paiement, `apps/fraud-mock` | 04/01 *(clôture §0)* |
| **2** | 04/01 → 15/01 | Parcours J4 complet : `@byte/sdk` minimal appelé depuis un panier de démonstration, PSP émulé, worker `jobs`, fraude + mode dégradé, webhook HMAC, écran transactions en temps réel (SSE), remboursement partiel | 15/01 = **démo J4** |
| **3** *(7 j)* | 18/01 → 24/01 | `SYNC_MONGO` + réconciliation, rattrapage SSE, reste des back-offices `apps/web`, `apps/demo-merchant` complet, IA B8, Liens/QR, Disputes, audit reçu, rapports Q1–Q3 | 22/01 |

**Motifs :**
- la démo J4 exige le SDK et le back-office en temps réel, prévus au Sprint 3 dans le planning initial ;
- le Sprint 1 a pris du retard : la création de transaction et la page de paiement ne sont pas encore codées au 30/12 ;
- la copie vers MongoDB n'est pas nécessaire à la démo J4, elle passe au Sprint 3.

**Si le temps manque au Sprint 3 :** réduire d'abord la portée des deux bonus et garder le tronc commun complet.

---

## 6. Décision

☑ **GO** — l'étape 2 démarre.

---

## 7. Points à suivre et plan d'action

| # | Point | Responsable | Échéance | Statut |
| :-: | :--- | :--- | :--- | :-: |
| 1 | Confirmation écrite des 4 points §0 du contrat `v1.0.0` (dont `shipping_address_hash`) et fusion de la PR #53 dans `main` | Tech Lead + Data | 04/01/2027 | ☐ |
| 2 | Alignement du générateur Data (`data/config/merchants.yaml`, `generate_transactions.py`, `data_dictionary.csv` avec `lignage`, dépendances épinglées) | Équipe Data | 04/01/2027 | ☐ |
| 3 | Fusion des livrables docs/design/architecture/contrats/CI dans `main` (PR #53), puis mise à jour et fusion de la PR #49 (`Deem50-patch-1`, API de scoring Data) ; fermeture de la branche obsolète `docs/etape1-livrables` (PR #47) | Tech Lead + Data | 04/01/2027 | ☐ |
| 4 | Ajout de `psp-emulator` et `fraud-mock` dans `docker-compose.yml` (MongoDB 7 déjà ajouté) | Tech Lead | Sprint 1–2 | ☐ |
| 5 | Le socle API (`apps/api`, `money.ts`) a démarré avant le comité : le comité en prend acte | — | — | ☐ |
| 6 | Réalisation effective de l'AIPD RGPD (scoring = profilage) avant soutenance / production | Tech Lead + Data | Avant 26/01 | ☐ |

---

## 8. Validation du compte rendu

| Rôle | Nom | Date | Validation |
|---|---|---|---|
| Référent technique Tech Lead | Ruben Kabanga Muya | 30/12/2026 | ☑ |
| Référent technique Data | Boubacar Dembele | `[ ]` | ☐ |
