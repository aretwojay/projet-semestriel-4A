# ADR-002 : Traitements Asynchrones via Table PostgreSQL `jobs` (`SKIP LOCKED` + `LISTEN/NOTIFY`)

- **Statut :** Proposé pour validation au comité J3
- **Date :** 2026-12-21 *(mis à jour le 2026-12-29)*

## Contexte
Les traitements asynchrones de Byte couvrent l'envoi à l'émulateur PSP (`PSP_SEND`), la copie PG → MongoDB (`SYNC_MONGO`), la livraison de webhooks signés avec backoff exponentiel (`WEBHOOK_SEND`), la rétroaction fraude (`FRAUD_FEEDBACK`) et la réconciliation horaire (`RECONCILE_MONGO`). Le cahier des charges (p. 7 et p. 11) demande une file de messages justifiée par un ADR (ex. RabbitMQ, BullMQ, Redis Streams).

## Options Évaluées
1. **RabbitMQ (AMQP)** : puissant pour le routage complexe, mais empreinte mémoire et configuration supérieures pour 5 types de tâches simples, et ne supprime pas le besoin d'une outbox transactionnelle dans PostgreSQL.
2. **Redis 7 + BullMQ** : retries exponentiels, DLQ et Pub/Sub natifs dans un conteneur léger (`redis:7-alpine`), mais ajoute un 3e moteur de stockage à maintenir, superviser et synchroniser avec les transactions PostgreSQL (risque de message perdu entre le commit SQL et le `queue.add()` sans relay outbox).
3. **File transactionnelle dans PostgreSQL (`jobs` + `FOR UPDATE SKIP LOCKED` + `LISTEN/NOTIFY` + fallback `setTimeout` 500 ms)** : déjà utilisée en production par des piles sobres (pattern Graphile Worker / PgBoss). Insertion du job dans la **même transaction SQL** que la donnée métier, zéro infrastructure supplémentaire, verrouillage atomique sans doublon et visibilité crash (`locked_at` 60 s).

## Décision
Retenir l'option 3 (**PostgreSQL `jobs` + `LISTEN/NOTIFY`**) pour sa sobriété opérationnelle et son atomicité transactionnelle stricte. Un backoff exponentiel sur 6 tentatives (`10s`, `30s`, `2m`, `10m`, `30m`, `2h`) puis statut `FAILED` rejouable en un clic couvrent les besoins de résilience.

> **Point de validation J3 & plan de bascule :** si l'équipe pédagogique exige explicitement un broker externe distinct de PostgreSQL au titre de l'exigence *« file de messages »* (p. 11), le contrat d'interface du worker est abstrait derrière une interface `JobQueue` permettant d'activer **Redis 7 + BullMQ** en Sprint 1 sans modifier la logique métier ni les schémas OpenAPI.

## Conséquences
- **Positives :** zéro conteneur Redis à opérer, cohérence atomique garantie (impossible d'avoir un paiement sans son job), réveil quasi instantané (< 100 ms) via `LISTEN/NOTIFY`, coût mémoire nul en plus de PostgreSQL.
- **Négatives :** charge SQL additionnelle modérée à très grand volume (non critique à 37 000 tx/mois ≈ 0,014 tx/s moyen, index partiel `idx_jobs_runnable`), et nécessite la purge régulière des jobs `DONE` (> 30 j).
