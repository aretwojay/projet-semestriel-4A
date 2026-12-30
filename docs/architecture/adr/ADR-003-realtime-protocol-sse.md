# ADR-003 : Protocole Temps Réel — Server-Sent Events (SSE)

- **Statut :** Accepté
- **Date :** 2026-12-21 *(mis à jour le 2026-12-29)*

## Contexte
Le module B6 impose la mise à jour en temps réel (< 2 s) des transactions, files de validation et tableaux de bord, sur des canaux authentifiés et isolés par marchand/vendeur, avec reconnexion automatique, rattrapage des événements manqués et optimisation réseau mesurée.

## Options Évaluées
1. **WebSocket natif (`ws`)** : bidirectionnel et faible latence, mais exige un protocole de reconnexion, un heartbeat applicatif, le rattrapage manuel d'événements et une gestion d'upgrade HTTP au niveau des proxies alors que le navigateur n'envoie aucun flux continu vers Byte.
2. **Socket.io** : ajoute reconnexion et rooms, mais introduit un protocole propriétaire et un surcoût de framing/bundle client inutile pour un flux unidirectionnel.
3. **Long Polling HTTP** : génère des requêtes HTTP répétées et consomme inutilement bande passante et connexions, contraire aux objectifs de sobriété réseau.
4. **Server-Sent Events (SSE) sur HTTP/2 avec `Last-Event-ID`** : standard natif navigateur (`EventSource`), unidirectionnel Serveur → Client parfaitement adapté à la supervision, reconnexion automatique et rattrapage via `Last-Event-ID`, compression gzip/brotli native.

## Décision
Retenir **Server-Sent Events (SSE)** sur `/v1/events/stream`, alimenté par le pont PostgreSQL `LISTEN byte_sse` (worker → API) et le rattrapage depuis MongoDB `payment_events`.

- **Authentification `EventSource` (contourne l'absence d'en-tête `Authorization` natif) :**
  - *Back-office :* émission d'un **ticket SSE éphémère à usage unique** (TTL 30 s) via endpoint REST authentifié par JWT (ou cookie `HttpOnly; SameSite=Strict` scoping `merchantId` / `sellerId`).
  - *Checkout (`/checkout/:token`) :* authentifié par le `token` de session signé de la transaction.
- **Limites HTTP/1.1 :** HTTP/2 activé derrière le reverse-proxy en démonstration (multiplexage illimité vs plafond 6 connexions par origine en HTTP/1.1) et regroupement des rafales sur fenêtre de `100 ms` (payload `< 2 Ko`).

## Conséquences
- **Positives :** aucune interrogation répétée inutile, code serveur minimal, isolation vérifiable par marchand/vendeur, compatibilité proxy et compression standard.
- **Négatives :** unidirectionnel (les décisions analystes, remboursements et annulations passent par des appels REST `POST` standards idempotents — ce qui est préférable pour la sécurité et la traçabilité).
