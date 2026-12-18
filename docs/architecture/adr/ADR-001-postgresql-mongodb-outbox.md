# ADR-001 : Répartition PostgreSQL / MongoDB et Copie Intelligente par Outbox Transactionnelle

- **Statut :** Accepté
- **Date :** 2026-11-24

## Contexte
Le cahier des charges impose PostgreSQL comme source de vérité financière et MongoDB pour le journal d'événements, les historiques de statuts, les journaux de webhooks et les vues de lecture des tableaux de bord, avec une copie automatisée fiable et réconciliable.

## Options Évaluées
1. **Double écriture applicative synchrone (`PG` puis `Mongo`)** : Rejetée car une panne réseau entre les deux écritures provoque une désynchronisation silencieuse (pas de transaction distribuée 2PC).
2. **CDC Debezium sur WAL PostgreSQL** : Efficace mais lourd opérationnellement (JVM + Kafka Connect) au regard de l'objectif de sobriété Docker.
3. **Transactional Outbox dans PostgreSQL + Worker BullMQ** : Écriture métier et insertion de l'événement dans la même transaction ACID PostgreSQL, relayée par un worker Node.js léger et idempotent vers MongoDB.

## Décision
Retenir l'option 3 (**Transactional Outbox + Worker BullMQ**) avec numéro de séquence par agrégat et tâche de réconciliation horaire PG vs MongoDB.

## Conséquences
- **Positives :** Zéro perte d'événement, pile 100 % Node.js/Redis sobre, ordre garanti par `aggregateId`, idempotence prouvable sur `eventId`.
- **Négatives :** Cohérence éventuelle de quelques centaines de millisecondes (`p95 < 500 ms`) sur les vues de lecture MongoDB, compensée par le retour synchrone API sur les créations.
