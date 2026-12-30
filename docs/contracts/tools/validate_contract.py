"""Validation du contrat Dev <-> Data (v1.x).

Usage (depuis la racine du dépôt) : python docs/contracts/tools/validate_contract.py docs/contracts
Dépendances : pip install pyyaml jsonschema openapi-spec-validator

Vérifie : l'OpenAPI 3.1, l'identité YAML <-> schémas JSON, les exemples, les
règles conditionnelles des schémas et les invariants métier de la section 4.5.
"""
import copy, json, pathlib, sys
import yaml
from jsonschema import Draft202012Validator, FormatChecker
from openapi_spec_validator import validate

d = pathlib.Path(sys.argv[1])
VERSION = "1.0.0"
ok = True


def check(label, cond):
    global ok
    print(f"{'OK    ' if cond else 'ECHEC '} {label}")
    ok &= bool(cond)


spec = yaml.safe_load(open(d / f"fraud-engine-contract-v{VERSION}.yaml", encoding="utf-8"))
validate(spec)
print("OpenAPI 3.1 (contrat fraude) : valide")
public_spec = yaml.safe_load(open(d / "openapi-public-v1.yaml", encoding="utf-8"))
validate(public_spec)
print("OpenAPI 3.1 (API publique) : valide")
comps = spec["components"]["schemas"]


def inline(node):
    if isinstance(node, dict):
        if "$ref" in node:
            return inline(copy.deepcopy(comps[node["$ref"].split("/")[-1]]))
        return {k: inline(v) for k, v in node.items() if k != "example"}
    if isinstance(node, list):
        return [inline(x) for x in node]
    return node


NAMES = {"score-request": "FraudScoringRequest", "score-response": "FraudScoringResponse",
         "feedback-request": "FraudFeedbackRequest"}
V = {}
for n, comp in NAMES.items():
    s = json.load(open(d / "dev-data-v1/schemas" / f"{n}.schema.json", encoding="utf-8"))
    Draft202012Validator.check_schema(s)
    body = {k: v for k, v in s.items() if k not in ("$schema", "$id", "title")}
    check(f"schéma JSON {n} identique au composant YAML {comp}", body == inline(comps[comp]))
    V[n] = Draft202012Validator(s, format_checker=FormatChecker())


def valid(kind, doc):
    return not list(V[kind].iter_errors(doc))


ex = {}
for f in sorted((d / "dev-data-v1/examples").glob("*.json")):
    kind = next(k for k in NAMES if f.name.startswith(k))
    doc = json.load(open(f, encoding="utf-8"))
    ex[f.name] = doc
    errs = list(V[kind].iter_errors(doc))
    check(f"exemple {f.name}" + ("" if not errs else f" : {errs[0].message}"), not errs)
    check(f"  contractVersion = {VERSION}", doc["contractVersion"] == VERSION)
    # invariants métier (section 4.5)
    if kind == "score-request":
        ids = [s["sellerId"] for s in doc["sellerSplits"]]
        check("  somme sellerSplits = amountCents", sum(s["grossCents"] for s in doc["sellerSplits"]) == doc["amountCents"])
        check("  sellerId uniques dans le panier", len(ids) == len(set(ids)))
        if doc["currency"] == doc["settlementCurrency"]:
            check("  même devise => settlementAmountCents = amountCents", doc["settlementAmountCents"] == doc["amountCents"])
    if kind == "score-response":
        check("  seller_risk = max(sellerRiskScores)",
              doc["featureScores"]["seller_risk"] == max(s["score"] for s in doc["sellerRiskScores"]))
    if kind == "feedback-request":
        rev = sum(s["grossRefundCents"] for s in doc.get("sellerReversals", []))
        check("  somme sellerReversals = refundAmountCents", rev == doc["refundAmountCents"])
        check("  cumulativeRefundedCents >= refundAmountCents", doc["cumulativeRefundedCents"] >= doc["refundAmountCents"])

