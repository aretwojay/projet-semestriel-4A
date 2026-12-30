# Contrat de Vérité Dev ↔ Data — Moteur de Scoring & Boucle de Rétroaction (`v1.0.0`)

- **Statut :** Version `1.0.0` **cosignée le 30/12/2026** par les deux référents, sur la PR #53 (voir section 7.4). Les quatre points de la section 0 sont tranchés.
- **Équipes signataires :** Équipe **Tech Lead (Dev — Plateforme Byte)** ↔ Équipe **Data (Risque & Fraude)**
- **Version du contrat :** `1.0.0` (SemVer, 2026-12-18), première version officielle. Historique : [../CHANGELOG.md](../CHANGELOG.md)
- **Angle « signature » :** **Angle B — La Marketplace** (fraude acheteur + fraude vendeur tiers)
- **Spécification OpenAPI associée :** [../fraud-engine-contract-v1.0.0.yaml](../fraud-engine-contract-v1.0.0.yaml)
- **Schémas JSON Draft 2020-12 :** [schemas/](schemas/), générés depuis l'OpenAPI et contrôlés identiques par [../tools/validate_contract.py](../tools/validate_contract.py)
- **Exemples de référence (Golden Payloads) :** [examples/](examples/)

---

## 0. Points tranchés avec l'équipe Data avant signature

|  #  | Point                                                                                                                                                                                                                                    | Proposition de cette version                                                                                                                            | Décision Data |
| :-: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------ |
|  1  | **Référentiel des marchands et vendeurs.** Le générateur actif Data (`data/config/merchants.csv`, `sellers.csv`, `generate_transactions.py`) utilise encore `M01` VoltMarket / `M02` TicketNest, 11 vendeurs, des EUR flottants et des hashs de 24 caractères (et le bloc `contrat` inutilisé de `merchants.yaml` liste `bytemarket` / `novatech_gear`, 10 vendeurs, FR 75 %). | Les identifiants `merch_*`, les 13 vendeurs ByteMarket, pays, volumes, centimes entiers et hashs de 64 caractères (sections 2 et 3.1). Le générateur Data s'aligne sur la section 2. | **Accepté (30/12/2026).** Data aligne le générateur sur `merch_*` et les 13 vendeurs (issue #51) |
|  2  | **Cause des remboursements** (`refundReason`), nécessaire à l'étiquette `refund_fraud` du guide Data (étape 9).                                                                                                                          | Nouveau champ obligatoire sur `REFUND_SETTLED`, section 4.4.                                                                                            | **Accepté (30/12/2026)** |
|  3  | **Latence p99** du moteur.                                                                                                                                                                                                               | `p99 ≤ 220 ms` au lieu de `≤ 250 ms` : laisse 30 ms de réseau sous la coupure à 250 ms (section 5).                                                     | **Accepté (30/12/2026).** 84 ms mesurés avec le score provisoire à règles ; à remesurer avec le modèle final |
|  4  | **Signal `shipping_address_hash` (biais entraînement / inférence).** Le générateur Data encode des fraudes (`phantom_sales`, `collusion`, `stolen_card`, `account_takeover`) via `shipping_address_hash`, champ absent de `POST /v1/score` (`additionalProperties: false`). | Soit retirer `shipping_address_hash` des features du modèle ML, soit ouvrir une demande de changement `MINOR` (`1.1.0`) pour l'ajouter en optionnel. | **Retiré du modèle (30/12/2026).** Contrat inchangé |

---

## 1. Périmètre & Règle d'Or de Séparation

1. **Zéro partage de base de données :** L'équipe Dev (`PostgreSQL` / `MongoDB`) et l'équipe Data ne lisent ni n'écrivent jamais directement dans les bases de l'autre équipe.
2. **Interface unique :** Tout échange transite exclusivement par les endpoints HTTP/JSON définis dans ce contrat (`GET /health`, `POST /v1/score`, `POST /v1/feedback`).
3. **Unités canoniques :**
   - Montants monétaires : **centimes entiers** (`integer`, jamais de flottants).
   - Taux de commission : **points de base (`bps`)** (`1200` bps = `12,00 %`).
   - Devises : codes **ISO-4217** (`EUR`, `USD`, `GBP`, `CHF`).
   - Pays : codes **ISO-3166-1 alpha-2** en majuscules (`FR`, `BE`, `DE`, `ES`, `US`, `GB`, `CH`, `PT`, `IT`).
   - Horodatages : **UTC ISO-8601** (`YYYY-MM-DDTHH:mm:ss.sssZ`).
