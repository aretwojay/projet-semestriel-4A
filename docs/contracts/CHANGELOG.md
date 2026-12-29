# Changelog des contrats d'interface

Ce fichier liste les versions des contrats de ce dossier, la plus récente en haut.

## Ce que contient le dossier

| Contrat | Fichiers | Version |
| --- | --- | --- |
| **Moteur de fraude** (plateforme Byte ↔ équipe Data) | `dev-data-v1/CONTRAT-VERITE-DEV-DATA-v1.md` (le contrat), `fraud-engine-contract-v1.0.0.yaml` (OpenAPI), `dev-data-v1/schemas/`, `dev-data-v1/examples/` | 1.0.0 |
| **API publique** (marchands) | `openapi-public-v1.yaml` | 1.0.0 |
| **Webhooks** (plateforme → marchands) | `webhooks-catalog-v1.md` | 1.0.0 |

## Comment évoluent les versions

- **PATCH** (1.0.**x**) : correction de texte ou d'exemple, sans effet sur les échanges.
- **MINOR** (1.**x**.0) : ajout compatible, par exemple un champ optionnel. Les deux équipes l'approuvent sur une PR.
- **MAJOR** (**x**.0.0) : changement qui casse la compatibilité. Il demande une nouvelle co-signature.

La procédure complète est dans la section 7 du contrat du moteur de fraude. Chaque changement ajoute une entrée ci-dessous.

Pour tout vérifier : `python docs/contracts/tools/validate_contract.py docs/contracts`

---

## Réconciliation J3 — 29 décembre 2026 (pré-fusion PR #46)

Ajustements de cohérence documentaire et complétude OpenAPI / Webhooks sur l'architecture retenue (aucune modification cassante des schémas JSON du moteur de fraude `v1.0.0`) :

- **Contrat moteur de fraude (`v1.0.0`) :**
  - Correction de la coquille dans la description de `ContractVersion` (`0.x.y ou 2.x.y` rejetée, alignée à l'identique dans le YAML et les 3 schémas JSON).
  - Ajout des réponses HTTP `429`, `500` et `503` sur `POST /v1/feedback`.
  - Alignement du texte du contrat sur l'architecture retenue (`PENDING → FRAUD_ANALYZING`, `threeDsOutcome: "NOT_REQUIRED"`, worker PostgreSQL `jobs` avec retries `10s..2h`, exception `X-Correlation-Id` sur `/health`).
  - Statut corrigé en **candidat, non cosigné** : le tableau de signature avait été rempli alors que la section 0 était vide, ce que la section 7.4 interdit. Il est remis à blanc. Les 4 points de la section 0 (dont `shipping_address_hash`) puis l'approbation de la PR #46 par chaque référent restent à obtenir (cible : revue du 04/01/2027).
  - `validate_contract.py` valide désormais aussi `openapi-public-v1.yaml`.
- **API publique (`openapi-public-v1.yaml` — pré-gel `1.0.0`) :**
  - Remboursements : `sellerReversals[]` détaille `commissionCents` (commission restituée au prorata) et `netCents` (débité au vendeur), dans l'API comme dans le webhook `refund.succeeded`.
  - Ajout de `CANCELLED` aux statuts de transaction (10 états, sans `AUTHORIZED` ni `3DS`).
  - Ajout de `TransactionDetail` (`operations[]`, `sellers[]`, `statusHistory[]`, `settlementAmountCents`) sur `GET /v1/transactions/{transactionId}`.
  - Ajout de `GET /v1/transactions/{transactionId}/operations`, `GET /v1/operations/{operationId}`, `POST /v1/captures/{captureId}/disputes`.
  - Ajout du **rate limiting** (`429 Too Many Requests`, en-têtes `RateLimit-*` et `Retry-After`), du support `application/x-www-form-urlencoded` sur `/oauth/token`, des champs optionnels B2 (`customer`, `billingAddress`, `shippingAddress`, `items[]`, `returnUrl`, `cancelUrl`), de l'enum `refundReason` aligné et des réponses d'erreur RFC 9457 complètes.
- **Catalogue webhooks (`webhooks-catalog-v1.md` — pré-gel `1.0.0`) :**
  - Ajout du schéma JSON de l'enveloppe commune, de `refund.failed`, `payment.expired`, `dispute.opened`, `dispute.resolved`, d'exemples JSON complets et des règles opérationnelles (timeout `5 s`, rotation de secret, DLQ après 6 tentatives, déduplication `X-Byte-Event-Id`).

---

## Moteur de fraude — 1.0.0 (18 décembre 2026)

Première version officielle, **candidate à la co-signature** (PR #46). Elle n'est pas encore cosignée : les points de la section 0 et l'approbation de chaque référent sont suivis dans le comité J3.

### Les échanges

- `POST /v1/score` : la plateforme envoie un paiement **avant tout débit**. Le moteur répond avec un score global, 6 scores par famille (montant, géographie, appareil, vélocité, historique, vendeur), un score par vendeur du panier et la version du modèle.
- `POST /v1/feedback` : la plateforme renvoie ce qui s'est passé ensuite : décision finale, résultat du paiement, remboursements (avec leur cause) et contestations. Le moteur s'en sert pour apprendre.
- `GET /health` : vérifier que le moteur répond.

### Les données

- Seules les données utiles sont envoyées, et elles sont pseudonymisées : jamais de numéro de carte, de cryptogramme, d'e-mail ou d'IP en clair.
- Les deux marchands (ByteMarket, NovaTech Gear) et leurs vendeurs ont des identifiants communs, définis dans la section 2 du contrat.

### Les engagements

- Le moteur répond en moins de 150 ms dans 95 % des cas, et en moins de 220 ms dans 99 % des cas.
- Au-delà de 250 ms, la plateforme passe en mode dégradé et applique la règle choisie par le marchand : l'acheteur n'est jamais bloqué.
- La décision de fraude complète prend moins de 300 ms dans 95 % des cas.

### Les garde-fous

- 13 règles métier (section 4.5), par exemple : la somme des parts vendeurs égale le montant total.
- 10 exemples de référence et un script qui vérifie automatiquement le contrat, les schémas et les exemples.
