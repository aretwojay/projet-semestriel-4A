# 00 — Cahier des charges Data : moteur de détection de fraude (A1, A2, A3)

- **Plateforme :** Byte (angle B, la marketplace)
- **Équipe :** Data (Risque & Fraude) : Azer, Rose, Youss, Bako
- **Référence :** contrat Dev-Data `v1.0.0`, cosigné le 30/12/2026 ([CONTRAT-VERITE-DEV-DATA-v1.md](../../docs/contracts/dev-data-v1/CONTRAT-VERITE-DEV-DATA-v1.md))
- **Document jumeau côté Dev :** [00-cadrage-et-specifications-a1.md](../../docs/architecture/00-cadrage-et-specifications-a1.md)
- **Version :** 1.0 du 01/01/2027. Ce document remplace les cadrages écrits avec les contrats v1.2 et v2.0.0.

---

## 1. Besoin et périmètre

### 1.1 Problématique

*« Comment mesurer en temps réel le risque de fraude d'un paiement Byte, côté acheteur et côté vendeur, à partir de données pseudonymisées, assez vite pour ne jamais bloquer l'acheteur, et améliorer ce score grâce aux retours de la plateforme ? »*

Les Dev font circuler les paiements et prennent la décision (accepter, revue manuelle, refuser). La Data mesure le risque et renvoie des scores, jamais la décision.

### 1.2 Ce que fait la Data

| Fait | Ne fait pas |
|---|---|
| Générer le jeu de données synthétique étiqueté | Développer l'API de paiement, le back-office, la page de paiement |
| Stocker et analyser les données dans sa propre base | Lire ou écrire dans les bases des Dev (PostgreSQL, MongoDB) |
| Calculer les variables, entraîner et suivre le modèle | Appliquer la décision finale (propriété des Dev, contrat §4.3) |
| Servir l'API de score (`/health`, `/v1/score`, `/v1/feedback`) | Gérer 3-D Secure (retiré de la v1.0.0) |
| Recommander des seuils par marchand | Recevoir des données de carte ou personnelles en clair |
| Construire le tableau de bord de suivi (Tableau) | |

### 1.3 Marchands et vendeurs (contrat §2)

| Marchand | Type | Panier moyen | Volume mensuel | Pays des acheteurs |
|---|---|---|---|---|
| `merch_bytemarket` (ByteMarket) | Marketplace, 13 vendeurs `seller_01` à `seller_13` | 129,00 € | 12 000 tx | FR 65 %, BE 15 %, DE 12 %, ES 8 % |
| `merch_novatech_gear` (NovaTech Gear) | Vente directe, vendeur `merch_novatech_gear_house` | 89,00 € | 25 000 tx | US 40 %, GB 30 %, FR 20 %, CH 10 % |

`seller_11` à `seller_13`, inscrits en novembre 2026, portent les fraudes vendeur de l'angle B.

---

## 2. A1 — Analyse du domaine et des données

### 2.1 Types de fraude et signaux observables

| Fraude | Comment ça marche | Signaux disponibles dans `/v1/score` | Scénario du générateur |
|---|---|---|---|
| Carte volée | Achat avec une carte dérobée | Montant élevé, `cardCountry` ≠ `ipCountry` ≠ `shippingCountry`, nouvel appareil, compte récent | `stolen_card` |
| Card testing | Un robot teste des cartes avec de petits montants | Rafales (`velocityTx1h`), montants de 0,50 à 5 €, même `ipHash` et `deviceFingerprintHash`, `cardFingerprint` différentes | `card_testing` |
| Usurpation de compte | Prise de contrôle d'un vrai compte | Compte ancien (`buyerAccountAgeDays`) avec nouvel appareil et nouveau pays | `account_takeover` |
| Fraude amicale | Le vrai client conteste un achat reçu | Peu de signaux à l'achat ; étiquette connue par `/v1/feedback` (litige) | `friendly_fraud` |
| Triangulation | Revente avec une carte volée, livraison à un tiers | `shippingCountry` ≠ `billingCountry`, même carte sur plusieurs comptes | *(couvert par `stolen_card`)* |
| Faux vendeur (angle B) | Vendeur créé pour encaisser puis disparaître | Vendeur récent (`sellerOnboardedAt`), pic de ventes, paniers 2 à 6 fois la normale | `fake_seller` |
| Ventes fantômes (angle B) | Le vendeur s'achète à lui-même via de faux comptes | Comptes acheteurs très récents, appareils et IP partagés | `phantom_sales` |
| Collusion (angle B) | Un cercle d'acheteurs complices | Mêmes appareils que le vendeur, comptes récents, paniers élevés | `collusion` |