4. **Indépendance d'exécution :** En attendant la mise en ligne du service Data ou en cas d'indisponibilité, l'équipe Dev utilise un bouchon HTTP (`apps/fraud-mock`) implémentant exactement ce contrat et bascule en mode dégradé au-delà de `250 ms`.

---

## 2. Dictionnaire de Données Partagé (J1 & Angle B Marketplace)

Les identifiants canoniques ci-dessous font foi pour le seed PostgreSQL Dev, les exemples de contrat et le jeu de données Data (voir le point 1 de la section 0).

### 2.1 Marchands de Référence

| `merchantId`          | Nom               | `isMarketplace` | `settlementCurrency` |       Panier moyen       | Volume mensuel | Répartition géographique                   |
| :-------------------- | :---------------- | :-------------: | :------------------: | :----------------------: | :------------: | :----------------------------------------- |
| `merch_bytemarket`    | **ByteMarket**    |     `true`      |        `EUR`         | `12900` cts (`129,00 €`) |  `12 000` tx   | `FR` 65 %, `BE` 15 %, `DE` 12 %, `ES` 8 %  |
| `merch_novatech_gear` | **NovaTech Gear** |     `false`     |        `EUR`         |  `8900` cts (`89,00 €`)  |  `25 000` tx   | `US` 40 %, `GB` 30 %, `FR` 20 %, `CH` 10 % |

### 2.2 Vendeurs (`merch_bytemarket` — 13 vendeurs ; `merch_novatech_gear` — vendeur maison)

> `seller_11` à `seller_13` sont des vendeurs **simulés et récents** (inscrits en novembre 2026). Dans le jeu de données Data, ils portent les scénarios de fraude vendeur (vendeur fictif, ventes fantômes, collusion) exigés par l'angle B. Le jeu de données couvre 14 mois (2025-11-01 → 2026-12-31) avec les volumes ci-dessus, soit environ 518 000 transactions.

| `sellerId`                  | Marchand              | Nom affiché            | `sellerCategory` | `sellerCountry` | Commission par défaut |
| :-------------------------- | :-------------------- | :--------------------- | :--------------- | :-------------: | :-------------------: |
| `seller_01`                 | `merch_bytemarket`    | Atelier Maison         | `Maison & Déco`  |      `FR`       |      `1200` bps       |
| `seller_02`                 | `merch_bytemarket`    | TechLab                | `High-tech`      |      `FR`       |      `1000` bps       |
| `seller_03`                 | `merch_bytemarket`    | L'Atelier Mode         | `Mode`           |      `FR`       |      `1400` bps       |
| `seller_04`                 | `merch_bytemarket`    | Céramique Porto        | `Maison`         |      `PT`       |      `1200` bps       |
| `seller_05`                 | `merch_bytemarket`    | Luminaires Milan       | `Maison`         |      `IT`       |      `1200` bps       |
| `seller_06`                 | `merch_bytemarket`    | Botanique Anvers       | `Beauté`         |      `BE`       |      `1100` bps       |
| `seller_07`                 | `merch_bytemarket`    | Studio Vinyle Lyon     | `Culture`        |      `FR`       |      `1200` bps       |
| `seller_08`                 | `merch_bytemarket`    | Ébénisterie Munich     | `Maison`         |      `DE`       |      `1300` bps       |
| `seller_09`                 | `merch_bytemarket`    | Cosmétique Grasse      | `Beauté`         |      `FR`       |      `1200` bps       |
| `seller_10`                 | `merch_bytemarket`    | Jouets Bois Jura       | `Enfants`        |      `FR`       |      `1000` bps       |
| `seller_11`                 | `merch_bytemarket`    | Maison Lumière Express | `Maison`         |      `FR`       |      `1200` bps       |
| `seller_12`                 | `merch_bytemarket`    | TechDeals Outlet       | `High-tech`      |      `BE`       |      `1000` bps       |
| `seller_13`                 | `merch_bytemarket`    | Beauté Flash           | `Beauté`         |      `ES`       |      `1100` bps       |
| `merch_novatech_gear_house` | `merch_novatech_gear` | NovaTech Gear Direct   | `High-tech`      |      `FR`       |        `0` bps        |

Format des identifiants : `merchantId` suit `^merch_[a-z0-9_]{3,40}$` et `sellerId` suit `^[a-z0-9_]{3,64}$`. Ajouter un marchand ou un vendeur au référentiel est une version `MINOR` (section 7.1) ; le schéma n'est pas modifié.

---

## 3. Pseudonymisation, Minimisation & Champs Strictement Interdits

### 3.1 Règles de Hachage (Produites par Dev avant envoi à Data)

