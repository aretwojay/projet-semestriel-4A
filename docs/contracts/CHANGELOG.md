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

## Moteur de fraude — 1.0.0 (18 décembre 2026)

Première version officielle. **À co-signer au comité J3** par les référents des deux équipes (section 7.4 du contrat).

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

### Points à trancher avec l'équipe Data avant la signature (section 0 du contrat)

1. La liste commune des marchands et vendeurs, alignée avec le jeu de données de l'équipe Data.
2. Le champ `refundReason`, qui indique la cause d'un remboursement.
3. L'engagement de latence à 220 ms dans 99 % des cas.
