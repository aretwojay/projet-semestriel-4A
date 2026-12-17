# Données synthétiques. À lancer depuis data/ (ou make -C data <cible> depuis la racine).
# Utilise data/.venv s'il existe, sinon le python du PATH ; forçable avec PYTHON=...

ifeq ($(OS),Windows_NT)
VENV_PYTHON := .venv/Scripts/python.exe
SYSTEM_PYTHON := python
else
VENV_PYTHON := .venv/bin/python
SYSTEM_PYTHON := python3
endif
PYTHON ?= $(if $(wildcard $(VENV_PYTHON)),$(VENV_PYTHON),$(SYSTEM_PYTHON))

GENERATOR := src/generator/generate_transactions.py
SEED ?= 42
FORMAT ?= parquet

.PHONY: data data-small test

## data : jeu complet, 500 000 transactions -> out/transactions_seed$(SEED)_n500000.parquet
data:
	$(PYTHON) $(GENERATOR) --n-transactions 500000 --seed $(SEED) --format $(FORMAT)

## data-small : 5 000 transactions, pour tester vite
data-small:
	$(PYTHON) $(GENERATOR) --n-transactions 5000 --seed $(SEED) --format $(FORMAT)

## test : tests du générateur
test:
	$(PYTHON) -m pytest tests -q