> Décision du 30/12/2026 (contrat §0, point 4) : l'adresse de livraison hachée n'est pas envoyée par les Dev. Elle est **retirée du modèle** pour ne pas apprendre un signal absent en production.

### 2.2 Coût d'une erreur, par marchand

Méthode du guide Data : un faux négatif (fraude acceptée) coûte le montant plus les frais de contestation ; un faux positif (bon client refusé) coûte la marge perdue plus la valeur du client perdu.

**Hypothèses à valider par l'équipe :** frais de contestation 15 €, marge 30 %, client perdu 20 €, revue manuelle 2 € par paiement.

| Marchand | Coût fraude acceptée | Coût bon client refusé | Seuil de refus théorique P(fraude) |
|---|---|---|---|
| ByteMarket (129 €) | 129 + 15 = **144 €** | 129 × 30 % + 20 = **58,70 €** | 58,7 / (58,7 + 144) ≈ **29 %** |
| NovaTech Gear (89 €) | 89 + 15 = **104 €** | 89 × 30 % + 20 = **46,70 €** | 46,7 / (46,7 + 104) ≈ **31 %** |

Une fraude acceptée coûte donc environ 2,5 fois plus qu'un bon client refusé. C'est pour cela qu'on suivra le **rappel** de près, sans l'accuracy. Les seuils réels seront choisis sur la courbe de coût du modèle (§4.4).

### 2.3 Données disponibles au moment du paiement

Source unique : le corps de `POST /v1/score` (contrat §4.3). Détail complet par colonne : [data_dictionary.csv](data_dictionary.csv).

| Famille | Champs | Sensibilité | Intérêt |
|---|---|---|---|
| Montant | `amountCents`, `currency`, `settlementAmountCents` | Faible | Écart au panier habituel |
| Géographie | `billingCountry`, `shippingCountry`, `ipCountry`, `cardCountry` | Moyenne | Incohérences de pays |
| Appareil et réseau | `deviceFingerprintHash`, `ipHash` | Pseudonymisé (HMAC 64 car.) | Partage d'appareil, rafales |
| Carte | `cardFingerprint`, `cardBin6`, `cardBrand` | Pseudonymisé, jamais le numéro | Card testing, multi-comptes |
| Acheteur | `buyerEmailHash`, `isNewBuyer`, `buyerAccountAgeDays`, `isGuestCheckout` | Pseudonymisé | Historique, compte récent |
| Vélocité | `velocityTx1h`, `velocityTx24h` (optionnels) | Faible | Rafales ; recalculées par la Data |
| Vendeur (angle B) | `sellerSplits[]` : `sellerId`, `grossCents`, `sellerCountry`, `sellerCategory`, `sellerOnboardedAt` | Faible | Risque vendeur |

Interdits, rejetés en `422` (contrat §3.2) : numéro de carte, CVV, nom, e-mail, téléphone, adresse, IP en clair, IBAN.