# cohérence requête <-> réponse sur le cas nominal
req, res = ex["score-request.bytemarket.json"], ex["score-response.low-risk.json"]
check("cas nominal : un sellerRiskScores par vendeur du panier",
      sorted(s["sellerId"] for s in req["sellerSplits"]) == sorted(s["sellerId"] for s in res["sellerRiskScores"]))
# suite de remboursements : le cumul progresse
p1, p2 = ex["feedback-request.partial-refund.json"], ex["feedback-request.second-partial-refund.json"]
check("deux remboursements partiels : cumul = somme des opérations",
      p2["cumulativeRefundedCents"] == p1["cumulativeRefundedCents"] + p2["refundAmountCents"])

# cas qui doivent être rejetés par les schémas
def mutate(base, **kw):
    doc = copy.deepcopy(base)
    for k, v in kw.items():
        if v is ...:
            doc.pop(k, None)
        else:
            doc[k] = v
    return doc


guest = ex["score-request.novatech-guest-checkout.json"]
fb = ex["feedback-request.psp-captured.json"]
refund = ex["feedback-request.partial-refund.json"]
cases = [
    ("score-request", mutate(req, pan="4111111111111111"), False, "champ interdit pan"),
    ("score-request", mutate(req, buyerEmail="a@b.fr"), False, "champ interdit buyerEmail"),
    ("score-request", mutate(req, cvv="123"), False, "champ interdit cvv"),
    ("score-request", mutate(req, cardCountry=...), False, "cardCountry manquant"),
    ("score-request", mutate(req, velocityTx1h=..., velocityTx24h=...), True, "vélocité absente (optionnelle)"),
    ("score-request", mutate(req, contractVersion="1.3.0"), True, "version 1.3.0 acceptée (MINOR)"),
    ("score-request", mutate(req, contractVersion="2.0.0"), False, "version 2.0.0 rejetée (MAJOR)"),
    ("score-request", mutate(req, merchantId="bytemarket"), False, "merchantId hors motif"),
    ("score-request", mutate(req, merchantId="merch_new_shop"), True, "nouveau marchand accepté"),
    ("score-request", mutate(guest, buyerAccountAgeDays=30), False, "invité avec ancienneté de compte"),
    ("score-request", mutate(req, buyerAccountAgeDays=None), False, "compte acheteur sans ancienneté"),
    ("score-request", mutate(req, isMarketplace=False), False, "vente directe avec 3 vendeurs"),
    ("feedback-request", mutate(refund, sellerReversals=...), False, "REFUND_SETTLED sans sellerReversals"),
    ("feedback-request", mutate(refund, refundAmountCents=0), False, "REFUND_SETTLED à 0"),
    ("feedback-request", mutate(refund, refundReason=None), False, "REFUND_SETTLED sans refundReason"),
    ("feedback-request", mutate(fb, refundAmountCents=500), False, "montant remboursé hors REFUND_SETTLED"),
    ("feedback-request", mutate(fb, disputeOutcome="LOST"), False, "issue de contestation sans contestation"),
    ("feedback-request", mutate(fb, disputed=True), False, "contestation sans motif ni montant"),
    ("feedback-request", mutate(fb, eventType="DISPUTE_OPENED"), False, "DISPUTE_OPENED avec disputed = false"),
    ("feedback-request", mutate(fb, scoringId=None), False, "scoringId null hors mode dégradé"),
    ("feedback-request", mutate(ex["feedback-request.degraded-mode.json"],
                                scoringId="sc_5f2c9a1b7d3e4f60a8b9c0d1e2f3a4b5"), False, "scoringId en mode dégradé"),
    ("feedback-request", mutate(fb, refundedCents=0), False, "ancien champ obsolète refundedCents"),
]
for kind, doc, expected, label in cases:
    got = valid(kind, doc)
    check(f"{'accepté' if expected else 'rejeté '} : {label}", got == expected)

print("\nTOUT EST VALIDE" if ok else "\nDES CONTRÔLES ÉCHOUENT")
sys.exit(0 if ok else 1)
