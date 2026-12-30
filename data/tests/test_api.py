"""Tests de contrat de l'API de scoring : rejoue les exemples du contrat."""
import copy
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from data.src.api import contract, main
from data.src.api.main import app

EXAMPLES = Path(main.CONTRACT_DIR, "examples")
HEADERS = {"Authorization": f"Bearer {main.TOKEN}", "X-Correlation-Id": "corr_test_0001"}
client = TestClient(app)


def load(name):
    return json.loads((EXAMPLES / f"{name}.json").read_text(encoding="utf-8"))


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["service"] == "byte-fraud-engine"


@pytest.mark.parametrize("name", ["score-request.bytemarket", "score-request.novatech-guest-checkout"])
def test_score_examples_give_a_valid_response(name):
    req = load(name)
    r = client.post("/v1/score", json=req, headers=HEADERS)
    assert r.status_code == 200, r.text
    body = r.json()
    # La réponse respecte elle-même le schéma du contrat.
    response_schema = contract.load_validator(main.CONTRACT_DIR, "score-response")
    assert not list(response_schema.iter_errors(body))
    # Invariants 6 et 7 : un score par vendeur, seller_risk = max.
    assert [s["sellerId"] for s in body["sellerRiskScores"]] == [s["sellerId"] for s in req["sellerSplits"]]
    assert body["featureScores"]["seller_risk"] == max(s["score"] for s in body["sellerRiskScores"])
    assert body["transactionId"] == req["transactionId"]


@pytest.mark.parametrize("field", ["pan", "buyerEmail", "cvv"])
def test_pii_is_rejected(field):
    req = load("score-request.bytemarket") | {field: "x"}
    r = client.post("/v1/score", json=req, headers=HEADERS)
    assert r.status_code == 422
    assert r.json()["type"].endswith("contract-violation")


def test_missing_required_field_is_rejected():
    req = load("score-request.bytemarket")
    del req["cardCountry"]
    assert client.post("/v1/score", json=req, headers=HEADERS).status_code == 422


def test_wrong_major_version_is_rejected():
    req = load("score-request.bytemarket") | {"contractVersion": "2.0.0"}
    r = client.post("/v1/score", json=req, headers=HEADERS)
    assert r.status_code == 422
    assert r.json()["type"].endswith("contract-version-unsupported")


def test_split_sum_invariant():
    req = copy.deepcopy(load("score-request.bytemarket"))
    req["sellerSplits"][0]["grossCents"] += 1
    assert client.post("/v1/score", json=req, headers=HEADERS).status_code == 422


def test_auth_and_correlation_are_required():
    req = load("score-request.bytemarket")
    assert client.post("/v1/score", json=req, headers={"X-Correlation-Id": "corr_test_0001"}).status_code == 401
    assert client.post("/v1/score", json=req, headers={"Authorization": HEADERS["Authorization"]}).status_code == 400


@pytest.mark.parametrize("name", sorted(p.stem for p in EXAMPLES.glob("feedback-request.*.json")))
def test_feedback_examples_are_accepted(name):
    r = client.post("/v1/feedback", json=load(name), headers=HEADERS)
    assert r.status_code == 202, r.text


def test_feedback_is_idempotent():
    fb = load("feedback-request.psp-captured")
    first = client.post("/v1/feedback", json=fb, headers=HEADERS)
    second = client.post("/v1/feedback", json=fb, headers=HEADERS)
    assert first.status_code == second.status_code == 202
    assert fb["feedbackId"] in main.FEEDBACKS


# --- S2-11 : un paiement normal et un paiement suspect ---

def suspicious_payment():
    """Paiement de l'exemple ByteMarket, transformé en paiement suspect :
    carte et IP étrangères, rafale d'achats, achat sans compte."""
    req = copy.deepcopy(load("score-request.bytemarket"))
    req.update(ipCountry="NG", cardCountry="BR", velocityTx1h=8,
               isGuestCheckout=True, buyerAccountAgeDays=None)
    return req


def test_normal_payment_gets_a_low_score():
    body = client.post("/v1/score", json=load("score-request.bytemarket"), headers=HEADERS).json()
    assert body["globalScore"] < 30
    assert body["reasonCodes"] == ["CONSISTENT_GEO", "LOW_VELOCITY"]


def test_suspicious_payment_gets_a_higher_score():
    normal = client.post("/v1/score", json=load("score-request.bytemarket"), headers=HEADERS).json()
    r = client.post("/v1/score", json=suspicious_payment(), headers=HEADERS)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["globalScore"] > normal["globalScore"]
    for code in ["IP_BILLING_MISMATCH", "CARD_IP_MISMATCH", "HIGH_VELOCITY_CARD", "NEW_ACCOUNT"]:
        assert code in body["reasonCodes"]


def test_bad_token_is_rejected():
    req = load("score-request.bytemarket")
    headers = HEADERS | {"Authorization": "Bearer mauvais-jeton"}
    r = client.post("/v1/score", json=req, headers=headers)
    assert r.status_code == 401
    assert r.json()["type"].endswith("unauthorized")


def test_latency_is_reported():
    body = client.post("/v1/score", json=load("score-request.bytemarket"), headers=HEADERS).json()
    assert 0 <= body["latencyMs"] < 150
