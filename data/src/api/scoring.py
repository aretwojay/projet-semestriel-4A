"""Score provisoire, calculé avec des règles simples (rules-0.2.0).

Le vrai modèle (carte S2-10) remplacera la fonction score() :
même entrée (la requête du contrat), même sortie.

Chaque famille reçoit un score de 0 à 100. Le score global suit la famille
la plus risquée, plus 10 points par alerte forte supplémentaire (famille >= 50).
Une moyenne noierait une alerte forte dans les familles calmes.
"""
from datetime import date

ALERT = 50          # une famille à 50 ou plus est une alerte forte
BONUS = 10          # points ajoutés par alerte forte en plus de la première


def seller_score(seller, today):
    """Plus un vendeur est récent, plus il est risqué."""
    age_days = (today - date.fromisoformat(seller["sellerOnboardedAt"][:10])).days
    if age_days < 30:
        return 80, ["NEW_SELLER_HIGH_VOLUME", "HIGH_SELLER_RISK"]
    if age_days < 60:
        return 60, ["NEW_SELLER_HIGH_VOLUME"]
    return 10, []


def score(req):
    today = date.fromisoformat(req["timestampIso"][:10])
    codes = []

    # Signal faible dès 500, alerte forte dès 1 000 (paniers moyens : 89 et 129 EUR).
    amount = 60 if req["amountCents"] >= 100000 else 25 if req["amountCents"] >= 50000 else 10
    if amount > 10:
        codes.append("AMOUNT_ABOVE_MERCHANT_AVG")

    country = 5
    if req["ipCountry"] != req["billingCountry"]:
        country += 40
        codes.append("IP_BILLING_MISMATCH")
    if req["cardCountry"] != req["ipCountry"]:
        country += 25
        codes.append("CARD_IP_MISMATCH")
    if req["shippingCountry"] != req["billingCountry"]:
        country += 15
        codes.append("SHIPPING_BILLING_MISMATCH")

    tx_1h = req.get("velocityTx1h") or 0
    tx_24h = req.get("velocityTx24h") or 0
    if tx_1h >= 5:
        velocity = 80
    elif tx_1h >= 3 or tx_24h >= 10:
        velocity = 50
    else:
        velocity = 10
    if velocity > 10:
        codes.append("HIGH_VELOCITY_CARD")

    new_account = req["isGuestCheckout"] or req["buyerAccountAgeDays"] < 7
    history = 25 if new_account else 10  # signal faible : ne suffit pas pour une revue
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
    alerts = sum(1 for v in families.values() if v >= ALERT)
    global_score = min(100, max(families.values()) + BONUS * max(0, alerts - 1))

    # Signaux rassurants, seulement s'ils sont vrais.
    if req["ipCountry"] == req["billingCountry"] == req["cardCountry"] == req["shippingCountry"]:
        codes.append("CONSISTENT_GEO")
    counters_sent = req.get("velocityTx1h") is not None and req.get("velocityTx24h") is not None
    if counters_sent and tx_1h <= 1 and tx_24h < 10:
        codes.append("LOW_VELOCITY")

    return {
        "globalScore": global_score,
        "featureScores": families,
        "sellerRiskScores": sellers,
        "reasonCodes": codes[:10],
    }
