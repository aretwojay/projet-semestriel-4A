"""Mesure la vitesse de l'API de scoring (carte S2-11).

Envoie des paiements à POST /v1/score à un rythme fixe (50 par seconde par
défaut, comme dans le contrat), chronomètre chaque réponse, puis affiche
p50, p95, p99 et le taux d'erreur.

Seuils du contrat (section 5) : p95 <= 150 ms, p99 <= 220 ms, 0 % d'erreur.

Usage, depuis la racine du dépôt, avec l'API lancée :
    python data/scripts/mesure_vitesse_api.py --url http://localhost:8000 --nombre 1000
"""
import argparse
import os
import asyncio
import copy
import json
import statistics
import time
import uuid
from pathlib import Path

import httpx

EXEMPLES = Path("docs/contracts/dev-data-v1/examples")
P95_MAX_MS = 150
P99_MAX_MS = 220


def paiements():
    """Les 2 exemples du contrat, plus une version suspecte de chacun."""
    bases = [json.loads(p.read_text(encoding="utf-8"))
             for p in sorted(EXEMPLES.glob("score-request.*.json"))]
    suspects = []
    for b in bases:
        s = copy.deepcopy(b)
        s.update(ipCountry="NG", cardCountry="BR", velocityTx1h=8, isGuestCheckout=True,
                 buyerAccountAgeDays=None)
        suspects.append(s)
    return bases + suspects


def centile(valeurs, p):
    """Centile p (0-100) : la valeur sous laquelle se trouvent p % des mesures."""
    valeurs = sorted(valeurs)
    rang = max(0, round(p / 100 * len(valeurs) + 0.5) - 1)
    return valeurs[min(rang, len(valeurs) - 1)]


async def envoyer(client, url, jeton, req, temps, erreurs, latences_moteur):
    req = req | {"transactionId": f"tx_{uuid.uuid4().hex}"}
    entetes = {"Authorization": f"Bearer {jeton}",
               "X-Correlation-Id": f"bench_{uuid.uuid4().hex[:16]}"}
    debut = time.perf_counter()
    try:
        r = await client.post(f"{url}/v1/score", json=req, headers=entetes)
        temps.append((time.perf_counter() - debut) * 1000)
        if r.status_code != 200:
            erreurs.append(r.status_code)
        else:
            latences_moteur.append(r.json()["latencyMs"])
    except httpx.HTTPError as e:
        temps.append((time.perf_counter() - debut) * 1000)
        erreurs.append(type(e).__name__)


async def mesurer(url, jeton, nombre, rythme):
    corps = paiements()
    temps, erreurs, latences_moteur = [], [], []
    async with httpx.AsyncClient(timeout=5) as client:
        await client.get(f"{url}/health")  # échauffement
        taches = []
        debut = time.perf_counter()
        for i in range(nombre):
            # Rythme fixe : la requête i part à i / rythme secondes.
            attente = debut + i / rythme - time.perf_counter()
            if attente > 0:
                await asyncio.sleep(attente)
            taches.append(asyncio.create_task(
                envoyer(client, url, jeton, corps[i % len(corps)], temps, erreurs, latences_moteur)))
        await asyncio.gather(*taches)
        duree = time.perf_counter() - debut
    return {
        "requetes": nombre,
        "rythme_demande_par_s": rythme,
        "rythme_obtenu_par_s": round(nombre / duree, 1),
        "p50_ms": round(statistics.median(temps), 1),
        "p95_ms": round(centile(temps, 95), 1),
        "p99_ms": round(centile(temps, 99), 1),
        "max_ms": round(max(temps), 1),
        "taux_erreur_pct": round(100 * len(erreurs) / nombre, 2),
        "calcul_moteur_p95_ms": round(centile(latences_moteur, 95), 2) if latences_moteur else None,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--url", default="http://localhost:8000")
    parser.add_argument("--jeton", default=os.getenv("INTERNAL_SERVICE_TOKEN", ""),
                        help="jeton de l'API (par défaut : INTERNAL_SERVICE_TOKEN)")
    parser.add_argument("--nombre", type=int, default=1000)
    parser.add_argument("--rythme", type=float, default=50, help="requêtes par seconde")
    parser.add_argument("--sortie", help="fichier JSON où écrire les résultats")
    args = parser.parse_args()

    res = asyncio.run(mesurer(args.url.rstrip("/"), args.jeton, args.nombre, args.rythme))
    ok = res["p95_ms"] <= P95_MAX_MS and res["p99_ms"] <= P99_MAX_MS and res["taux_erreur_pct"] == 0
    res["conforme_au_contrat"] = ok

    for cle, valeur in res.items():
        print(f"{cle:24} {valeur}")
    print("\nRésultat :", "OK, conforme au contrat" if ok else "NON CONFORME au contrat")
    if args.sortie:
        Path(args.sortie).write_text(json.dumps(res, indent=2, ensure_ascii=False), encoding="utf-8")
    raise SystemExit(0 if ok else 1)


if __name__ == "__main__":
    main()
