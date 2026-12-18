# ADR-004 : Stratégie d'Idempotence de Bout en Bout

- **Statut :** Accepté
- **Date :** 2026-11-24

## Contexte
Aucune opération financière (création de transaction, capture, remboursement, relais Outbox, webhook) ne doit être perdue ni dupliquée en cas de double-clic, de retry réseau ou de redémarrage d'un worker.

## Décision
Mettre en place une chaîne d'idempotence à 4 niveaux :
1. **API Publique :** En-tête `Idempotency-Key` obligatoire sur `POST /v1/transactions` et `POST /v1/transactions/{id}/refunds`, garanti par contrainte `UNIQUE(merchant_id, idempotency_key)` dans PostgreSQL (renvoie la réponse mémorisée si payload identique, HTTP `409 Conflict` si payload différent).
2. **Machine à états :** Événements de règlement déjà appliqués traités en no-op idempotent (`idempotentNoOp: true`).
3. **Workers & Outbox :** Clé déterministe `computeMongoDeduplicationKey()` et `jobId` BullMQ égal à `eventId`.
4. **Webhooks :** Identifiant `eventId` stable inclus dans chaque livraison permettant au site marchand de dédupliquer les rejeux.

## Conséquences
- **Positives :** Zéro double débit ou double remboursement même sous panne partielle.
- **Négatives :** Nécessite une purge périodique des clés d'idempotence API anciennes (> 30 jours) dans une tâche planifiée.
