# ADR-002 : Choix de Redis + BullMQ pour les Files de Messages Asynchrones

- **Statut :** Accepté
- **Date :** 2026-11-24

## Contexte
Les traitements asynchrones couvrent l'envoi vers l'émulateur PSP, la réception des notifications, la livraison des webhooks avec retries exponentiels, le relais Outbox et les tâches planifiées (taux FX quotidiens, réconciliation).

## Options Évaluées
1. **RabbitMQ (AMQP)** : Robuste pour le routage complexe, mais consommation mémoire plus élevée et absence de stockage natif clé-valeur pour le rate limiting et le Pub/Sub SSE léger.
2. **Redis Streams nu** : Très rapide mais nécessite de réimplémenter retries exponentiels, dead-letter queues, jobs cron et verrouillages.
3. **Redis 7 + BullMQ** : Files typées avec retries backoff exponentiel natifs, jobs répétables (cron), dead-letter, observabilité simple et réutilisation de la même instance Redis pour le rate limiting et le Pub/Sub SSE.

## Décision
Retenir **Redis 7 + BullMQ**.

## Conséquences
- **Positives :** Empreinte mémoire sobre dans Docker Compose (un seul conteneur `redis:7-alpine` avec persistance AOF), retries webhooks natifs, API TypeScript homogène.
- **Négatives :** Redis reste un nœud critique ; atténué par `appendonly yes` et le fait que les données durables restent dans PostgreSQL (`outbox_events`).
