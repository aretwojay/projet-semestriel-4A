# Byte (`byte`) — Catalogue des Événements Webhooks (`v1.0.0`)

## 1. Format de Signature, Anti-Rejeu & Rotation

Chaque requête HTTP `POST` envoyée vers l'`webhookUrl` du marchand inclut les en-têtes :
- `Content-Type: application/json`
- `X-Byte-Signature: t=<unix_seconds>,v1=<hex_hmac_sha256>`
- `X-Byte-Event-Id: <eventId>` *(clé de déduplication côté récepteur)*
- `X-Correlation-Id: <correlationId>`

Calcul de la signature :
```text
HMAC-SHA256(merchantWebhookSecret, `${t}.${rawJsonBody}`)
```
- Vérification en **temps constant** (`crypto.timingSafeEqual`, exposée par `@byte/sdk`).
- **Anti-rejeu :** tout horodatage hors d'une tolérance de **300 secondes** est rejeté.
- **Rotation de secret :** lors d'une rotation dans le back-office, Byte peut émettre temporairement deux signatures `v1=` (ancienne + nouvelle clé) pendant 24 h afin de permettre une bascule sans coupure côté marchand.

---

## 2. Enveloppe JSON Commune

```json
{
  "eventId": "evt_01JBYT48292_004",
  "type": "payment.succeeded",
  "apiVersion": "1.0.0",
  "createdAt": "2026-12-18T14:02:11.240Z",
  "correlationId": "corr_01JBYT48292",
  "data": {}
}
```

| Champ | Type | Rôle |
| :--- | :--- | :--- |
| `eventId` | `string` | Identifiant unique et stable lors des retries/rejeux (déduplication consommateur). |
| `type` | `string` | Nom de l'événement (voir catalogue §4). |
| `apiVersion` | `string` | Version SemVer du schéma (`1.0.0`). |
| `createdAt` | `string` | Horodatage UTC ISO-8601. |
| `correlationId` | `string` | Identifiant de corrélation bout en bout. |
| `data` | `object` | Charge utile spécifique à l'événement (zéro PAN/CVV ni e-mail en clair). |

---

## 3. Livraison, Nouvelles Tentatives, DLQ & Rejeu Manuel

- **Timeout par tentative :** **`5 secondes`** ; tout statut HTTP **`2xx`** marque la livraison `DELIVERED`.
- **Retries automatiques :** backoff exponentiel sur **6 tentatives** (`10s`, `30s`, `2m`, `10m`, `30m`, `2h`) via le worker Node.js sur la table PostgreSQL `jobs` (`type = WEBHOOK_SEND`, `LISTEN/NOTIFY` + fallback `500 ms`).
- **Échec définitif (DLQ) & rejeu :** après 6 échecs consécutifs, le job passe à `FAILED` (alerte visible dans le back-office marchand). Chaque tentative (code HTTP, latence, statut) est consignée dans MongoDB `webhook_deliveries` (TTL 90 jours) et peut être **rejouée manuellement en un clic** en conservant le même `X-Byte-Event-Id`.

---

## 4. Catalogue des Événements Émis (9 événements)

