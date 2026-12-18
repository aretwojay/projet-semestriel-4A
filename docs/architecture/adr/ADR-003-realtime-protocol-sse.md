# ADR-003 : Choix de Server-Sent Events (SSE) pour le Temps Réel

- **Statut :** Accepté
- **Date :** 2026-11-24

## Contexte
Le module B6 exige des mises à jour en temps réel (< 2 s) des transactions, files de validation et tableaux de bord, sur des canaux authentifiés et isolés par marchand/vendeur, avec reconnexion automatique, rattrapage des événements manqués et optimisation réseau mesurée.

## Options Évaluées
1. **WebSocket (Socket.io)** : Bidirectionnel mais plus lourd (handshake spécifique, protocole propriétaire Socket.io, surcoût framing et gestion proxy).
2. **Long Polling HTTP** : Génère des requêtes répétées inutiles, contraire aux exigences d'optimisation réseau.
3. **Server-Sent Events (SSE) sur HTTP/1.1–HTTP/2 avec `Last-Event-ID`** : Flux unidirectionnel serveur → navigateur idéal pour les notifications et tableaux de bord, reconnexion automatique native du navigateur (`EventSource`), support natif du rattrapage via l'en-tête `Last-Event-ID`, compatible compression gzip/brotli.

## Décision
Retenir **Server-Sent Events (SSE)** sur `/v1/events/stream`, adossé au Pub/Sub Redis et au rattrapage depuis MongoDB `event_journal` via `Last-Event-ID`.

## Conséquences
- **Positives :** Aucune interrogation répétée inutile, payloads compacts regroupés par fenêtre de 100 ms lors des rafales, isolation stricte par `merchantId` / `sellerId` dès l'authentification du flux.
- **Négatives :** Unidirectionnel (les actions utilisateur comme valider une fraude passent par des appels REST standards `POST`, ce qui est souhaitable pour la sécurité et l'idempotence).
