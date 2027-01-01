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


# --- Corrections de la revue de Ruben (PR 61) ---

def test_invalid_date_is_rejected_on_score():
    req = load("score-request.bytemarket") | {"timestampIso": "2026-13-45T99:00:00Z"}
    r = client.post("/v1/score", json=req, headers=HEADERS)
    assert r.status_code == 422
    assert "timestampIso" in r.json()["detail"]


def test_invalid_date_is_rejected_on_feedback():
    fb = load("feedback-request.psp-captured") | {"occurredAt": "pas-une-date"}
    r = client.post("/v1/feedback", json=fb, headers=HEADERS)
    assert r.status_code == 422
    assert "occurredAt" in r.json()["detail"]


def test_errors_never_echo_the_received_value():
    pan = "4111111111111111"
    for req in (load("score-request.bytemarket") | {"pan": pan},
                load("score-request.bytemarket") | {"cardBin6": pan}):
        r = client.post("/v1/score", json=req, headers=HEADERS)
        assert r.status_code == 422
        assert pan not in r.text


def test_api_refuses_to_start_without_token():
    import os
    import subprocess
    import sys
    env = {k: v for k, v in os.environ.items() if k != "INTERNAL_SERVICE_TOKEN"}
    for value in (None, "", "   "):
        if value is not None:
            env["INTERNAL_SERVICE_TOKEN"] = value
        p = subprocess.run([sys.executable, "-c", "import data.src.api.main"],
                           cwd=main.REPO_ROOT, env=env, capture_output=True, text=True)
        assert p.returncode != 0
        assert "INTERNAL_SERVICE_TOKEN" in p.stderr


def test_seller_must_belong_to_merchant():
    req = copy.deepcopy(load("score-request.bytemarket"))
    req["sellerSplits"][0]["sellerId"] = "merch_novatech_gear_house"
    r = client.post("/v1/score", json=req, headers=HEADERS)
    assert r.status_code == 422
    assert "merch_novatech_gear_house" in r.json()["detail"]


def test_same_currency_means_same_amount():
    req = load("score-request.bytemarket") | {"settlementAmountCents": 12000}
    assert client.post("/v1/score", json=req, headers=HEADERS).status_code == 422


def test_cumulative_refund_cannot_be_lower_than_this_refund():
    fb = load("feedback-request.partial-refund")
    fb = fb | {"cumulativeRefundedCents": fb["refundAmountCents"] - 1}
    assert client.post("/v1/feedback", json=fb, headers=HEADERS).status_code == 422


def test_bad_token_is_rejected_on_feedback():
    headers = HEADERS | {"Authorization": "Bearer mauvais-jeton"}
    r = client.post("/v1/feedback", json=load("feedback-request.psp-captured"), headers=headers)
    assert r.status_code == 401


def test_feedback_sent_twice_is_stored_once():
    fb = load("feedback-request.psp-captured") | {"feedbackId": "fb_" + "a" * 32}
    before = len(main.FEEDBACKS)
    for _ in range(2):
        r = client.post("/v1/feedback", json=fb, headers=HEADERS)
        assert r.status_code == 202
    assert len(main.FEEDBACKS) == before + 1


def obvious_fraud():
    """Carte et IP étrangères, livraison ailleurs, rafale d'achats, achat sans compte."""
    req = copy.deepcopy(load("score-request.bytemarket"))
    req.update(ipCountry="NG", cardCountry="BR", shippingCountry="RU", velocityTx1h=8,
               isGuestCheckout=True, buyerAccountAgeDays=None)
    return req


def test_obvious_fraud_goes_above_refusal_threshold():
    body = client.post("/v1/score", json=obvious_fraud(), headers=HEADERS).json()
    assert body["globalScore"] >= 85
    assert "CONSISTENT_GEO" not in body["reasonCodes"]
    assert "LOW_VELOCITY" not in body["reasonCodes"]


def test_single_alert_goes_to_manual_review_zone():
    req = load("score-request.bytemarket") | {"ipCountry": "DE"}
    body = client.post("/v1/score", json=req, headers=HEADERS).json()
    assert 30 < body["globalScore"] < 85


@pytest.mark.parametrize("pan", ["4111111111111111", "4111-1111-1111-1111", "4111 1111 1111 1111"])
def test_card_number_as_field_name_or_header_is_not_repeated(pan):
    req = load("score-request.bytemarket")
    r = client.post("/v1/score", json=req | {pan: "x"}, headers=HEADERS)
    assert r.status_code == 422
    assert pan not in r.text
    # Dans l'en-tête, que l'erreur vienne de l'en-tête lui-même ou du message.
    r = client.post("/v1/score", json=req | {"cvv": "x"}, headers=HEADERS | {"X-Correlation-Id": pan})
    assert r.status_code in (400, 422)
    assert pan not in r.text


def with_amount(cents):
    req = copy.deepcopy(load("score-request.bytemarket"))
    req["sellerSplits"][0]["grossCents"] += cents - req["amountCents"]
    return req | {"amountCents": cents, "settlementAmountCents": cents}


def test_weak_signals_alone_stay_acceptable():
    """Seuil d'acceptation donné en exemple par le contrat : 30."""
    guest = {"isGuestCheckout": True, "buyerAccountAgeDays": None}
    for req in (load("score-request.novatech-guest-checkout"), with_amount(60000), with_amount(60000) | guest):
        r = client.post("/v1/score", json=req, headers=HEADERS)
        assert r.status_code == 200, r.text
        assert r.json()["globalScore"] <= 30


@pytest.mark.parametrize("onboarded, expected", [
    ("2026-11-20", 80),  # 11 jours
    ("2026-09-17", 60),  # 75 jours
    ("2026-09-02", 10),  # 90 jours
])
def test_recent_seller_is_risky_for_90_days(onboarded, expected):
    req = copy.deepcopy(load("score-request.bytemarket"))  # paiement du 2026-12-01
    req["sellerSplits"][0]["sellerOnboardedAt"] = f"{onboarded}T09:00:00.000Z"
    body = client.post("/v1/score", json=req, headers=HEADERS).json()
    assert body["featureScores"]["seller_risk"] == expected


def test_low_velocity_needs_both_counters():
    req = load("score-request.bytemarket")
    for missing in ("velocityTx1h", "velocityTx24h"):
        partial = {k: v for k, v in req.items() if k != missing}
        assert "LOW_VELOCITY" not in client.post("/v1/score", json=partial, headers=HEADERS).json()["reasonCodes"]
    assert "LOW_VELOCITY" in client.post("/v1/score", json=req, headers=HEADERS).json()["reasonCodes"]