| Événement | Déclencheur | Champs principaux de `data` |
| :--- | :--- | :--- |
| `payment.succeeded` | Capture confirmée par l'émulateur PSP | `transactionId`, `captureId`, `orderRef`, `amountCents`, `currency`, `settlementAmountCents`, `settlementCurrency`, `sellers[]` |
| `payment.refused` | Refus moteur fraude, refus manuel ou échec bancaire PSP | `transactionId`, `orderRef`, `reasonCode`, `failureOrigin` (`FRAUD\|MANUAL\|PSP`), `fraudScore` |
| `payment.review_required` | Score/règle par donnée ou mode dégradé vers file manuelle | `transactionId`, `orderRef`, `degradedMode`, `globalScore`, `featureScores` |
| `payment.expired` | Expiration de la session de paiement sans confirmation | `transactionId`, `orderRef`, `expiredAt` |
| `refund.succeeded` | Remboursement partiel ou total confirmé par le PSP | `transactionId`, `captureId`, `operationId`, `refundCents`, `cumulativeRefundedCents`, `isFullRefund`, `reason`, `sellerReversals[]` |
| `refund.failed` | Refus ou timeout PSP lors d'un remboursement | `transactionId`, `captureId`, `operationId`, `refundCents`, `reasonCode` |
| `dispute.opened` | Ouverture d'une contestation (Bonus 1) | `disputeId`, `transactionId`, `captureId`, `amountCents`, `reason` |
| `dispute.resolved` | Clôture d'une contestation (`WON` ou `LOST`) | `disputeId`, `transactionId`, `captureId`, `amountCents`, `outcome`, `resolvedAt` |
| `payment_link.paid` | Paiement finalisé via un lien ou QR code (Bonus 2) | `paymentLinkId`, `transactionId`, `captureId`, `amountCents`, `currency` |

---

## 5. Exemples de Payloads Complets

### `payment.succeeded`
```json
{
  "eventId": "evt_01JBYT48292_004",
  "type": "payment.succeeded",
  "apiVersion": "1.0.0",
  "createdAt": "2026-12-18T14:02:11.240Z",
  "correlationId": "corr_01JBYT48292",
  "data": {
    "transactionId": "tx_9a1b2c3d4e5f60718293a4b5c6d7e8f9",
    "captureId": "cap_01JBYT48292",
    "orderRef": "#BYT-48292",
    "amountCents": 12900,
    "currency": "EUR",
    "settlementAmountCents": 12900,
    "settlementCurrency": "EUR",
    "sellers": [
      { "sellerId": "seller_01", "grossCents": 6900, "commissionCents": 828, "netCents": 6072 },
      { "sellerId": "seller_02", "grossCents": 3500, "commissionCents": 350, "netCents": 3150 },
      { "sellerId": "seller_03", "grossCents": 2500, "commissionCents": 350, "netCents": 2150 }
    ]
  }
}
```

### `refund.succeeded`
```json
{
  "eventId": "evt_01JBYT48292_008",
  "type": "refund.succeeded",
  "apiVersion": "1.0.0",
  "createdAt": "2026-12-19T09:15:40.000Z",
  "correlationId": "corr_01JBYT_REF1",
  "data": {
    "transactionId": "tx_9a1b2c3d4e5f60718293a4b5c6d7e8f9",
    "captureId": "cap_01JBYT48292",
    "operationId": "ref_01JBYT_01",
    "refundCents": 3500,
    "cumulativeRefundedCents": 3500,
    "isFullRefund": false,
    "reason": "CUSTOMER_REQUEST",
    "sellerReversals": [
      { "sellerId": "seller_02", "refundCents": 3500, "commissionCents": 350, "netCents": 3150 }
    ]
  }
}
```

### `dispute.resolved`
```json
{
  "eventId": "evt_01JBYT48292_011",
  "type": "dispute.resolved",
  "apiVersion": "1.0.0",
  "createdAt": "2026-12-27T11:00:00.000Z",
  "correlationId": "corr_01JBYT_DSP1",
  "data": {
    "disputeId": "dsp_01JBYT_01",
    "transactionId": "tx_9a1b2c3d4e5f60718293a4b5c6d7e8f9",
    "captureId": "cap_01JBYT48292",
    "amountCents": 6900,
    "outcome": "LOST",
    "resolvedAt": "2026-12-27T11:00:00.000Z"
  }
}
```

---

## 6. Règles de Versionnement & Demande de Changement

- Versionnement sémantique `v1.x.y` (ajout d'événement ou champ optionnel = `MINOR` rétrocompatible ; suppression/renommage = `MAJOR` avec préavis d'un sprint et support parallèle v1/v2).
- Toute modification impactant les payloads ou la boucle `POST /v1/feedback` suit la procédure de demande de changement (issue `[Contrat]`, PR validée CI, double approbation Tech Lead + Data).
