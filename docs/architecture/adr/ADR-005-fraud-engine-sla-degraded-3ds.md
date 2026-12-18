# ADR-005 : Appel Synchrone au Moteur de Fraude Data, Budget < 300 ms, Challenge 3-D Secure et Mode Dégradé

- **Statut :** Accepté
- **Date :** 2026-11-24

## Contexte
À chaque paiement, la plateforme Byte doit interroger le moteur de fraude de l'équipe Data avant l'envoi au PSP, respecter un budget `p95 < 300 ms`, appliquer les règles paramétrées par le marchand (dont 3-D Secure) et continuer de fonctionner si le moteur Data est lent ou indisponible.

## Décision
1. **Appel HTTP synchrone** `POST /v1/score` avec `AbortController` à **`250 ms`**. Le moteur Data s'engage sur `p95 ≤ 150 ms` et `p99 ≤ 220 ms` (contrat Dev ↔ Data `v1.0.0`, section 5), soit une marge de 30 ms au-dessus de son p99 avant la coupure. La décision de bout en bout, règles locales comprises, reste sous `p95 < 300 ms`.
2. **Bande adaptative 3-D Secure :** Score `<= autoAcceptMaxScore` → `ACCEPT` ; bande intermédiaire `<= challenge3dsMaxScore` → `CHALLENGE_3DS` ; dépassement d'un seuil par donnée (`country`, `seller_risk`, etc.) ou bande haute → `MANUAL_REVIEW` ; score `>= autoRefuseMinScore` → `REFUSE`.
3. **Mode dégradé :** En cas de timeout (> 250 ms), erreur HTTP 5xx ou payload non conforme au contrat Zod, bascule immédiate sur `policy.degradedFallbackDecision` (`MANUAL_REVIEW` par défaut) avec marqueur `degradedMode: true` journalisé et visible dans le back-office.
4. **Autonomie Dev :** Un bouchon `apps/fraud-mock` conforme au contrat permet aux équipes Dev de développer et tester sans dépendance bloquante sur l'équipe Data.

## Conséquences
- **Positives :** Checkout réactif garanti, aucune indisponibilité en cascade si le service ML Data redémarre.
- **Négatives :** En mode dégradé `MANUAL_REVIEW`, les analystes marchands peuvent recevoir un afflux temporaire de dossiers à valider.
