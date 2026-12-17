"""Tests du générateur de transactions synthétiques (5 000 lignes).

Chaque génération passe par la ligne de commande, comme `make data-small`.
"""
import pathlib
import subprocess
import sys

import pandas as pd
import pytest

DATA_DIR = pathlib.Path(__file__).resolve().parents[1]
GENERATOR = DATA_DIR / "src" / "generator" / "generate_transactions.py"
CONFIG_DIR = DATA_DIR / "config"

N = 5_000
SEED = 42
SCENARIOS = {"fake_seller", "phantom_sales", "collusion", "card_testing",
             "stolen_card", "account_takeover", "friendly_fraud"}
HASH_COLUMNS = ["card_hash", "ip_hash", "device_hash", "email_hash", "shipping_address_hash"]


def generate(out_dir, seed=SEED, fmt="parquet"):
    cmd = [sys.executable, str(GENERATOR), "--n-transactions", str(N), "--seed", str(seed),
           "--fraud-rate", "0.005", "--format", fmt, "--out-dir", str(out_dir)]
    subprocess.run(cmd, check=True, capture_output=True, text=True)
    return out_dir


def read_parquet(out_dir, seed=SEED):
    tx = pd.read_parquet(out_dir / f"transactions_seed{seed}_n{N}.parquet")
    customers = pd.read_parquet(out_dir / f"customers_seed{seed}_n{N}.parquet")
    return tx, customers


@pytest.fixture(scope="session")
def run(tmp_path_factory):
    return read_parquet(generate(tmp_path_factory.mktemp("run")))


@pytest.fixture(scope="session")
def tx(run):
    return run[0]


@pytest.fixture(scope="session")
def customers(run):
    return run[1]


def test_parquet_par_defaut_et_nom_du_fichier(tmp_path):
    subprocess.run([sys.executable, str(GENERATOR), "--n-transactions", str(N), "--seed", "7",
                    "--out-dir", str(tmp_path)], check=True, capture_output=True)
    assert (tmp_path / f"transactions_seed7_n{N}.parquet").is_file()


def test_meme_graine_memes_donnees(tmp_path, tx, customers):
    tx2, customers2 = read_parquet(generate(tmp_path))
    pd.testing.assert_frame_equal(tx, tx2)
    pd.testing.assert_frame_equal(customers, customers2)


def test_autre_graine_autres_donnees(tmp_path, tx):
    other, _ = read_parquet(generate(tmp_path, seed=SEED + 1), seed=SEED + 1)
    assert not tx.equals(other)


def test_nombre_de_lignes(tx):
    assert len(tx) == N
    assert tx.transaction_id.is_unique


def test_taux_de_fraude(tx):
    assert 0.003 <= tx.is_fraud.mean() <= 0.01


def test_sept_scenarios_presents(tx):
    fraud = tx[tx.is_fraud == 1]
    assert set(fraud.fraud_scenario) == SCENARIOS
    assert (tx.loc[tx.is_fraud == 0, "fraud_scenario"] == "none").all()


def test_aucun_achat_avant_creation_du_compte(tx, customers):
    m = tx.merge(customers, on="customer_id", how="left", validate="many_to_one")
    assert m.created_at.notna().all(), "client absent de la table customers"
    assert (m.event_time > m.created_at).all()


def test_aucune_vente_avant_inscription_du_vendeur(tx):
    sellers = pd.read_csv(CONFIG_DIR / "sellers.csv", parse_dates=["registered_at"])
    m = tx.merge(sellers[["seller_id", "registered_at"]], on="seller_id", how="left", validate="many_to_one")
    assert m.registered_at.notna().all(), "vendeur absent de sellers.csv"
    assert (m.event_time >= m.registered_at).all()


def test_colonnes_hash_sans_donnee_en_clair(tx, customers):
    assert sorted(c for c in tx.columns if c.endswith("_hash")) == sorted(HASH_COLUMNS)
    clear_values = set(customers.customer_id) | set(tx.merchant_id) | set(tx.seller_id) | set(tx.card_country)
    for col in HASH_COLUMNS:
        values = tx[col].astype(str)
        # HMAC-SHA256 tronqué : 24 caractères hexadécimaux, jamais vide.
        assert values.str.fullmatch(r"[0-9a-f]{24}").all(), col
        assert not values.isin(clear_values).any(), col
        assert not values.str.contains(r"C\d{5}|@|\.", regex=True).any(), col


def test_format_csv(tmp_path, tx):
    generate(tmp_path, fmt="csv")
    tx_csv = pd.read_csv(tmp_path / "transactions.csv")
    assert list(tx_csv.columns) == list(tx.columns)
    assert len(tx_csv) == N
    assert tx_csv.event_time.iloc[0] == tx.event_time.iloc[0].strftime("%Y-%m-%d %H:%M:%S")
    assert (tmp_path / "customers.csv").is_file()
