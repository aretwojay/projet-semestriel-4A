# ADR-007 : Remboursements Ancrés sur la Capture, Centimes `BigInt` et Arrondis de Hamilton

- **Statut :** Accepté
- **Date :** 2026-12-21 *(mis à jour le 2026-12-29)*

## Contexte
Un modèle en 2 étapes (`AUTHORIZED` puis `CAPTURED`) couplé à des remboursements rattachés à la transaction initiale complexifie la comptabilité et risque de permettre le remboursement d'une somme non encaissée. De plus, les calculs en nombres flottants créent des écarts d'un centime lors des conversions FX et remboursements partiels multi-vendeurs.

## Options Évaluées
1. **Remboursements sur `/v1/transactions/{id}/refunds` + statut `AUTHORIZED` + `ledger_entries` en partie double** : plus générique (pré-autorisation différée style hôtelier), mais sur-dimensionné pour un e-commerce / marketplace classique et sujet aux divergences de solde.
2. **Capture directe (sans `AUTHORIZED`), remboursements ancrés sur `capture_id` (`POST /v1/captures/{captureId}/refunds`), et calculs `BigInt` / méthode de Hamilton** : on ne rembourse strictement que ce qui a été effectivement capturé par le PSP.

## Décision
Retenir l'option 2 :
- Remboursements strictement rattachés à une capture `SUCCEEDED` (`refunds.capture_id NOT NULL`).
- Solde réservé dès la création du remboursement (`PENDING` + `SUCCEEDED` vérifiés sous verrou `SELECT capture FOR UPDATE`).
- Tous les montants et taux en entiers (`BIGINT`, `rate_micros`), répartitions proportionnelles via **Hamilton** (`apps/api/src/domain/money.ts`).
- **Commission restituée au prorata du remboursement** (`splitRefund`), calculée sur le solde restant de la vente pour que le dernier remboursement rende exactement la commission restante.
  - *Alternative écartée : commission conservée par Byte.* Le vendeur rembourserait le brut alors qu'il n'a reçu que le net (−8,28 € sur une vente de 69,00 € intégralement remboursée), ce qui contredit la répartition demandée pour l'angle B.

## Conséquences
- **Positives :** impossibilité métier de rembourser une transaction non encaissée, conservation mathématique vérifiée sur 2 000 tirages aléatoires (`money.test.ts`), schéma PostgreSQL réduit à 14 tables lisibles.
- **Négatives :** Byte ne perçoit rien sur une vente intégralement remboursée ; ne supporte pas nativement les pré-autorisations différées (capture partielle ultérieure), hors périmètre de Byte `v1.0.0`.
