# ADR-008 : Topologie Monorepo (5 Modules) & Sélection des 2 Bonus (/5 pts)

- **Statut :** Accepté (2 bonus validés au comité J3 du 18/12/2026)
- **Date :** 2026-12-21 *(mis à jour le 2026-12-29)*

## Contexte
Le sujet encourage une architecture en services découplés et « 2 ou 3 fonctionnalités supplémentaires justifiées et abouties plutôt que six ébauches » (p. 10). Un trop grand nombre de dépôts ou de paquets UI ralentit une équipe étudiante sur un calendrier court (gel le 24/01/2027).

## Options Évaluées
1. **7+ applications séparées (`apps/checkout`, `apps/backoffice`, `packages/ui`, Storybook externe, `apps/workers`) + 3 bonus (`3-D Secure`, `Liens/QR`, `Observabilité`)** : coût d'outillage élevé ; 3-D Secure ajoute un état bloquant lourd côté Data ; l'observabilité partielle (logs pino seuls sans traces distribuées OTel) est déjà attendue pour le suivi qualité/perf.
2. **Monorepo sobre (5 modules + `apps/fraud-mock`) + 2 bonus à forte valeur métier (`Gestion des contestations` + `Liens & QR codes de paiement`)** : un seul front React/Tailwind (`apps/web`) regroupant les espaces par routes, un SDK serveur pur (`packages/sdk`), et deux bonus alignés sur le contrat Data `v1.0.0` (candidat, non cosigné).

## Décision
Retenir l'option 2 :
- **Modules :** `apps/api` (REST + Worker `jobs` + SSE + IA B8), `apps/psp-emulator`, `apps/fraud-mock`, `apps/web` (`/checkout/:token`, `/merchant/*`, `/admin/*`, `/seller/*` avec Design System Tailwind documenté et Storybook léger), `apps/demo-merchant`, `packages/sdk` (`@byte/sdk` Node.js pur sans DOM).
- **2 bonus retenus (/5 pts) :**
  1. **Gestion des contestations (Disputes)** — cycle `OPEN` / `WON` / `LOST`, pièces justificatives simulées, impact solde, déjà supporté par `POST /v1/feedback` (`DISPUTE_OPENED` / `DISPUTE_RESOLVED`) dans le contrat Data `v1.0.0`.
  2. **Liens & QR codes de paiement** — encaissement sans site web (salon, vente directe, SAV NovaTech Gear), autonome sur `POST /v1/payment-links` et `/checkout/:token`.

## Conséquences
- **Positives :** moins de duplication de configuration Tailwind/TS, démonstration fluide de 2 bonus complets et cohérents avec le contrat Data, périmètre tenable avant le gel du 24/01/2027.
- **Négatives :** le build Vite d'`apps/web` doit découper les chunks (`lazy` par route) afin de maintenir le budget initial de la page Checkout sous `180 Ko` gzippé.
