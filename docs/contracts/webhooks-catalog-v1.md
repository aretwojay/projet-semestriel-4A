# Byte (`byte`) — Catalogue des Événements Webhooks (`v1.0.0`)

## 1. Format de Signature & Sécurité Anti-Rejeu

Chaque requête HTTP `POST` envoyée vers l'`webhookUrl` du marchand inclut :
- `X-Byte-Signature: t=<unix_seconds>,v1=<hex_hmac_sha256>`
- `X-Byte-Event-Id: <eventId>`
- `X-Correlation-Id: <correlationId>`

La signature `v1` est calculée par :
```text
HMAC-SHA256(merchantWebhookSecret, `${t}.${rawJsonBody}`)
```
Le récepteur (via `@byte/sdk`) vérifie la signature en temps constant et rejette tout horodatage hors d'une tolérance de **300 secondes**.

## 2. Politique de Nouvelles Tentatives & Rejeu Manuel

- **Retries automatiques :** Backoff exponentiel sur 6 tentatives (`10s`, `30s`, `2m`, `10m`, `30m`, `2h`) via le worker BullMQ.
- **Journal & Rejeu :** Chaque tentative (code HTTP, latence, statut) est consignée dans MongoDB `webhook_delivery_logs` ; tout événement en échec peut être rejoué manuellement depuis le back-office marchand.

## 3. Événements Émis

| Événement | Déclencheur | Extrait `data` |
| :--- | :--- | :--- |
| `payment.succeeded` | Capture confirmée par l'émulateur PSP | `{ transactionId, orderRef, amountCents, currency, sellers[] }` |
| `payment.refused` | Refus moteur fraude, refus manuel ou échec bancaire PSP | `{ transactionId, orderRef, reasonCode, fraudScore }` |
| `payment.three_ds_required` | Score dans la bande 3-D Secure adaptative | `{ transactionId, orderRef, challengeUrl, fraudScore }` |
| `payment.review_required` | Score/règle par donnée ou mode dégradé vers file manuelle | `{ transactionId, orderRef, degradedMode, featureScores }` |
| `refund.succeeded` | Remboursement partiel ou total confirmé par le PSP | `{ transactionId, operationId, refundCents, isFullRefund, sellerReversals[] }` |
| `payment_link.paid` | Paiement finalisé via un lien ou QR code | `{ paymentLinkId, transactionId, amountCents, currency }` |

## 4. Règles de Versionnement & Demande de Changement

- Versionnement sémantique `v1.x.y` (ajout de champ optionnel = `MINOR` rétrocompatible ; suppression/renommage = `MAJOR` avec préavis et support parallèle v1/v2).
- Toute modification impactant l'équipe Data passe par une demande de changement versionnée co-signée par le référent technique Tech Lead et le référent Data.
