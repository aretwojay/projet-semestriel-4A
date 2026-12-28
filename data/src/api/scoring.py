"""Score provisoire, calculé avec des règles simples.

Le vrai modèle (carte S2-10) remplacera la fonction score() :
même entrée (la requête du contrat), même sortie.
"""
from datetime import date


def seller_score(seller, today):
    """Un vendeur inscrit depuis moins de 60 jours est jugé risqué."""
    age_days = (today - date.fromisoformat(seller["sellerOnboardedAt"][:10])).days
    if age_days < 60:
        return 60, ["NEW_SELLER_HIGH_VOLUME"]
    return 10, []


def score(req):
    today = date.fromisoformat(req["timestampIso"][:10])
    codes = []

    # Un score de 0 à 100 par famille de données.
    amount = 60 if req["amountCents"] >= 50000 else 10
    if amount > 10:
        codes.append("AMOUNT_ABOVE_MERCHANT_AVG")

    country = 5
    if req["ipCountry"] != req["billingCountry"]:
        country += 40
        codes.append("IP_BILLING_MISMATCH")
    if req["cardCountry"] != req["ipCountry"]:
        country += 25
        codes.append("CARD_IP_MISMATCH")

    velocity = 70 if (req.get("velocityTx1h") or 0) >= 5 else 10
    if velocity > 10:
        codes.append("HIGH_VELOCITY_CARD")

    new_account = req["isGuestCheckout"] or req["buyerAccountAgeDays"] < 7
    history = 45 if new_account else 10
    if new_account:
        codes.append("NEW_ACCOUNT")

    # Un score par vendeur du panier (angle B).
    sellers = []
    for s in req["sellerSplits"]:
        value, seller_codes = seller_score(s, today)
        sellers.append({"sellerId": s["sellerId"], "score": value})
        codes += [c for c in seller_codes if c not in codes]

    families = {
        "amount": amount,
        "country": min(country, 100),
        "device": 10,  # pas encore de signal appareil sans historique
        "velocity": velocity,
        "history": history,
        "seller_risk": max(s["score"] for s in sellers),
    }
    # Score global : moyenne des familles.
    global_score = round(sum(families.values()) / len(families))

    return {
        "globalScore": global_score,
        "featureScores": families,
        "sellerRiskScores": sellers,
        "reasonCodes": codes or ["CONSISTENT_GEO", "LOW_VELOCITY"],
    }
