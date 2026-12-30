# Byte — Plateforme de paiement en ligne (Projet Transverse 4A)

**Byte (`byte`)** est une plateforme de paiement en ligne (modèle Stripe / Stripe Connect, **et non une marketplace**), conçue par l'équipe 4A Tech Lead en collaboration avec l'équipe 4A Data (Risque & Fraude) sur l'**Angle B — La Marketplace**.

- **Architecture retenue :** PostgreSQL 16 (vérité financière + file asynchrone `jobs` via `LISTEN/NOTIFY` & `SKIP LOCKED`), MongoDB 7 (4 collections de lecture/logs/audit), SSE temps réel, sans Redis/BullMQ ni 3-D Secure.
- **2 fonctionnalités supplémentaires (/5 pts) :** **Gestion des contestations (Disputes)** et **Liens & QR codes de paiement**.
- **2 marchands de référence :** **ByteMarket** (marketplace, 13 vendeurs, `129 €`, `12 000 tx/mois`) et **NovaTech Gear** (vente directe high-tech, multi-devises, `89 €`, `25 000 tx/mois`).

---

## Prérequis

- **Node.js `>= 24.0.0`** (requis par `@testcontainers/postgresql` v12 et la CI)
- **Docker & Docker Compose** (PostgreSQL 16, MongoDB 7, tests d'intégration Testcontainers)
- **Python `>= 3.10`** (validation des contrats `validate_contract.py` et tests du générateur Data)

---

## Démarrage en une commande

```bash
cp .env.example .env
docker compose up --build
```

Services démarrés :
- `postgres` (`postgres:16-alpine`) : port `5432`, accessible depuis cette machine uniquement
- `mongo` (`mongo:7`, authentification activée) : port `27017`, accessible depuis cette machine uniquement
- `api` (`@byte/api`, image multi-étapes non-root `node:24-alpine`) : port `4000` (`GET http://localhost:4000/health`)

> **Volume MongoDB créé avant l'activation de l'authentification :** l'utilisateur n'est créé que sur un volume vide. Supprimez l'ancien (`docker compose down`, puis `docker volume rm projet-semestriel-4a_byte_mongo_data`) ; ses données sont perdues.

> Les conteneurs `psp-emulator` et `fraud-mock` sont intégrés aux Sprints 1–2 (voir `docker-compose.yml`).

---

## Commandes de développement & validation

```bash
# Installer les dépendances JS/TS (workspaces)
npm ci

# Vérification TypeScript stricte + build API
npm run typecheck
npm run build --workspace=@byte/api

# Tests API (unitaires TDD money.ts + fondation PostgreSQL Testcontainers)
npm test --workspace=@byte/api

# Prototype : recompiler le CSS intégré après avoir changé des classes Tailwind
node docs/prototype/build-css.mjs

# Validation des contrats Dev <-> Data v1.0.0 et OpenAPI publique v1
pip install pyyaml jsonschema openapi-spec-validator
python3 docs/contracts/tools/validate_contract.py docs/contracts

# Tests du générateur Data (périmètre équipe Data)
pip install -r data/requirements.txt pytest
pytest data/tests
```

---

## Structure du dépôt

```text
projet-semestriel-4A/
├── apps/
│   └── api/              # Express/TS, migrations PG, config Zod, RFC 9457, money.ts (BigInt/Hamilton)
├── data/                 # Périmètre équipe Data (générateur synthétique, dictionnaire, tests)
├── docs/
│   ├── architecture/     # Dossier complet J1/A1/A2 (00 à 04) + 8 ADR autonomes (adr/)
│   ├── contracts/        # OpenAPI publique v1, Contrat Dev<->Data v1.0.0, Catalogue webhooks
│   ├── design/           # Direction artistique, tokens Tailwind & maquettes de marque
│   ├── prototype/        # Prototype interactif J3 (prototype.html — 6 écrans)
│   └── comite/           # Gouvernance, planning des sprints et compte rendu J3
├── .github/workflows/    # CI GitHub Actions (typecheck, build, tests, contrats, tests Data)
└── docker-compose.yml    # Orchestration locale PostgreSQL + MongoDB + API
```

---

## Documentation de référence

- **Cadrage J1 & Spécifications A1 :** [docs/architecture/00-cadrage-et-specifications-a1.md](docs/architecture/00-cadrage-et-specifications-a1.md)
- **Dossier d'architecture A2 :** [docs/architecture/README.md](docs/architecture/README.md) (C4 L1/L2, MCD/MLD, copie PG → MongoDB, STRIDE/RGPD, budgets de performance, 8 ADR)
- **Contrats d'interface A3 :** [docs/contracts/openapi-public-v1.yaml](docs/contracts/openapi-public-v1.yaml) · [docs/contracts/dev-data-v1/CONTRAT-VERITE-DEV-DATA-v1.md](docs/contracts/dev-data-v1/CONTRAT-VERITE-DEV-DATA-v1.md) · [docs/contracts/webhooks-catalog-v1.md](docs/contracts/webhooks-catalog-v1.md)
- **Design System & Prototype :** [docs/design/DA-byte-design-system.md](docs/design/DA-byte-design-system.md) · [docs/prototype/prototype.html](docs/prototype/prototype.html)
- **Gouvernance J3 :** [docs/comite/J3-compte-rendu-comite.md](docs/comite/J3-compte-rendu-comite.md) · [docs/comite/J3-fonctionnalites-et-planning.md](docs/comite/J3-fonctionnalites-et-planning.md)

---

## Workflow Git

- Branche principale `main` protégée : toute modification passe par une **Pull Request** relue.
- Nommage des branches : `feat/...`, `fix/...`, `docs/...`, `chore/...`, `perf/PERF-xx-description`.
- Commits conventionnels : `feat(api): ...`, `test(api): ...` (TDD : le commit de test précède le code sur le cœur métier), `docs(contracts): ...`, `perf(PERF-xx): ...`.
- **Règle d'or sécurité :** aucun secret ni fichier `.env` dans Git ; cartes de test Luhn uniquement ; aucune lecture/écriture directe dans les bases de l'équipe Data.
