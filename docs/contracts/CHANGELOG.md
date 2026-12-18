# Changelog des contrats d'interface Byte

Ce dossier contient :
- le contrat Dev ↔ Data du moteur de fraude : `fraud-engine-contract-v2.0.0.yaml` et `dev-data-v2/` (document, schémas JSON, exemples) ;
- l'API publique marchands (`openapi-public-v1.yaml`) et le catalogue des webhooks (`webhooks-catalog-v1.md`), qui ont leur propre version.

Toute modification suit la procédure de la section 7 du contrat et ajoute une entrée en haut de ce fichier. Vérification : `python docs/contracts/tools/validate_contract.py docs/contracts`.

## `fraud-engine-contract` — `v2.0.0` (2026-12-18, candidate à la co-signature J3)
Première version versionnée dans ce dépôt. Les versions `1.x` étaient des brouillons de travail, jamais signés ni implémentés, et ne sont pas conservées ici. La v2.0.0 est une version `MAJOR` : un message `1.x` est rejeté.

**Changements par rapport au dernier brouillon `1.2.0` (2026-12-17)**
- **Feedback, remboursements :** `refundedCents` (cumul ambigu) est remplacé par `refundAmountCents` (montant de cette opération) et `cumulativeRefundedCents` (cumul après l'événement). `sellerReversals` détaille désormais explicitement l'opération courante.
- **Feedback, nouveaux champs obligatoires :** `refundReason` (cause du remboursement ; `FRAUD_SUSPECTED` sert d'étiquette de fraude à Data, cf. guide Data étape 9) et `disputeAmountCents` (montant contesté, séparé des remboursements). Le cas de contestation perdue ne met plus le montant contesté dans les remboursements.
- **Règles conditionnelles dans les schémas :**
  - `REFUND_SETTLED` ⇔ montant `>= 1`, `sellerReversals` non vide et `refundReason` renseigné ;
  - champs de contestation `null` si et seulement si `disputed = false` ; `DISPUTE_OPENED` ⇒ `PENDING`, `DISPUTE_RESOLVED` ⇒ `WON` ou `LOST` ;
  - `scoringId = null` si et seulement si `degradedMode = true` ;
  - `buyerAccountAgeDays = null` si et seulement si `isGuestCheckout = true` ;
  - `isMarketplace = false` ⇒ un seul vendeur.
- **Identifiants :** `merchantId` suit `^merch_[a-z0-9_]{3,40}$` et `sellerId` suit `^[a-z0-9_]{3,64}$` (au lieu de « au moins 3 caractères »).
- **SLA :** l'engagement du moteur Data passe de `p99 ≤ 250 ms` à `p99 ≤ 220 ms`, pour laisser 30 ms de réseau sous la coupure à 250 ms. La décision de bout en bout `p95 < 300 ms` (engagement Dev) et le seuil de `1 %` de mode dégradé sont ajoutés (`x-governance.sla`).
- **Version acceptée :** `contractVersion` suit `^2\.\d+\.\d+$`.

**Clarifications**
- Nouvelle section 4.5 : 13 invariants métier, dont ceux disparus en `1.2.0` (somme des `sellerSplits` = `amountCents`, vendeurs appartenant au marchand, somme des `sellerReversals` = montant remboursé), avec indication de ceux vérifiés par les schémas.
- Section 0 : points à trancher avec l'équipe Data avant signature (référentiel des marchands et vendeurs, `refundReason`, p99).
- Section 3.1 : hashs de 64 caractères sans troncature ; `deviceFingerprintHash` décrit partout en HMAC-SHA256.
- Section 7 réécrite : règles PATCH / MINOR / MAJOR, ordre de déploiement d'une MINOR, support en parallèle d'une MAJOR, procédure issue → PR → double approbation, co-signature avec preuve d'approbation.
- Erreur `422 contract-version-unsupported` ajoutée.

**Outillage**
- Les schémas JSON sont générés depuis les composants de l'OpenAPI ; `tools/validate_contract.py` vérifie leur identité, valide l'OpenAPI 3.1 et les 10 exemples, contrôle les invariants métier et 22 cas qui doivent être acceptés ou rejetés.
- Nouveaux exemples : `score-request.novatech-guest-checkout.json`, `feedback-request.second-partial-refund.json`, `feedback-request.degraded-mode.json`.