| Champ                   | Source                                             | Algorithme déterministe                                     | Usage Data                                      |
| :---------------------- | :------------------------------------------------- | :---------------------------------------------------------- | :---------------------------------------------- |
| `buyerEmailHash`        | E-mail acheteur normalisé (`trim().toLowerCase()`) | `HMAC-SHA256(PSEUDONYM_PEPPER, email)` (hex 64 car.)        | Vélocité acheteur & réputation sans PII         |
| `cardFingerprint`       | PAN normalisé (chiffres seuls, validé Luhn)        | `HMAC-SHA256(CARD_FINGERPRINT_SECRET, pan)` (hex 64 car.)   | Détection multi-comptes / card testing sans PAN |
| `deviceFingerprintHash` | Empreinte navigateur collectée au checkout         | `HMAC-SHA256(PSEUDONYM_PEPPER, deviceSignal)` (hex 64 car.) | Corrélation appareil                            |
| `ipHash`                | Adresse IP client                                  | `HMAC-SHA256(PSEUDONYM_PEPPER, ip)` (hex 64 car.)           | Corrélation IP sans stocker l'IP en clair       |

Les hashs font **64 caractères hexadécimaux**, sans troncature, dans l'API comme dans le jeu de données Data.

### 3.2 Liste Noire de Données (Rejet Strict `additionalProperties: false`)

Les champs suivants ne doivent **JAMAIS** être envoyés à Data, ni acceptés par Data, ni stockés dans les logs :

- `pan`, `cardNumber`, `cvv`, `cvc`, `holderName`
- `buyerEmail`, `email`, `firstName`, `lastName`, `phone`, `address`, `ip` en clair
- `iban`, `ibanMask`, `siren`, `clientSecret`

---

## 4. Spécification des Endpoints

### 4.1 En-têtes Communs (Toutes Requêtes Dev → Data)

