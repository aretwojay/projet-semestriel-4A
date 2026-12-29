# ADR-005 : Appel Synchrone au Moteur de Fraude Data, Budget < 300 ms et Mode Dégradé

- **Statut :** Accepté (sans 3-D Secure)
- **Date :** 2026-12-21 *(mis à jour le 2026-12-29)*

## Contexte
À chaque paiement, Byte doit interroger le moteur de fraude de l'équipe Data avant l'envoi au PSP, respecter un budget de décision de bout en bout **`p95 < 300 ms`**, appliquer les règles paramétrées par chaque marchand, et rester disponible même si le moteur Data ralentit ou tombe. L'architecture retenue retire 3-D Secure afin de garder un cycle fiable et sobre.

## Options Évaluées
1. **Appel asynchrone post-capture** : ne bloque jamais le checkout, mais interdit d'arrêter une fraude avérée avant l'envoi bancaire PSP (contraire au sujet B4).
2. **Appel synchrone sans timeout strict (blocage jusqu'à réponse)** : expose l'intégralité du checkout à une panne en cascade si le service ML Data redémarre.
3. **Appel HTTP synchrone `POST /v1/score` avec coupure `250 ms` (`AbortController`) + mode dégradé paramétrable + bouchon `apps/fraud-mock`** : respecte le contrat `v1.0.0` et garantit la réactivité acheteur.

## Décision
Retenir l'option 3 :
1. **SLA & coupure :** moteur Data `p95 ≤ 150 ms`, `p99 ≤ 220 ms` (@ 50 req/s) ; coupure Dev à **`250 ms`** (30 ms de marge réseau) ; décision de bout en bout `p95 < 300 ms`.
2. **Règle de décision (exclusivité Byte, sans 3-D Secure) :**
   - `allowlist` → `ACCEPT` ; `blocklist` → `REFUSE`.
   - `globalScore >= autoRefuseMinScore` (ex. `85`) → `REFUSE`.
   - Tout `featureScores[k] >= perFeatureReviewThresholds[k]` (ex. `country >= 75` ou `seller_risk >= 80`) → `MANUAL_REVIEW`.
   - `globalScore <= autoAcceptMaxScore` (ex. `30`) → `ACCEPT`.
   - Zone intermédiaire (`31..84`) → **`MANUAL_REVIEW`** (pas de challenge 3DS ; Byte transmet systématiquement `threeDsOutcome: "NOT_REQUIRED"` dans `POST /v1/feedback` pour rester compatible avec le contrat `v1.0.0`).
3. **Mode dégradé :** timeout `> 250 ms`, HTTP `5xx` ou réponse invalide → application immédiate de `merchant.fraud_policy.degradedFallbackDecision` (`MANUAL_REVIEW` par défaut), marquage `degraded_mode = true` visible dans le back-office et `scoringId: null` transmis dans `/v1/feedback`.
4. **Autonomie Dev :** `apps/fraud-mock` implémente exactement `fraud-engine-contract-v1.0.0.yaml` pour les tests CI, démos et développements indépendants de Data.

## Conséquences
- **Positives :** zéro débit avant évaluation fraude, aucune erreur propagée à l'acheteur en cas de panne Data, cycle de vie simplifié (10 états sans `FRAUD_CHALLENGE_3DS`).
- **Négatives :** en mode dégradé `MANUAL_REVIEW` ou pour les scores moyens, le volume de validation manuelle augmente temporairement (atténué par les seuils paramétrables par marchand).
