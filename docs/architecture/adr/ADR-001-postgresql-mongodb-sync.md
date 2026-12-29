# ADR-001 : Répartition PostgreSQL / MongoDB et Copie Intelligente via `SYNC_MONGO`

- **Statut :** Accepté (aligné J3)
- **Date :** 2026-12-21 *(mis à jour le 2026-12-29)*

## Contexte
Le cahier des charges impose PostgreSQL comme source de vérité financière et MongoDB pour le journal d'événements, les historiques de statuts, les journaux de webhooks et les vues de lecture des tableaux de bord, avec une copie automatisée, fiable, ordonnée, tolérante aux pannes et contrôlée par réconciliation.

## Options Évaluées
1. **Double écriture applicative synchrone (`PG` puis `Mongo`)** : rejetée car une panne réseau entre les deux bases crée une divergence silencieuse (absence de transaction distribuée 2PC).
2. **CDC Debezium sur WAL PostgreSQL** : très robuste, mais lourd en ressources (JVM + Kafka Connect) et disproportionné face à l'objectif de sobriété Docker.
3. **Outbox transactionnelle via table PostgreSQL `jobs` (`type = SYNC_MONGO`) + `LISTEN/NOTIFY` + réconciliation horaire** : l'écriture métier et le job `SYNC_MONGO` (avec `sequence_number`) partagent la même transaction ACID PostgreSQL ; le worker effectue un `upsert` idempotent vers MongoDB.

## Décision
Retenir l'option 3 : **PostgreSQL** (`14` tables, source de vérité financière) et **MongoDB** (`4` collections : `payment_events`, `webhook_deliveries`, `dashboard_views`, `audit_logs`), reliés de façon strictement unidirectionnelle par `SYNC_MONGO`, avec garde d'ordre `sequenceNumber` sur la projection de chaque transaction, agrégats journaliers recalculés depuis ces projections, reprise sur `locked_at` (60 s) et tâche de réconciliation horaire `RECONCILE_MONGO`.

## Conséquences
- **Positives :** zéro perte d'événement, pile sobre sans Kafka/JVM, aucune PII en clair dans MongoDB (`buyer_contacts` reste exclusivement dans PostgreSQL), cohérence mesurée (`p95 < 500 ms`).
- **Négatives :** cohérence éventuelle courte sur les tableaux de bord (compensée par la lecture directe PostgreSQL sur les opérations financières critiques et les réponses synchrones de création).