| En-tête            |     Obligatoire      | Format / Valeur                                  | Rôle                                                           |
| :----------------- | :------------------: | :----------------------------------------------- | :------------------------------------------------------------- |
| `Content-Type`     |      Oui (POST)      | `application/json`                               | Encodage JSON UTF-8                                            |
| `Authorization`    | Oui (sauf `/health`) | `Bearer <INTERNAL_SERVICE_TOKEN>`                | Authentification service-à-service (pas d'en-tête `X-API-Key`) |
| `X-Correlation-Id` | Oui (sauf `/health`) | `^[A-Za-z0-9_-]{8,64}$` (ex. `corr_01JBYT48292`) | Traçabilité de bout en bout Dev ↔ Data                         |

---

### 4.2 `GET /health` — Sonde de Disponibilité

- **Réponse `200 OK` :**

```json
{
  "status": "ok",
  "service": "byte-fraud-engine",
  "contractVersion": "1.0.0",
  "modelVersion": "hgb-1.0.0"
}
```

---

### 4.3 `POST /v1/score` — Scoring Synchrone Avant Envoi PSP

Appelé **synchronement** par `apps/api` lorsque l'acheteur soumet son moyen de paiement (transition `PENDING → FRAUD_ANALYZING`), **avant** toute création d'opération `CAPTURE` vers le PSP.

#### Corps de Requête (`FraudScoringRequest`)

| Champ                   | Type JSON         | Contrainte                          | Description                                                                                                       |
| :---------------------- | :---------------- | :---------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| `contractVersion`       | `string`          | `^1\.\d+\.\d+$`                     | Version du contrat (toute `1.x.y`)                                                                                |
| `transactionId`         | `string`          | `^tx_[a-f0-9]{32}$`                 | Identifiant unique de la transaction Byte                                                                         |
| `correlationId`         | `string`          | `^[A-Za-z0-9_-]{8,64}$`             | Identifiant de corrélation bout en bout                                                                           |
| `merchantId`            | `string`          | `^merch_[a-z0-9_]{3,40}$`           | Marchand émetteur (section 2.1)                                                                                   |
| `isMarketplace`         | `boolean`         | si `false` : un seul `sellerSplits` | `true` pour les paniers multi-vendeurs (angle B), `false` en vente directe                                        |
| `sellerSplits`          | `array`           | `minItems: 1`                       | Lignes vendeurs : `{ sellerId, grossCents, sellerCountry, sellerCategory, sellerOnboardedAt }`. Invariants en 4.5 |
| `amountCents`           | `integer`         | `>= 1`                              | Montant total du panier dans `currency`                                                                           |
| `currency`              | `string`          | `EUR\|USD\|GBP\|CHF`                | Devise d'origine du panier                                                                                        |
| `settlementCurrency`    | `string`          | `EUR\|USD\|GBP\|CHF`                | Devise de règlement du marchand                                                                                   |
| `settlementAmountCents` | `integer`         | `>= 1`                              | Montant converti en devise de règlement                                                                           |
| `buyerEmailHash`        | `string`          | `^[a-f0-9]{64}$`                    | HMAC-SHA256 de l'e-mail                                                                                           |
| `billingCountry`        | `string`          | `^[A-Z]{2}$`                        | Pays de facturation                                                                                               |
| `shippingCountry`       | `string`          | `^[A-Z]{2}$`                        | Pays de livraison                                                                                                 |
| `ipCountry`             | `string`          | `^[A-Z]{2}$`                        | Pays géolocalisé de l'IP                                                                                          |
| `ipHash`                | `string`          | `^[a-f0-9]{64}$`                    | HMAC-SHA256 de l'IP                                                                                               |
| `deviceFingerprintHash` | `string`          | `^[a-f0-9]{64}$`                    | HMAC-SHA256 de l'empreinte appareil                                                                               |
| `cardFingerprint`       | `string`          | `^[a-f0-9]{64}$`                    | HMAC-SHA256 du PAN                                                                                                |
| `cardBin6`              | `string`          | `^[0-9]{6}$`                        | 6 premiers chiffres du BIN (catégorie carte)                                                                      |
| `cardBrand`             | `string`          | `VISA\|MASTERCARD\|AMEX\|UNKNOWN`   | Réseau carte                                                                                                      |
| `cardCountry`           | `string`          | `^[A-Z]{2}$`                        | Pays d'émission de la carte, déduit du BIN par Dev                                                                |
| `velocityTx1h`          | `integer`         | optionnel, `>= 0`                   | Contrôle croisé : Data recalcule la vélocité dans son stockage                                                    |
| `velocityTx24h`         | `integer`         | optionnel, `>= 0`                   | Idem sur 24h                                                                                                      |
| `isNewBuyer`            | `boolean`         | —                                   | `true` si aucune transaction capturée antérieure connue                                                           |
| `buyerAccountAgeDays`   | `integer \| null` | `>= 0`                              | Ancienneté du compte acheteur en jours. **`null` si et seulement si** `isGuestCheckout = true`                    |
| `isGuestCheckout`       | `boolean`         | —                                   | Paiement sans compte acheteur                                                                                     |
| `timestampIso`          | `string`          | `date-time` UTC                     | Instant d'évaluation                                                                                              |

#### Corps de Réponse `200 OK` (`FraudScoringResponse`)

| Champ              | Type JSON  | Contrainte                 | Description                                                                                                                                                                               |
| :----------------- | :--------- | :------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contractVersion`  | `string`   | `^1\.\d+\.\d+$`            | Version du contrat implémentée par le moteur Data                                                                                                                                         |
| `scoringId`        | `string`   | `^sc_[a-f0-9]{32}$`        | Identifiant unique du scoring, journalisé par Data et renvoyé dans `/v1/feedback`                                                                                                         |
| `transactionId`    | `string`   | identique requête          | Corrélation stricte réponse ↔ transaction                                                                                                                                                 |
| `globalScore`      | `integer`  | `0..100`                   | Score global de risque (`0` = sûr, `100` = fraude certaine)                                                                                                                               |
| `featureScores`    | `object`   | 6 clés requises (`0..100`) | `{ amount, country, device, velocity, history, seller_risk }` : les cinq familles du guide Data (montant, géographie, appareil, vélocité, historique) plus le risque vendeur de l'angle B |
| `sellerRiskScores` | `array`    | `minItems: 1`              | `[{ sellerId, score 0..100, reasonCodes? }]` : exactement un score par vendeur du panier                                                                                                  |
| `reasonCodes`      | `string[]` | optionnel, max 10          | Codes du catalogue `x-reason-codes` de l'OpenAPI (ex. `IP_BILLING_MISMATCH`, `HIGH_SELLER_RISK`)                                                                                          |
| `modelVersion`     | `string`   | `^[a-z]+-\d+\.\d+\.\d+$`   | Version exacte du modèle Data (ex. `hgb-1.0.0`)                                                                                                                                           |
| `latencyMs`        | `number`   | `>= 0`                     | Temps de calcul mesuré côté Data (en ms)                                                                                                                                                  |

#### Règle de Décision (Propriété Exclusive Dev)

Data renvoie **uniquement des scores** (`globalScore` + `featureScores` + `sellerRiskScores`), jamais la décision métier finale. L'API Dev applique la politique paramétrée par le marchand, dans cet ordre :

1. Listes d'autorisation / blocage (`allowlist` → `ACCEPT`, `blocklist` → `REFUSE`).
2. `globalScore >= autoRefuseMinScore` (ex. `85`) → `REFUSE`.
3. Au moins un score par donnée dépasse un seuil paramétré (`featureScores[k] >= perFeatureReviewThresholds[k]`, ex. `country >= 75` ou `seller_risk >= 80` ; le seuil `history` est optionnel) → `MANUAL_REVIEW`.
4. `globalScore <= autoAcceptMaxScore` (ex. `30`) → `ACCEPT`.
5. Zone intermédiaire (`autoAcceptMaxScore < globalScore < autoRefuseMinScore`) → **`MANUAL_REVIEW`**. *(Byte v1.0 n'active pas 3-D Secure et transmet systématiquement `threeDsOutcome: "NOT_REQUIRED"` dans `POST /v1/feedback` ; la valeur d'enum `CHALLENGE_3DS` est conservée dans le schéma JSON v1.0.0 pour rétrocompatibilité.)*

> Les valeurs `30`, `65`, `85` et les seuils par famille sont des exemples. L'équipe Data fournit des seuils recommandés par marchand, calculés sur la courbe de coût métier.

---

### 4.4 `POST /v1/feedback` — Boucle de Rétroaction Asynchrone (Dev → Data)

Appelé **de façon asynchrone** via worker asynchrone (table PostgreSQL `jobs`, avec retries exponentiels) à chaque étape finale ou post-paiement : décision finale, retour PSP, remboursement partiel ou total, contestation simulée. **Un appel = un événement.**

#### Corps de Requête (`FraudFeedbackRequest`)

| Champ                     | Type JSON         | Contrainte                                                   | Description                                                                                                                                                                   |
| :------------------------ | :---------------- | :----------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `feedbackId`              | `string`          | `^fb_[a-f0-9]{32}$`                                          | Clé d'idempotence côté Data (déduplication des retries)                                                                                                                       |
| `contractVersion`         | `string`          | `^1\.\d+\.\d+$`                                              | Version du contrat                                                                                                                                                            |
| `scoringId`               | `string \| null`  | `^sc_[a-f0-9]{32}$`                                          | `scoringId` reçu de `/v1/score`. **`null` si et seulement si** `degradedMode = true`                                                                                          |
| `transactionId`           | `string`          | `^tx_[a-f0-9]{32}$`                                          | Transaction concernée                                                                                                                                                         |
| `correlationId`           | `string`          | `^[A-Za-z0-9_-]{8,64}$`                                      | Corrélation bout en bout                                                                                                                                                      |
| `eventType`               | `string`          | enum                                                         | `DECISION_FINALIZED \| PSP_SETTLED \| REFUND_SETTLED \| DISPUTE_OPENED \| DISPUTE_RESOLVED`                                                                                   |
| `finalDecision`           | `string`          | enum                                                         | `ACCEPT \| CHALLENGE_3DS \| MANUAL_REVIEW_APPROVED \| MANUAL_REVIEW_REJECTED \| REFUSE`                                                                                       |
| `degradedMode`            | `boolean`         | —                                                            | `true` si la décision a été prise sans réponse valide de Data                                                                                                                 |
| `pspOutcome`              | `string`          | enum                                                         | `CAPTURED \| BANK_REFUSAL \| INSUFFICIENT_FUNDS \| TIMEOUT \| NOT_SENT`                                                                                                       |
| `threeDsOutcome`          | `string`          | enum                                                         | `SUCCEEDED \| FAILED \| ABANDONED \| NOT_REQUIRED`                                                                                                                            |
| `refundAmountCents`       | `integer`         | `>= 0`                                                       | Montant de **cette** opération de remboursement : `>= 1` si `REFUND_SETTLED`, `0` sinon                                                                                       |
| `cumulativeRefundedCents` | `integer`         | `>= 0`                                                       | Total remboursé sur la transaction **après** cet événement, opération courante incluse. N'inclut pas les contestations                                                        |
| `refundReason`            | `string \| null`  | enum                                                         | `CUSTOMER_REQUEST \| FRAUD_SUSPECTED \| SELLER_ISSUE \| DUPLICATE \| OTHER`. Renseigné si `REFUND_SETTLED`, `null` sinon. `FRAUD_SUSPECTED` sert d'étiquette de fraude à Data |
| `sellerReversals`         | `array`           | requis et non vide si `REFUND_SETTLED`, vide ou absent sinon | `[{ sellerId, grossRefundCents }]` : détail par vendeur de **cette** opération                                                                                                |
| `disputed`                | `boolean`         | —                                                            | `true` si une contestation (chargeback simulé) est ouverte ou résolue sur la transaction                                                                                      |
| `disputeReason`           | `string \| null`  | enum                                                         | `FRAUDULENT_USE \| NOT_RECEIVED \| NOT_AS_DESCRIBED \| DUPLICATE \| OTHER` si `disputed = true`, `null` sinon                                                                 |
| `disputeOutcome`          | `string \| null`  | enum                                                         | `PENDING \| WON \| LOST` si `disputed = true`, `null` sinon. `PENDING` sur `DISPUTE_OPENED`, `WON` ou `LOST` sur `DISPUTE_RESOLVED`                                           |
| `disputeAmountCents`      | `integer \| null` | `>= 1`                                                       | Montant contesté si `disputed = true`, `null` sinon. Distinct des remboursements                                                                                              |
| `occurredAt`              | `string`          | `date-time` UTC                                              | Horodatage de l'événement                                                                                                                                                     |

- **Réponse attendue :** `202 Accepted` `{ "accepted": true, "feedbackId": "fb_..." }` (idempotent si `feedbackId` déjà traité).

---

### 4.5 Invariants Métier

Les règles marquées **(schéma)** sont vérifiées par les schémas JSON. Les autres ne s'expriment pas en JSON Schema : l'émetteur les garantit, le récepteur les contrôle et répond `422` (`contract-violation`) s'il les constate violées. Le script [../tools/validate_contract.py](../tools/validate_contract.py) les vérifie sur tous les exemples.

**Requête `/v1/score`**

1. `Σ sellerSplits[].grossCents = amountCents`.
2. Les `sellerId` d'un panier sont uniques et appartiennent tous à `merchantId` (un panier `merch_bytemarket` ne contient jamais `merch_novatech_gear_house`).
3. Si `isMarketplace = false`, le panier contient un seul vendeur **(schéma)**.
4. Si `currency = settlementCurrency`, alors `settlementAmountCents = amountCents`.
5. `buyerAccountAgeDays` vaut `null` si et seulement si `isGuestCheckout = true` **(schéma)**.

**Réponse `/v1/score`** 6. `sellerRiskScores` contient exactement un élément par `sellerId` de la requête. 7. `featureScores.seller_risk = max(sellerRiskScores[].score)`.

**Feedback** 8. `Σ sellerReversals[].grossRefundCents = refundAmountCents`. 9. `REFUND_SETTLED` ⇔ `refundAmountCents >= 1`, `sellerReversals` non vide et `refundReason` renseigné **(schéma)**. 10. D'un remboursement au suivant sur une même transaction, `cumulativeRefundedCents` augmente exactement de `refundAmountCents`, et ne dépasse jamais le montant capturé. 11. `disputed = false` ⇒ `disputeReason`, `disputeOutcome` et `disputeAmountCents` valent `null` ; `disputed = true` ⇒ les trois sont renseignés **(schéma)**. 12. `DISPUTE_OPENED` ⇒ `disputeOutcome = PENDING` ; `DISPUTE_RESOLVED` ⇒ `WON` ou `LOST` **(schéma)**. 13. `scoringId = null` si et seulement si `degradedMode = true` **(schéma)**.

---

## 5. SLA, Budget de Latence, Erreurs & Mode Dégradé

| Exigence                                     |   Engagement   |                                       Valeur Contractuelle                                       | Comportement si Dépassement / Panne                                                                                                                              |
| :------------------------------------------- | :------------: | :----------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Latence du moteur `POST /v1/score`           |    **Data**    | **`p95 ≤ 150 ms`**, **`p99 ≤ 220 ms`**, mesurée à 50 req/s (champ `latencyMs` et test de charge) | Au-delà de `250 ms`, le client Dev coupe la requête et passe en mode dégradé.                                                                                    |
| Délai de coupure côté client                 |    **Dev**     |                                 **`250 ms`** (`AbortController`)                                 | Laisse 30 ms au-dessus du p99 Data pour le réseau.                                                                                                               |
| Décision de fraude de bout en bout           |    **Dev**     |                     **`p95 < 300 ms`**, de la soumission carte à la décision                     | Comprend l'appel au moteur Data et les règles locales du marchand (exigence du sujet).                                                                           |
| Taux de mode dégradé                         | **Dev + Data** |                            **`≤ 1 %`** des appels sur 24 h glissantes                            | Alerte aux deux référents, point inscrit à la revue de sprint commune.                                                                                           |
| Indisponibilité / Erreur 5xx / JSON invalide |    **Dev**     |                               0 propagation d'erreur à l'acheteur                                | Bascule immédiate sur `merchantPolicy.degradedFallbackDecision` (`MANUAL_REVIEW` par défaut), `degradedMode: true` en base + alerte visible dans le back-office. |
| Disponibilité `POST /v1/feedback`            |    **Data**    |                                       Asynchrone tolérant                                        | Retries du worker asynchrone (table PostgreSQL `jobs`) en backoff exponentiel (`10s`, `30s`, `2m`, `10m`, `30m`, `2h`).                                                                     |

### Format d'Erreur RFC 9457 (`application/problem+json`)

|  Statut HTTP  | Slug `type`                                              | Cas                                                                                                          |
| :-----------: | :------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
|     `400`     | `https://byte.dev/problems/bad-request`                  | JSON malformé                                                                                                |
|     `401`     | `https://byte.dev/problems/unauthorized`                 | Jeton service interne manquant ou invalide                                                                   |
|     `422`     | `https://byte.dev/problems/contract-violation`           | Champ manquant, type invalide, propriété interdite (`pan`, `cvv`, etc.) ou invariant de la section 4.5 violé |
|     `422`     | `https://byte.dev/problems/contract-version-unsupported` | `contractVersion` hors `1.x.y`                                                                               |
|     `429`     | `https://byte.dev/problems/rate-limited`                 | Saturation de débit côté Data                                                                                |
| `500` / `503` | `https://byte.dev/problems/engine-unavailable`           | Déclenche le mode dégradé côté Dev                                                                           |

---

## 6. Vecteurs de Tests de Contrat (Golden Test Cases CI)

Les deux équipes valident automatiquement ces scénarios avec `python docs/contracts/tools/validate_contract.py docs/contracts` :

1. **Nominal Marketplace (`score-request.bytemarket.json` → `score-response.low-risk.json`) :** `12900` cts répartis sur `seller_01`, `seller_02`, `seller_03` → `globalScore: 18`, trois `sellerRiskScores` → Dev applique `ACCEPT`.
2. **Vente directe, paiement invité, multi-devises (`score-request.novatech-guest-checkout.json`) :** `merch_novatech_gear`, `isMarketplace: false`, un seul vendeur `merch_novatech_gear_house`, `9600` USD cts réglés `8900` EUR cts, `isGuestCheckout: true` et `buyerAccountAgeDays: null`, sans vélocité transmise.
3. **Zone intermédiaire sans 3-D Secure (`globalScore: 52`) :** aucune règle par donnée déclenchée → Dev bascule la transaction en `MANUAL_REVIEW` (3-D Secure n'étant pas activé ; `threeDsOutcome: "NOT_REQUIRED"` est transmis au feedback).
4. **Règle par donnée (`score-response.manual-review.json`) :** `globalScore: 28` mais `featureScores.country: 82` (`>= 75`) → Dev force `MANUAL_REVIEW`.
5. **Risque vendeur (`score-response.high-seller-risk.json`) :** `sellerRiskScores` contient `seller_12` à `86`, `featureScores.seller_risk = 86` (`>= 80`) → Dev force `MANUAL_REVIEW`.
6. **Rejet strict PII/PAN :** Un champ `pan`, `buyerEmail` ou `cvv` injecté dans `POST /v1/score` est rejeté `422` par Data **et** interdit à la construction côté Dev.
7. **Champ obligatoire manquant :** une requête sans `cardCountry` (ou tout autre champ obligatoire) est rejetée `422` par Data.
8. **Mode dégradé (`> 250 ms` ou `503`) :** L'API Dev applique `degradedFallbackDecision` sans planter le checkout ; le feedback correspondant (`feedback-request.degraded-mode.json`) porte `degradedMode: true` et `scoringId: null`.
9. **Remboursements partiels successifs (`feedback-request.partial-refund.json` puis `feedback-request.second-partial-refund.json`) :** `3500` cts sur `seller_02` (`CUSTOMER_REQUEST`), puis `2500` cts sur `seller_03` (`SELLER_ISSUE`) ; le cumul passe de `3500` à `6000`.
10. **Contestation perdue (`feedback-request.dispute-lost.json`) :** `DISPUTE_RESOLVED`, `disputeOutcome: LOST`, `disputeAmountCents: 6900` (le solde non remboursé), `refundAmountCents: 0` et cumul des remboursements inchangé à `6000`.
11. **Idempotence :** Data répond `202` et déduplique sur `feedbackId` (`feedback-request.psp-captured.json` envoyé deux fois).
12. **Cohérence conditionnelle :** les schémas rejettent un paiement invité avec ancienneté de compte, un remboursement à `0`, une issue de contestation sans contestation, et un `scoringId` absent hors mode dégradé.

---

## 7. Gouvernance SemVer & Co-Signature (Jalon J3)

### 7.1 Règles de version

| Type                  | Exemples                                                                                                                                                               | Effet sur les validateurs                                   | Signature                                    |
| :-------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------- | :------------------------------------------- |
| **`PATCH`** (`1.0.x`) | Correction de texte, d'exemple ou de description, sans effet sur les schémas                                                                                           | Aucun                                                       | Information des deux référents               |
| **`MINOR`** (`1.x.0`) | Ajout d'un champ **optionnel**, d'un `reasonCode`, d'une valeur d'enum en **réponse**, d'un marchand ou d'un vendeur au référentiel ; assouplissement d'une contrainte | Tout message valide dans la version précédente reste valide | Approbation des deux référents sur la PR     |
| **`MAJOR`** (`2.0.0`) | Suppression ou renommage d'un champ, nouveau champ **obligatoire**, contrainte durcie, changement de sens d'un champ, changement des engagements de la section 5       | Rupture                                                     | Nouvelle co-signature complète (section 7.4) |

### 7.2 Compatibilité à l'exécution

1. **Version acceptée :** les deux équipes valident `contractVersion` avec le motif `^1\.\d+\.\d+$`, jamais avec une valeur exacte. Un message `1.1.0` est accepté par un service `1.0.0`. Toute autre version majeure est rejetée en `422` (`contract-version-unsupported`).
2. **Ordre de déploiement d'une version `MINOR` :** les schémas refusent les champs non prévus (`additionalProperties: false`). Le **récepteur** d'un nouveau champ le déploie donc **avant** l'émetteur : Data accepte un nouveau champ de requête avant que Dev ne l'envoie ; Dev accepte un nouveau champ de réponse avant que Data ne le renvoie.
3. **Version `MAJOR` :** l'ancienne version reste servie **en parallèle pendant au moins un sprint** (2 semaines) tandis que la **nouvelle version majeure** est exposée sur son préfixe dédié (par exemple `/v2/score`), jusqu'à la bascule confirmée par les deux référents.

### 7.3 Procédure de demande de changement

1. **Ouverture :** un membre de l'une des deux équipes ouvre une issue GitHub intitulée `[Contrat] <résumé>`, avec : motif, champs ou règles concernés, type de version proposé (`PATCH`, `MINOR`, `MAJOR`), impact pour chaque équipe, date souhaitée.
2. **Instruction :** l'auteur ouvre une PR qui modifie **ensemble** ce document, l'OpenAPI, les schémas JSON, les exemples concernés et [../CHANGELOG.md](../CHANGELOG.md). Le script `tools/validate_contract.py` doit passer en CI.
3. **Préavis :** `MINOR` : au moins 3 jours ouvrés avant la mise en service ; `MAJOR` : au moins une revue de sprint commune avant la mise en service.
4. **Décision :** la PR n'est fusionnée qu'avec l'approbation (« Approve » GitHub) du référent Tech Lead **et** du référent Data. Un refus est motivé dans la PR.
5. **Traçabilité :** la décision est citée dans le compte rendu de la revue de sprint commune suivante.

### 7.4 Co-signature

La signature vaut accord des deux équipes sur l'ensemble du contrat dans la version indiquée : le présent document, `fraud-engine-contract-v1.0.0.yaml`, les schémas de `schemas/` et les exemples de `examples/`. Les points de la section 0 doivent être tranchés avant de signer. La signature se fait de deux façons cumulées :

1. chaque référent remplit sa ligne du tableau ci-dessous ;
2. chaque référent approuve la PR GitHub qui verse cette version dans le dépôt, et reporte le lien de son approbation dans la colonne « Preuve ».

| Rôle                                          | Nom / Promotion                   | Version signée | Date       | Preuve (lien d'approbation de la PR)                      |
| :-------------------------------------------- | :-------------------------------- | :------------: | :--------- | :-------------------------------------------------------- |
| **Référent Technique Tech Lead (Dev)**        | Ruben Kabanga Muya (4A Tech Lead) |    `1.0.0`     | 30/12/2026 | [Commentaire d'approbation](https://github.com/aretwojay/projet-semestriel-4A/pull/53#issuecomment-8235417560) |
| **Référent Technique Data (Risque & Fraude)** | Boubacar Dembele (4A Data)        |    `1.0.0`     | 30/12/2026 | [Approbation de la PR](https://github.com/aretwojay/projet-semestriel-4A/pull/53#pullrequestreview-6565659497) |

> *Note de traçabilité (30/12/2026) :* un premier remplissage du 18/12/2026 avait été annulé, car la section 0 n'était pas tranchée. Les deux lignes ci-dessus le remplacent. L'approbation de Data porte sur le commit `083c557` ; les commits suivants n'ont fait qu'inscrire les réponses et les signatures. Le référent Tech Lead est l'auteur de la PR : GitHub ne lui permet pas de l'approuver, son commentaire en tient lieu.
