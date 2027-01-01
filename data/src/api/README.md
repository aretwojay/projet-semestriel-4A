# API de scoring Data (squelette)

Cartes Trello : **S1-06** (dépôt du moteur) et **S1-12** (première API de test). Responsable : Bako.

## À quoi sert cette API

Quand un acheteur paie, l'API des Tech Lead nous envoie le paiement (`POST /v1/score`). On répond par un score de risque de 0 à 100, des scores par famille et un score par vendeur. Les Tech Lead décident ensuite : accepter, revue manuelle ou refus (pas de 3-D Secure dans la v1.0.0). Plus tard, ils nous envoient ce qui s'est réellement passé (`POST /v1/feedback`) : paiement capturé, remboursement, litige. C'est ce qui nous sert d'étiquettes pour entraîner le modèle.

Tout est défini par le contrat Dev-Data : `docs/contracts/`.

## Ce que fait le squelette aujourd'hui

| Route | Ce qu'elle fait |
|---|---|
| `GET /health` | Dit que le service tourne, avec la version du contrat et du modèle |
| `POST /v1/score` | Vérifie le message, calcule un **score provisoire par règles simples**, renvoie la réponse au format du contrat et la journalise |
| `POST /v1/feedback` | Vérifie le message, l'enregistre une seule fois (même `feedbackId` envoyé deux fois = un seul enregistrement), répond `202` |

Contrôles faits à chaque appel, dans l'ordre :

1. en-tête `X-Correlation-Id` présent et valide, sinon `400` ;
2. jeton `Authorization: Bearer ...` correct, sinon `401` ;
3. JSON lisible, sinon `400` ;
4. version du contrat `1.x.y`, sinon `422 contract-version-unsupported` ;
5. message conforme aux schémas JSON du contrat (champs obligatoires, types, **champs interdits comme `pan` ou `cvv`**), sinon `422 contract-violation` ;
6. invariants métier de la section 4.5 non couverts par les schémas (somme des parts vendeurs = montant, etc.), sinon `422`.

Les erreurs suivent le format Problem Details du contrat : `type`, `title`, `status`, `detail`, `correlationId`.

## Ce qui reste provisoire

- **Le score** (`scoring.py`) : des règles simples (pays différents, rafale d'achats, compte récent, vendeur récent...). Le score global suit la famille la plus risquée, plus 10 points par alerte forte en plus : une fraude évidente dépasse 85, un paiement normal, un achat sans compte ou une commande de 500 à 999 restent sous 30. Un vendeur vaut 80 s'il est inscrit depuis moins de 30 jours, 60 jusqu'à 90 jours. Le vrai modèle de Youss le remplacera (carte S2-10) avec la même entrée et la même sortie.
- **Le journal** (`SCORINGS` et `FEEDBACKS` dans `main.py`) : en mémoire, il est perdu à l'arrêt. Il ira dans la base PostgreSQL Data (carte S2-01).
- `modelVersion` vaut `rules-0.2.0` tant que le vrai modèle n'est pas branché.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `main.py` | Les réglages, les 3 routes, les contrôles communs et le journal en mémoire |
| `contract.py` | Validation contre les schémas JSON du contrat et invariants métier |
| `scoring.py` | Score provisoire par règles |
| `Dockerfile` | Image Docker de l'API |
| `../../requirements-api.txt` | Dépendances, versions figées |
| `../../tests/test_api.py` | Tests : exemples du contrat, erreurs, invariants, jeton, score |
| `../../scripts/mesure_vitesse_api.py` | Mesure de vitesse (p95, p99, erreurs) à 50 requêtes/s |
| `MESURES-VITESSE.md` | Seuils du contrat, méthode et résultats des mesures (S2-11) |

## Réglages (variables d'environnement)

| Variable | Défaut | Rôle |
|---|---|---|
| `INTERNAL_SERVICE_TOKEN` | *(aucune, obligatoire)* | Jeton partagé avec les Tech Lead. Sans lui, l'API refuse de démarrer |
| `CONTRACT_DIR` | `docs/contracts/dev-data-v1` | Dossier du contrat (schémas et exemples) |
| `CONTRACT_VERSION` | `1.0.0` | Version annoncée par l'API |
| `MODEL_VERSION` | `rules-0.2.0` | Version du modèle annoncée |

Si le contrat est renommé (par exemple en `v1.0.0` dans `dev-data-v1`), il suffit de changer `CONTRACT_DIR` et `CONTRACT_VERSION`.

## Brancher l'API côté Dev

Pour remplacer `fraud-mock`. Pas besoin de la base ni du modèle Data : l'API répond déjà avec les règles.

**1. Lancer** (depuis la racine du dépôt) :

```bash
docker build -f data/src/api/Dockerfile -t byte-fraud-engine .
docker run --rm -p 8000:8000 -e INTERNAL_SERVICE_TOKEN=dev_only_internal_service_token_change_me byte-fraud-engine
curl http://localhost:8000/health
```

Port 8000 déjà pris : `-p 8001:8000`. Sous Windows : `curl.exe`.

**2. Dans votre `.env`** :

```
FRAUD_ENGINE_URL=http://localhost:8000
INTERNAL_SERVICE_TOKEN=dev_only_internal_service_token_change_me
```

Si votre API tourne dans Docker : `FRAUD_ENGINE_URL=http://host.docker.internal:8000`.

**3. Tester un score** :

```bash
curl -X POST http://localhost:8000/v1/score \
  -H "Authorization: Bearer dev_only_internal_service_token_change_me" \
  -H "X-Correlation-Id: corr_demo_0001" \
  -H "Content-Type: application/json" \
  --data @docs/contracts/dev-data-v1/examples/score-request.bytemarket.json
```

Réponse `200` avec `globalScore`, `featureScores`, `sellerRiskScores`, `reasonCodes` et `scoringId` (à renvoyer dans `/v1/feedback`, réponse `202`).

**Erreurs**

| Code | Cause |
|---|---|
| `400` | JSON illisible ou `X-Correlation-Id` absent |
| `401` | Mauvais jeton |
| `422` | Message hors contrat (champ manquant, champ interdit comme `pan`) |
| `5xx` ou pas de réponse | Moteur indisponible : mode dégradé |

**Côté Dev** : coupure à 250 ms ; en cas de timeout ou de `5xx`, appliquer `degradedFallbackDecision` (`MANUAL_REVIEW` par défaut) puis envoyer le feedback avec `degradedMode: true` (exemple `feedback-request.degraded-mode.json`). Mesuré à 50 requêtes/s avec Docker : p99 de 84 ms (voir `MESURES-VITESSE.md`).

## Lancer en local (Windows)

Depuis la racine du dépôt :

```powershell
python -m venv .venv-api
.venv-api\Scripts\activate
pip install -r data/requirements-api.txt
python -m pytest data/tests/test_api.py -q
$env:INTERNAL_SERVICE_TOKEN = "mon-jeton-local"
uvicorn data.src.api.main:app --reload --port 8000
```

Puis ouvrir http://localhost:8000/docs : FastAPI affiche une page où l'on peut essayer chaque route.

## Lancer avec Docker

```bash
docker build -f data/src/api/Dockerfile -t byte-fraud-engine .
docker run -p 8000:8000 -e INTERNAL_SERVICE_TOKEN=change-moi byte-fraud-engine
```
