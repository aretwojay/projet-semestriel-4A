# ADR-004 : Stratégie d'Idempotence de Bout en Bout

- **Statut :** Accepté
- **Date :** 2026-12-21 *(mis à jour le 2026-12-29)*

## Contexte
Aucune opération financière (création de transaction, capture PSP, remboursement partiel/total, lien de paiement, projection MongoDB, webhook ou feedback Data) ne doit être perdue ni dupliquée lors d'un double-clic, d'un retry réseau ou d'un crash worker.

## Options Évaluées
1. **Déduplication côté client uniquement** : rejetée (ne protège pas contre les timeouts réseau, rejeux serveur ni double-soumission API).
2. **Cache d'idempotence en mémoire / Redis sans contrainte SQL** : rejetée (risque de perte lors d'un redémarrage et non-atomique avec les écritures financières).
3. **Chaîne d'idempotence à 4 niveaux adossée à PostgreSQL (`idempotency_keys`) et MongoDB** : atomicité garantie avec les tables financières et zéro infrastructure additionnelle.

## Décision
Mettre en œuvre l'option 3 à 4 niveaux :
1. **API Publique :** en-tête `Idempotency-Key` obligatoire sur `POST /v1/transactions`, `POST /v1/captures/{captureId}/refunds` et `POST /v1/payment-links`. Persistance dans `idempotency_keys` (`PK (merchant_id, key)`, `request_hash` SHA-256) : même clé + même hash → réponse mémorisée ; même clé + hash différent → HTTP `409 Conflict`.
2. **Machine à états & PSP :**
   - toute transition est conditionnelle : `UPDATE transactions SET status = <suivant> WHERE id = $1 AND status = <attendu>`. Zéro ligne modifiée signifie qu'une autre requête a déjà fait avancer la transaction : l'appel s'arrête là, sans créer de capture ni de job (HTTP `409 invalid-transaction-state`) ;
   - l'index unique partiel sur `captures (transaction_id) WHERE status IN ('PENDING','SUCCEEDED')` garantit en base qu'une seule capture peut être envoyée au PSP ;
   - chaque appel au PSP porte `Idempotency-Key` = identifiant de la capture ou du remboursement. Si un worker plante après l'envoi, le job repris après 60 s renvoie la même clé et le PSP répond avec l'opération existante, sans second débit ;
   - les callbacks portent un `psp_ref` unique et ne s'appliquent qu'à une opération encore `PENDING` : un callback rejoué est un *no-op*.
3. **Workers & MongoDB :** `eventId` unique dans `payment_events` (index unique) + `sequenceNumber` monotone par transaction, qui protège la projection de chaque transaction dans `dashboard_views` (les agrégats journaliers en sont recalculés) ; `feedbackId` unique côté Data (`POST /v1/feedback`).
4. **Webhooks sortants :** en-tête `X-Byte-Event-Id` stable permettant au backend marchand (via `@byte/sdk`) de dédupliquer les rejeux automatiques ou manuels.

## Conséquences
- **Positives :** ni double débit ni double remboursement en cas de double soumission, de panne partielle ou de retry, tant que le PSP respecte `Idempotency-Key` (exigence portée par `apps/psp-emulator` et à couvrir par un test de concurrence au Sprint 2).
- **Négatives :** purge quotidienne requise sur `idempotency_keys` (> 30 jours) pour maîtriser le volume PostgreSQL.