> **À mettre à jour (ticket #51) :** le dictionnaire actuel décrit encore l'ancien générateur (`M01`, `M02`, montants décimaux, hashs de 24 caractères). Il sera réaligné avec le générateur.

### 2.4 Contraintes

| Contrainte | Chiffre | Conséquence pour la Data |
|---|---|---|
| Délai de décision | p95 ≤ 150 ms, p99 ≤ 220 ms ; coupure des Dev à 250 ms | Modèle et variables calculés très vite ; mesure à 50 requêtes/s |
| Peu de fraudes | 0,3 % à 1 % des transactions (0,5 % visé) | Pondération des classes ; métriques précision, rappel, PR-AUC |
| Étiquettes en retard | 7 à 90 jours pour une fraude, 90 jours pour un paiement légitime | Validation dans l'ordre du temps ; réentraînement avec les retours |
| Données personnelles | Tout est pseudonymisé par les Dev avant envoi | Aucune donnée en clair stockée, ni dans les logs ; registre RGPD |
| Mode dégradé | ≤ 1 % des appels sur 24 h | Si la Data ne répond pas, les Dev décident sans nous (`MANUAL_REVIEW` par défaut) |

---

## 3. A2 — Conception du moteur

### 3.1 Chaîne de données

1. **Génération :** jeu synthétique de 14 mois (2025-11-01 → 2026-12-31), environ 518 000 transactions, graine fixe.
2. **Stockage analytique :** base PostgreSQL propre à la Data (zéro base partagée avec les Dev).
3. **Variables :** calculées en SQL par lots pour l'entraînement, et à la volée dans l'API, avec un test de parité entre les deux.
4. **Entraînement :** modèle supervisé, score de 0 à 100.
5. **Service :** API FastAPI `data/src/api/` (contrat v1.0.0), image Docker.
6. **Suivi :** retours `/v1/feedback`, surveillance du modèle, tableau de bord Tableau.

### 3.2 Approche retenue

- **Aujourd'hui :** règles métier (`rules-0.2.0`), déjà branchées dans l'API. Une fraude évidente obtient 95, un paiement normal 10.
- **Cible :** modèle supervisé (version `hgb-x.y.z`) qui remplace les règles avec la même entrée et la même sortie.
- **Score par famille :** 6 scores de 0 à 100 (`amount`, `country`, `device`, `velocity`, `history`, `seller_risk`) plus un score par vendeur. `seller_risk` vaut le maximum des scores vendeurs (contrat §4.5, invariant 7).
- **Explications :** `reasonCodes` du catalogue de l'OpenAPI (10 au maximum).

### 3.3 Mesure de la qualité

- Précision, rappel, F1 et **PR-AUC** (pas l'accuracy seule, à cause du déséquilibre).
- **Coût en euros** avec les coûts du §2.2.
- Validation **dans l'ordre du temps** : on entraîne sur le passé et on teste sur les mois suivants.
- Comparaison systématique avec les règles : le modèle doit faire mieux.

### 3.4 Décisions d'architecture (ADR)

| ADR | Sujet | État |
|---|---|---|
| D-001 | Outil de stockage analytique | Brouillon du 27/12, à valider par l'équipe |
| D-002 | Calcul des variables en temps réel | À rédiger |
| D-003 | Choix du modèle | À rédiger |
| D-004 | Méthode d'explicabilité | À rédiger |
| D-005 | Stratégie de réentraînement | À rédiger |

---

## 4. A3 — Contrat et stratégie de données

### 4.1 Contrat d'API

Le contrat `v1.0.0` fait foi : OpenAPI [fraud-engine-contract-v1.0.0.yaml](../../docs/contracts/fraud-engine-contract-v1.0.0.yaml), schémas JSON, exemples, et validation automatique par `validate_contract.py` en CI. En résumé :

| Point | Règle |
|---|---|
| Routes | `GET /health`, `POST /v1/score`, `POST /v1/feedback` |
| Authentification | `Authorization: Bearer <INTERNAL_SERVICE_TOKEN>` et `X-Correlation-Id` |
| Réponse | `globalScore` 0 à 100, 6 `featureScores`, `sellerRiskScores`, `reasonCodes`, `modelVersion`, `scoringId` |
| Erreurs | Problem Details (RFC 9457) : 400, 401, 422, 429, 500/503 |
| Retours | `/v1/feedback` asynchrone, idempotent sur `feedbackId`, répond `202` |
| Versions | `1.x.y` acceptée ; tout changement passe par une issue `[Contrat]` et l'accord des deux référents |

### 4.2 Génération du jeu de données

| Paramètre | Valeur |
|---|---|
| Période | 14 mois, 2025-11-01 → 2026-12-31 |
| Volume | environ 518 000 transactions (37 000 par mois) |
| Taux de fraude | 0,5 % (cible 0,3 % à 1 %), plus élevé que la réalité pour avoir assez d'exemples |
| Scénarios | 7 : `fake_seller`, `phantom_sales`, `collusion`, `card_testing`, `stolen_card`, `account_takeover`, `friendly_fraud` |
| Reproductible | Graine fixe : même graine, mêmes données (testé) |
| Format | Identifiants `merch_*` et `seller_*`, montants en centimes entiers, hashs de 64 caractères (ticket #51) |
| Saisonnalité | Par marchand, à décrire lors de l'alignement |

### 4.3 Seuils recommandés

Les seuils du contrat (accepter ≤ 30, refuser ≥ 85, `country` ≥ 75, `seller_risk` ≥ 80) sont des **exemples**. La Data fournira des seuils par marchand, calculés sur la courbe de coût du modèle entraîné, et les transmettra aux Dev.

---

## 5. Organisation

### 5.1 Calendrier

| Date | Étape |
|---|---|
| 17–31 déc. | Sprint 1 : dépôt, dictionnaire, générateur, API de test |
| 30/12/2026 | Contrat v1.0.0 cosigné |
| 1–13 janv. | Sprint 2 : base de données, variables SQL, modèle, branchement |
| 04/01/2027 | Revue commune Dev-Data ; générateur aligné attendu (18h) |
| 07/01/2027 | Les Dev branchent l'API de score |
| 15/01/2027 | Démonstration |
| 14–26 janv. | Sprint 3 : suivi du modèle, documentation, RGPD, tableau de bord |
| 26/01/2027 | Dépôt des rendus |
| 02/02/2027 | Soutenance |

### 5.2 Qui fait quoi (Trello Data)

| Membre | Rôle | Cartes principales |
|---|---|---|
| Azer | Co-chef de projet Data | Alignement du générateur sur le contrat (ticket #51) |
| Rose | Données | Dictionnaire (S1-07), générateur et fraudes (S1-08, S1-09), base (S2-01), variables SQL (S2-02, S2-04), RGPD et qualité (S3-05) |
| Youss | Modèle | Indices de fraude (S1-10), entraînement (S2-06), suivi (S3-02), vérification (S3-03) |
| Bako | API et branchement | Dépôt et API (S1-06, S1-12), vitesse (S2-11), branchement avec les Dev, tableau de bord Tableau (S3-04) |

---

## 6. Critères de réussite

| Critère | Mesure |
|---|---|
| Contrat respecté | `validate_contract.py` et tests de l'API au vert en CI |
| Vitesse | p95 ≤ 150 ms, p99 ≤ 220 ms à 50 requêtes/s |
| Données | ≥ 500 000 transactions, ≥ 12 mois, 7 scénarios, taux de fraude 0,3 % à 1 % |
| Modèle | PR-AUC et coût en euros meilleurs que les règles, sur une validation dans le temps |
| Sécurité | Aucune donnée de carte ou personnelle en clair, ni stockée ni dans les erreurs |
| Mode dégradé | ≤ 1 % des appels sur 24 h |

## 7. Risques

| Risque | Criticité | Parade |
|---|---|---|
| Générateur pas aligné à temps | Élevée | Priorité du sprint 2 ; l'API marche déjà avec des règles |
| Modèle pas prêt pour la démo | Élevée | Les règles `rules-0.2.0` restent en place, même contrat |
| Modèle plus lent que les règles | Moyenne | Nouvelle mesure de vitesse avant la bascule |
| Fraudes vendeur trop récentes pour être apprises : `seller_11` à `seller_13` n'apparaissent qu'à partir de novembre 2026, donc surtout dans la période de test | Élevée | Calculer le risque vendeur par règles (ancienneté, pic de ventes, liens acheteurs-vendeur) ; à trancher avec Youss |
| Signal présent à l'entraînement mais absent en production | Moyenne | Ne garder que les champs de `/v1/score` (décision du 30/12) |
| Fuite de données personnelles | Élevée | Rejet strict des champs interdits, erreurs sans valeurs, tests |
