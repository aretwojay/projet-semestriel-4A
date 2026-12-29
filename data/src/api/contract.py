"""Vérifie qu'un message respecte le contrat Dev-Data.

1. les schémas JSON du contrat (champs obligatoires, types, champs interdits) ;
2. quelques règles métier de la section 4.5 que les schémas ne voient pas.
"""
import json
from pathlib import Path

from jsonschema import Draft202012Validator


class ContractError(Exception):
    """Message non conforme. slug = type d'erreur renvoyé aux devs."""

    def __init__(self, detail, slug="contract-violation"):
        super().__init__(detail)
        self.detail = detail
        self.slug = slug


def load_validator(contract_dir, name):
    path = Path(contract_dir, "schemas", f"{name}.schema.json")
    return Draft202012Validator(json.loads(path.read_text(encoding="utf-8")))


def check(validator, payload, major):
    version = str(payload.get("contractVersion", ""))
    if version.split(".")[0] != major:
        raise ContractError(f"version {version!r} non supportée", "contract-version-unsupported")
    error = next(iter(validator.iter_errors(payload)), None)
    if error:
        where = "/".join(str(p) for p in error.path) or "message"
        raise ContractError(f"{where} : {error.message}")


def check_score_rules(req):
    if sum(s["grossCents"] for s in req["sellerSplits"]) != req["amountCents"]:
        raise ContractError("la somme des parts vendeurs doit égaler amountCents")
    ids = [s["sellerId"] for s in req["sellerSplits"]]
    if len(ids) != len(set(ids)):
        raise ContractError("un vendeur apparaît deux fois dans le panier")


def check_feedback_rules(fb):
    reversals = fb.get("sellerReversals") or []
    if reversals and sum(r["grossRefundCents"] for r in reversals) != fb["refundAmountCents"]:
        raise ContractError("la somme des sellerReversals doit égaler refundAmountCents")
