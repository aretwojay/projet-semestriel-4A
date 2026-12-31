"""Vérifie qu'un message respecte le contrat Dev-Data.

1. les schémas JSON du contrat (champs obligatoires, types, formats, champs interdits) ;
2. les règles métier de la section 4.5 que les schémas ne voient pas.

Les messages d'erreur citent le champ et la règle, jamais la valeur reçue :
une valeur peut être une donnée sensible envoyée par erreur (numéro de carte...).
"""
import json
import re
from pathlib import Path

from jsonschema import Draft202012Validator

FORMAT_CHECKER = Draft202012Validator.FORMAT_CHECKER

# Référentiel de la section 2 du contrat : vendeur -> marchand.
SELLER_MERCHANT = {f"seller_{i:02d}": "merch_bytemarket" for i in range(1, 14)}
SELLER_MERCHANT["merch_novatech_gear_house"] = "merch_novatech_gear"


class ContractError(Exception):
    """Message non conforme. slug = type d'erreur renvoyé aux devs."""

    def __init__(self, detail, slug="contract-violation"):
        super().__init__(detail)
        self.detail = detail
        self.slug = slug


def load_validator(contract_dir, name):
    # Sans le paquet rfc3339-validator, jsonschema ignore les dates sans prévenir.
    if FORMAT_CHECKER.conforms("pas-une-date", "date-time"):
        raise RuntimeError("contrôle des dates inactif : installer rfc3339-validator")
    path = Path(contract_dir, "schemas", f"{name}.schema.json")
    schema = json.loads(path.read_text(encoding="utf-8"))
    return Draft202012Validator(schema, format_checker=FORMAT_CHECKER)


def describe(error):
    """Décrit une erreur de schéma sans recopier la valeur reçue."""
    where = "/".join(str(p) for p in error.path) or "message"
    if error.validator == "additionalProperties" and isinstance(error.instance, dict):
        allowed = set(error.schema.get("properties", {}))
        # Le nom du champ vient de l'émetteur : on ne le cite que s'il n'a que des lettres.
        extra = sorted(k for k in error.instance if k not in allowed and re.fullmatch("[A-Za-z_]{1,40}", k))
        return f"{where} : champ(s) non autorisé(s)" + (f" : {', '.join(extra)}" if extra else "")
    if error.validator == "required":
        missing = [k for k in error.validator_value if k not in error.instance]
        return f"{where} : champ(s) obligatoire(s) manquant(s) : {', '.join(missing)}"
    if error.validator == "format":
        return f"{where} : format {error.validator_value} invalide"
    return f"{where} : règle '{error.validator}' non respectée"


def check(validator, payload, major):
    version = str(payload.get("contractVersion", ""))
    if version.split(".")[0] != major:
        raise ContractError(f"contractVersion : version majeure {major} attendue",
                            "contract-version-unsupported")
    error = next(iter(validator.iter_errors(payload)), None)
    if error:
        raise ContractError(describe(error))


def check_score_rules(req):
    """Invariants 1, 2 et 4 de la section 4.5."""
    if sum(s["grossCents"] for s in req["sellerSplits"]) != req["amountCents"]:
        raise ContractError("la somme des parts vendeurs doit égaler amountCents")
    ids = [s["sellerId"] for s in req["sellerSplits"]]
    if len(ids) != len(set(ids)):
        raise ContractError("un vendeur apparaît deux fois dans le panier")
    for seller in ids:
        owner = SELLER_MERCHANT.get(seller)
        if owner and owner != req["merchantId"]:
            raise ContractError(f"le vendeur {seller} n'appartient pas au marchand {req['merchantId']}")
    if req["currency"] == req["settlementCurrency"] and req["settlementAmountCents"] != req["amountCents"]:
        raise ContractError("même devise : settlementAmountCents doit égaler amountCents")


def check_feedback_rules(fb):
    """Invariants 8 et 10 (partie contrôlable sur un seul message) de la section 4.5."""
    reversals = fb.get("sellerReversals") or []
    if reversals and sum(r["grossRefundCents"] for r in reversals) != fb["refundAmountCents"]:
        raise ContractError("la somme des sellerReversals doit égaler refundAmountCents")
    if fb["cumulativeRefundedCents"] < fb["refundAmountCents"]:
        raise ContractError("cumulativeRefundedCents doit être >= refundAmountCents")
