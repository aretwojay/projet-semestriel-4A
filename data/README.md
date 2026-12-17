# data/ : générateur de transactions synthétiques

Génère un jeu de transactions de marketplace (marchands, vendeurs, clients) contenant environ 0,5 % de fraudes, réparties en 7 scénarios. La même graine produit toujours les mêmes données.

## Installation

Python 3 (testé avec Python 3.13 et pandas 3.1).

```bash
cd data
python -m venv .venv
# Windows : .venv\Scripts\activate    Linux/macOS : source .venv/bin/activate
pip install -r requirements.txt
```

## Lancer

Depuis `data/` :

```bash
make data-small   # 5 000 transactions, environ 2 s : pour tester vite
make data         # 500 000 transactions, environ 25 s : jeu complet
make test         # tests pytest (tests/test_generator.py)
```

- Depuis la racine du dépôt : `make -C data data`.
- Variables : `SEED=42` (par défaut), `FORMAT=parquet` ou `FORMAT=csv`. Exemple : `make data SEED=7 FORMAT=csv`.
- Le Makefile utilise `data/.venv` s'il existe, sinon le `python` du PATH. Pour en forcer un autre : `make data PYTHON=...`.
- Sous Windows, `mingw32-make` fonctionne aussi.

Sans make :

```bash
python src/generator/generate_transactions.py --n-transactions 5000 --seed 42
```

| Option | Défaut | Rôle |
|---|---|---|
| `--data-dir` | `data/config` | dossier contenant `merchants.csv` et `sellers.csv` |
| `--out-dir` | `data/out` | dossier de sortie |
| `--format` | `parquet` | `parquet` ou `csv` |
| `--n-transactions` | `500000` | nombre de transactions |
| `--n-customers` | `max(150, n / 3)` | nombre de clients de base |
| `--fraud-rate` | `0.005` | part de transactions frauduleuses (0,5 %) |
| `--start`, `--end` | `2026-01-01`, `2026-12-31` | période couverte |
| `--seed` | `42` | graine aléatoire |

Les chemins par défaut sont relatifs au dossier `data/`, quel que soit le dossier d'où l'on lance la commande.

## Sorties

| Format | Fichiers dans `out/` |
|---|---|
| parquet | `transactions_seed{seed}_n{n}.parquet`, `customers_seed{seed}_n{n}.parquet` (horodatages typés) |
| csv | `transactions.csv`, `customers.csv` (horodatages `AAAA-MM-JJ HH:MM:SS`), écrasés à chaque lancement |

`out/` n'est pas versionné. Le détail des colonnes est dans [docs/data_dictionary.csv](docs/data_dictionary.csv).

## Configuration

`config/merchants.csv` et `config/sellers.csv` reprennent les tables de Rose (`raw_samples/merchand_table.csv` et `raw_samples/seller_table.csv`), avec les colonnes renommées : `merchand_id` devient `merchant_id`, `merchand_name` devient `merchant_name` et `registred_at` devient `registered_at`.

Le générateur lit dans ces fichiers :

- `merchant_id` et `avg_basket` des marchands ;
- `seller_id`, `merchant_id`, `registered_at`, `monthly_sales_avg`, `seller_is_fraud` et `seller_fraud_scenario` des vendeurs.

Les autres colonnes sont descriptives.

Plusieurs réglages restent codés en dur dans `generate_transactions.py` pour les identifiants actuels (M01, M02, V01 à T04) :

- part du volume, dispersion, plafond de montant et saisonnalité de chaque marchand ;
- multiplicateur de panier de chaque vendeur et pic de ventes de V05.

Un nouveau marchand ou un nouveau vendeur reçoit les valeurs par défaut. Il faut un seul vendeur par scénario de fraude vendeur. Si un scénario n'a pas de vendeur, ses lignes sont reportées sur `stolen_card`.

`config/merchants.yaml` n'est pas lu par ce générateur.

## Scénarios de fraude

| Scénario | Part des fraudes | Ce qui est simulé |
|---|---|---|
| `fake_seller` | 17 % | vendeur V06 : environ 3 semaines de ventes normales, puis des rafales à 2 à 6 fois le panier moyen |
| `phantom_sales` | 12 % | vendeur V07 : ventes à des comptes créés 1 à 3 jours avant, qui partagent appareils, IP et adresse de livraison |
| `collusion` | 15 % | vendeur T04 : un cercle de 5 comptes récents achète à 2 à 6 fois le panier, souvent depuis l'appareil du vendeur, avec une adresse de livraison commune |
| `card_testing` | 22 % | rafales nocturnes (1 h à 6 h) de 0,50 à 5 EUR, une nouvelle carte à chaque essai, même IP et même appareil |
| `stolen_card` | 14 % | compte neuf, montant de 3 à 8 fois le panier, IP aux États-Unis, au Brésil ou en Turquie, appareil et adresse inconnus |
| `account_takeover` | 8 % | compte ancien (plus de 6 mois) utilisé depuis un nouvel appareil, IP aux États-Unis, livraison au Royaume-Uni |
| `friendly_fraud` | 12 % | achat d'apparence légitime contesté ensuite par le client |

`label_available_at` donne la date à laquelle l'étiquette est connue :

- 90 jours après l'achat pour une transaction légitime ;
- 7 à 90 jours après l'achat pour une fraude, selon le scénario.

## Pseudonymisation

Les colonnes `*_hash` sont des HMAC-SHA256 tronqués à 24 caractères hexadécimaux, calculés avec la clé de la variable d'environnement `PSEUDO_KEY`. Sans cette variable, une clé de démonstration est utilisée : les données restent identiques d'une machine à l'autre, mais cette clé ne doit jamais servir pour des données réelles. Changer la clé change tous les hashs.

## Contrôles

À chaque génération, `validate()` vérifie que :

- les identifiants de transaction sont uniques et les montants positifs ;
- chaque client et chaque vendeur est connu ;
- aucun achat n'a lieu avant la création du compte ni avant l'inscription du vendeur ;
- chaque vendeur est rattaché au bon marchand.

`make test` vérifie en plus, sur 5 000 lignes :

- même graine, mêmes données ;
- taux de fraude entre 0,3 % et 1 % ;
- présence des 7 scénarios ;
- aucune donnée en clair dans les colonnes `*_hash` ;
- format CSV et nom du fichier parquet.
