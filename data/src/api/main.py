"""API de scoring de l'équipe Data : GET /health, POST /v1/score, POST /v1/feedback.

Lancer depuis la racine du dépôt :  uvicorn data.src.api.main:app --port 8000
"""
import json
import os
import re
import time
import uuid
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from . import contract, scoring

# Réglages (variables d'environnement)
REPO_ROOT = Path(__file__).resolve().parents[3]
TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "").strip()
if not TOKEN:
    # Pas de jeton par défaut : l'API refuse de démarrer plutôt que d'être ouverte.
    raise RuntimeError("INTERNAL_SERVICE_TOKEN est vide ou absent : l'API ne démarre pas")
CONTRACT_DIR = os.getenv("CONTRACT_DIR", str(REPO_ROOT / "docs/contracts/dev-data-v1"))
CONTRACT_VERSION = os.getenv("CONTRACT_VERSION", "1.0.0")
MODEL_VERSION = os.getenv("MODEL_VERSION", "rules-0.2.0")

SCORE_SCHEMA = contract.load_validator(CONTRACT_DIR, "score-request")
FEEDBACK_SCHEMA = contract.load_validator(CONTRACT_DIR, "feedback-request")
CORRELATION_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")

app = FastAPI(title="Byte fraud engine (Data)")

# Journal en mémoire. Ira dans PostgreSQL Data (carte S2-01).
SCORINGS = {}
FEEDBACKS = {}


def error(status, slug, detail, corr):
    """Erreur au format Problem Details du contrat."""
    # Un X-Correlation-Id invalide, ou qui ressemble à un numéro de carte, n'est pas recopié.
    if not CORRELATION_ID.match(corr) or re.fullmatch(r"\d{13,19}", re.sub("[-_]", "", corr)):
        corr = ""
    body = {"type": f"https://byte.dev/problems/{slug}", "title": slug,
            "status": status, "detail": detail, "correlationId": corr}
    return JSONResponse(body, status_code=status, media_type="application/problem+json")


async def read_message(request, validator, rules):
    """Contrôles communs. Renvoie (message, corr, None) ou (None, corr, erreur)."""
    corr = request.headers.get("x-correlation-id", "")
    if not CORRELATION_ID.match(corr):
        return None, corr, error(400, "bad-request", "X-Correlation-Id manquant ou invalide", corr)
    if request.headers.get("authorization") != f"Bearer {TOKEN}":
        return None, corr, error(401, "unauthorized", "jeton manquant ou invalide", corr)
    try:
        message = json.loads(await request.body())
    except ValueError:
        return None, corr, error(400, "bad-request", "JSON malformé", corr)
    if not isinstance(message, dict):
        return None, corr, error(400, "bad-request", "un objet JSON est attendu", corr)
    try:
        contract.check(validator, message, CONTRACT_VERSION.split(".")[0])
        rules(message)
    except contract.ContractError as e:
        return None, corr, error(422, e.slug, e.detail, corr)
    return message, corr, None


@app.get("/health")
def health():
    return {"status": "ok", "service": "byte-fraud-engine",
            "contractVersion": CONTRACT_VERSION, "modelVersion": MODEL_VERSION}


@app.post("/v1/score")
async def score(request: Request):
    start = time.perf_counter()
    req, corr, err = await read_message(request, SCORE_SCHEMA, contract.check_score_rules)
    if err:
        return err
    scoring_id = "sc_" + uuid.uuid4().hex
    response = {
        "contractVersion": CONTRACT_VERSION,
        "scoringId": scoring_id,
        "transactionId": req["transactionId"],
        **scoring.score(req),
        "modelVersion": MODEL_VERSION,
        "latencyMs": round((time.perf_counter() - start) * 1000, 2),
    }
    SCORINGS[scoring_id] = {"request": req, "response": response}
    return response


@app.post("/v1/feedback", status_code=202)
async def feedback(request: Request):
    fb, corr, err = await read_message(request, FEEDBACK_SCHEMA, contract.check_feedback_rules)
    if err:
        return err
    FEEDBACKS.setdefault(fb["feedbackId"], fb)  # même feedbackId deux fois = un seul enregistrement
    return {"accepted": True, "feedbackId": fb["feedbackId"]}
