# Vitesse de l'API de scoring (carte S2-11)

## Ce qu'on vérifie

Le contrat Dev-Data v1.0.0 (section 5) fixe la vitesse du moteur Data sur `POST /v1/score`,
mesurée à **50 requêtes par seconde** :

| Mesure | Seuil du contrat | Ce que ça veut dire |
|---|---|---|
| p95 | ≤ 150 ms | 95 réponses sur 100 arrivent en moins de 150 ms |
| p99 | ≤ 220 ms | 99 réponses sur 100 arrivent en moins de 220 ms |
| Taux d'erreur | 0 % | aucune réponse en erreur |

Au-delà de 250 ms, l'appli des Dev coupe l'appel et passe en mode dégradé.
Les seuils du contrat laissent 30 ms de marge pour le réseau.

## Comment on mesure

Le script `data/scripts/mesure_vitesse_api.py` :

1. prend les 2 paiements d'exemple du contrat et une version suspecte de chacun ;
2. les envoie à l'API à un rythme fixe de 50 par seconde, chacun avec un `transactionId` neuf ;
3. chronomètre chaque réponse, côté client (le temps vu par l'appli des Dev) ;
4. affiche p50, p95, p99, le maximum, le taux d'erreur, et sort en erreur si un seuil est dépassé.

```bash
# API lancée (en local ou dans Docker), depuis la racine du dépôt :
python data/scripts/mesure_vitesse_api.py --url http://localhost:8000 --nombre 1000
```

## Les tests automatiques (pytest, lancés par la CI)

Dans `data/tests/test_api.py` :

- mauvais jeton → 401 ; pas de jeton → 401 ; pas d'identifiant de corrélation → 400 ;
- champ obligatoire manquant → 422 ; donnée personnelle (carte, e-mail, CVV) → 422 ;
- paiement normal → score bas (< 30), sans code de risque ;
- paiement suspect (pays différents, rafale, achat sans compte) → score plus haut et codes de risque ;
- toute réponse respecte le schéma du contrat ; `latencyMs` est présent et < 150 ms.

## Résultats

| Où | Date | Requêtes | p50 | p95 | p99 | Max | Erreurs | Conforme |
|---|---|---|---|---|---|---|---|---|
| Serveur de dev (uvicorn, sans Docker) | 29/12/2026 | 1 000 à 50/s | 2,9 ms | 3,9 ms | 4,9 ms | 17 ms | 0 % | Oui |
| PC de Boubacar (Docker Desktop, Windows) | 29/12/2026 | 1 000 à 50/s | 58,1 ms | 73,1 ms | 84,1 ms | 133,4 ms | 0 % | Oui |
| PC de Boubacar (Docker Desktop, Windows) | 29/12/2026 | 3 000 à 50/s | 56,3 ms | 68,7 ms | 83,7 ms | 134,5 ms | 0 % | Oui |

Conditions sur le PC : les conteneurs Airflow d'un autre projet étaient arrêtés. Un premier essai avec
Airflow en marche (processeur à 100 %) n'était pas conforme : p95 de 53,7 s et 53,7 % d'erreurs.

Sur le serveur de dev, le moteur prend moins de 1 ms (p95 de `latencyMs` : 0,77 ms).
Sur le PC, le p95 de `latencyMs` est de 48 à 50 ms ; la cause de cet écart reste à chercher.
`latencyMs` compte la lecture de la requête, la vérification du contrat et le calcul du score.

## Limites

- Ces chiffres valent pour le **score provisoire à règles**. Il faudra refaire la mesure
  quand le vrai modèle sera branché (carte S2-10).
- La mesure se fait sur la même machine que l'API : elle ne compte pas le réseau entre
  l'appli des Dev et notre moteur.
