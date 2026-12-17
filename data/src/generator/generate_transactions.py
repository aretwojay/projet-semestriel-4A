#!/usr/bin/env python3
import argparse
import hashlib
import hmac
import os
import pathlib

import numpy as np
import pandas as pd

FMT = "%Y-%m-%d %H:%M:%S"
DATA_ROOT = pathlib.Path(__file__).resolve().parents[2]  # dossier data/
PSEUDO_KEY = os.environ.get("PSEUDO_KEY", "cle-de-demo-a-ne-jamais-utiliser-en-prod").encode()

TX_COLUMNS = ["transaction_id", "merchant_id", "seller_id", "customer_id", "event_time", "amount", "currency",
              "card_hash", "card_country", "ip_hash", "ip_country", "device_hash", "email_hash",
              "shipping_country", "shipping_address_hash", "is_fraud", "fraud_scenario", "label_available_at"]

MERCHANT_CFG = {
    "M01": {"share": 0.60, "sigma": 0.7, "max_amount": 1200, "season": {11: 2.0, 12: 2.2, 1: 1.5, 6: 1.3, 7: 1.3}},
    "M02": {"share": 0.40, "sigma": 0.5, "max_amount": 400, "season": {6: 1.6, 7: 2.0, 8: 1.8, 12: 1.6, 3: 1.2}},
}
DEFAULT_CFG = {"share": 0.25, "sigma": 0.6, "max_amount": 1000, "season": {}}
SELLER_MULT = {"V01": 1.6, "V02": 0.5, "V03": 0.4, "V04": 0.6, "V05": 0.7, "V06": 1.5, "V07": 0.5,
               "T01": 1.2, "T02": 1.4, "T03": 0.8, "T04": 2.0}
SPIKY_SELLERS = {"V05": (11, 20, 5.0)}
HONEST_PHASE = {"fake_seller": (1, 21), "phantom_sales": (1, 60), "collusion": (1, 14)}
SCENARIO_SHARE = {"fake_seller": 0.17, "phantom_sales": 0.12, "collusion": 0.15, "card_testing": 0.22,
                  "stolen_card": 0.14, "account_takeover": 0.08, "friendly_fraud": 0.12}
SELLER_SCENARIOS = ("fake_seller", "phantom_sales", "collusion")
CUSTOMER_COUNTRIES = (["FR", "BE", "DE", "ES", "GB"], [.65, .12, .08, .07, .08])
HOUR_W = np.array([1, 1, 1, 1, 1, 2, 3, 4, 5, 6, 6, 7, 7, 6, 6, 6, 6, 7, 8, 9, 9, 8, 5, 3], dtype=float)
HOUR_P = HOUR_W / HOUR_W.sum()


def hh(prefix, value):
    return hmac.new(PSEUDO_KEY, f"{prefix}:{value}".encode(), hashlib.sha256).hexdigest()[:24]


def split(count, size):
    out = [size] * (count // size)
    if count % size:
        out.append(count % size)
    return out


def allocate(total, shares):
    raw = {k: total * v for k, v in shares.items()}
    out = {k: int(v) for k, v in raw.items()}
    for k in sorted(raw, key=lambda k: raw[k] - out[k], reverse=True)[: total - sum(out.values())]:
        out[k] += 1
    if total >= len(shares):
        for k in [k for k, v in out.items() if v == 0]:
            out[max(out, key=out.get)] -= 1
            out[k] = 1
    return out


def customer_record(rng, cid, created_at, country):
    two_cards = rng.random() < 0.2
    return {"customer_id": cid, "created_at": pd.Timestamp(created_at).floor("s"), "country": country,
            "card_a": hh("card", f"{cid}-0"), "card_b": hh("card", f"{cid}-1") if two_cards else "",
            "device": hh("dev", cid), "device2": hh("dev", cid + "-b"), "email": hh("mail", cid),
            "addr": hh("addr", cid), **{f"ip{k}": hh("ip", f"{cid}-{k}") for k in range(3)}}


def make_row(rng, c, mid, sid, when, amount, **kw):
    card = c["card_b"] if (c["card_b"] and rng.random() < .5) else c["card_a"]
    row = {"merchant_id": mid, "seller_id": sid, "customer_id": c["customer_id"], "event_time": when,
           "amount": round(float(amount), 2), "currency": "EUR", "card_hash": card, "card_country": c["country"],
           "ip_hash": c[f"ip{int(rng.integers(3))}"], "ip_country": c["country"], "device_hash": c["device"],
           "email_hash": c["email"], "shipping_country": c["country"], "shipping_address_hash": c["addr"],
           "is_fraud": 0, "fraud_scenario": "none", "label_days": np.nan}
    row.update(kw)
    return row


class Ctx:

    def __init__(self, rng, merchants, sellers, start, end, n_customers):
        self.rng, self.start, self.end = rng, start, end
        self.sellers = sellers.set_index("seller_id")
        self.mids = list(merchants.merchant_id)
        self.avg = dict(zip(merchants.merchant_id, merchants.avg_basket))
        w = np.array([MERCHANT_CFG.get(m, DEFAULT_CFG)["share"] for m in self.mids], dtype=float)
        self.share = w / w.sum()
        self.honest = {m: list(sellers[(sellers.merchant_id == m) & (sellers.seller_is_fraud == 0)].seller_id)
                       for m in self.mids}
        self.fraud_seller = {r.seller_fraud_scenario: r.seller_id for r in sellers.itertuples()
                             if r.seller_is_fraud == 1}
        self.uid, self.next_cid, self.new_customers = 0, 0, []
        lo, hi = start - pd.Timedelta(days=580), end - pd.Timedelta(days=75)
        created = lo + pd.to_timedelta(rng.integers(0, int((hi - lo).total_seconds()), n_customers), unit="s")
        countries = rng.choice(CUSTOMER_COUNTRIES[0], n_customers, p=CUSTOMER_COUNTRIES[1])
        recs = []
        for i in range(n_customers):
            self.next_cid += 1
            recs.append(customer_record(rng, f"C{self.next_cid:05d}", created[i], countries[i]))
        self.H = pd.DataFrame(recs).sort_values("created_at").reset_index(drop=True)
        self.created_ns = self.H.created_at.astype("datetime64[ns]").astype("int64").to_numpy()
        self.H_records = self.H.to_dict("records")

    def tag(self):
        self.uid += 1
        return self.uid

    def new_customer(self, created_at, country="FR"):
        self.next_cid += 1
        c = customer_record(self.rng, f"C{self.next_cid:05d}", created_at, country)
        self.new_customers.append(c)
        return c

    def pick_honest(self, when):
        k = int(np.searchsorted(self.created_ns, (when - pd.Timedelta(days=1)).value, side="right"))
        return self.H_records[int(self.rng.integers(max(k, 1)))]

    def pick_merchant(self, p_first=None):
        return self.mids[int(self.rng.choice(len(self.mids), p=self.share))]

    def pick_seller(self, mid, when):
        ok = [s for s in self.honest[mid] if self.sellers.loc[s, "registered_at"] <= when]
        w = np.array([self.sellers.loc[s, "monthly_sales_avg"] for s in ok], dtype=float)
        return ok[int(self.rng.choice(len(ok), p=w / w.sum()))]

    def random_ts(self, day, hour=None):
        h = int(self.rng.choice(24, p=HOUR_P)) if hour is None else hour
        return pd.Timestamp(day).normalize() + pd.Timedelta(hours=h, minutes=int(self.rng.integers(60)),
                                                            seconds=int(self.rng.integers(60)))

    def rand_day(self, lo, hi):
        lo, hi = max(lo, self.start + pd.Timedelta(days=1)), min(hi, self.end - pd.Timedelta(days=8))
        hi = max(hi, lo)
        return lo.normalize() + pd.Timedelta(days=int(self.rng.integers((hi - lo).days + 1)))

    def fraud_kw(self, scenario, lo, hi):
        return {"is_fraud": 1, "fraud_scenario": scenario, "label_days": int(self.rng.integers(lo, hi + 1))}


def build_normal(ctx, mid, seller_ids, when):
    rng, H, n = ctx.rng, ctx.H, len(when)
    cfg = MERCHANT_CFG.get(mid, DEFAULT_CFG)
    when_ns = np.asarray(when).astype("datetime64[ns]").astype("int64")
    k = np.searchsorted(ctx.created_ns, when_ns - 86_400 * 10**9, side="right")
    idx = (rng.random(n) * np.maximum(k, 1)).astype(int)
    ips = np.stack([H.ip0, H.ip1, H.ip2], axis=1).astype(object)
    mult = pd.Series(seller_ids).map(SELLER_MULT).fillna(1.0).to_numpy()
    amount = np.clip(rng.lognormal(np.log(ctx.avg[mid] * mult), cfg["sigma"]), 9, cfg["max_amount"]).round(2)
    country = H.country.to_numpy()[idx]
    two = (H.card_b.to_numpy()[idx] != "") & (rng.random(n) < .5)
    return pd.DataFrame({
        "merchant_id": mid, "seller_id": seller_ids, "customer_id": H.customer_id.to_numpy()[idx],
        "event_time": when, "amount": amount, "currency": "EUR",
        "card_hash": np.where(two, H.card_b.to_numpy()[idx], H.card_a.to_numpy()[idx]),
        "card_country": country, "ip_hash": ips[idx, rng.integers(0, 3, n)],
        "ip_country": np.where(rng.random(n) < .03, rng.choice(["FR", "ES", "IT", "PT"], n), country),
        "device_hash": np.where(rng.random(n) < .05, H.device2.to_numpy()[idx], H.device.to_numpy()[idx]),
        "email_hash": H.email.to_numpy()[idx],
        "shipping_country": np.where(rng.random(n) < .05, rng.choice(["FR", "BE", "DE"], n), country),
        "shipping_address_hash": H.addr.to_numpy()[idx],
        "is_fraud": 0, "fraud_scenario": "none", "label_days": np.nan})


def normal_transactions(ctx, n_normal, days):
    rng, parts = ctx.rng, []
    per_m = np.floor(n_normal * ctx.share).astype(int)
    per_m[0] += n_normal - per_m.sum()
    for mid, n_m in zip(ctx.mids, per_m):
        cfg = MERCHANT_CFG.get(mid, DEFAULT_CFG)
        S = ctx.sellers[ctx.sellers.merchant_id == mid]
        total_vol = S.monthly_sales_avg.sum() * 12
        for scn, sid in ctx.fraud_seller.items():
            if sid not in S.index:
                continue
            a, b = HONEST_PHASE[scn]
            reg = S.loc[sid, "registered_at"]
            k = min(max(3, round(n_m * S.loc[sid, "monthly_sales_avg"] * ((b - a + 1) / 30) / total_vol)), n_m)
            d = reg + pd.to_timedelta(rng.integers(a, b + 1, k), unit="D") + pd.to_timedelta(
                rng.choice(24, k, p=HOUR_P) * 3600 + rng.integers(0, 3600, k), unit="s")
            parts.append(build_normal(ctx, mid, np.array([sid] * k), d.to_numpy()))
            n_m -= k
        hs = ctx.honest[mid]
        day_w = np.array([cfg["season"].get(d.month, 1.0) * (1.2 if d.weekday() >= 4 else 1.0) for d in days])
        W = np.zeros((len(days), len(hs)))
        for j, s in enumerate(hs):
            reg = S.loc[s, "registered_at"]
            W[:, j] = day_w * S.loc[s, "monthly_sales_avg"] * (days >= reg)
            if s in SPIKY_SELLERS:
                m, d0, f = SPIKY_SELLERS[s]
                W[:, j] *= np.where((days.month == m) & (days.day >= d0), f, 1.0)
        pick = rng.choice(W.size, n_m, p=(W / W.sum()).ravel())
        di, sj = np.divmod(pick, len(hs))
        sec = rng.choice(24, n_m, p=HOUR_P) * 3600 + rng.integers(0, 3600, n_m)
        when = (days[di] + pd.to_timedelta(sec, unit="s")).to_numpy()
        parts.append(build_normal(ctx, mid, np.array(hs, dtype=object)[sj], when))
    return pd.concat(parts, ignore_index=True)


def fake_seller(ctx, count):
    rng, sid = ctx.rng, ctx.fraud_seller["fake_seller"]
    mid, reg, rows = ctx.sellers.loc[sid, "merchant_id"], ctx.sellers.loc[sid, "registered_at"], []
    for size in split(count, 15):
        d0 = ctx.rand_day(reg + pd.Timedelta(days=21), reg + pd.Timedelta(days=70))
        for _ in range(size):
            when = ctx.random_ts(d0 + pd.Timedelta(days=int(rng.integers(7))))
            rows.append(make_row(rng, ctx.pick_honest(when), mid, sid, when, ctx.avg[mid] * rng.uniform(2, 6),
                                 **ctx.fraud_kw("fake_seller", 14, 60)))
    return rows


def phantom_sales(ctx, count):
    rng, sid = ctx.rng, ctx.fraud_seller["phantom_sales"]
    mid, reg, rows = ctx.sellers.loc[sid, "merchant_id"], ctx.sellers.loc[sid, "registered_at"], []
    for size in split(count, 8):
        t = ctx.tag()
        dev, ip, addr = [hh("dev", f"ph{t}-{i}") for i in range(2)], [hh("ip", f"ph{t}-{i}") for i in range(2)], hh("addr", f"ph{t}")
        d0 = ctx.rand_day(reg + pd.Timedelta(days=10), reg + pd.Timedelta(days=40))
        for i in range(size):
            when = ctx.random_ts(d0 + pd.Timedelta(days=int(rng.integers(40))))
            c = ctx.new_customer(when - pd.Timedelta(days=int(rng.integers(1, 4))))
            rows.append(make_row(rng, c, mid, sid, when, rng.uniform(45, 130), device_hash=dev[i % 2],
                                 ip_hash=ip[i % 2], shipping_address_hash=addr, **ctx.fraud_kw("phantom_sales", 20, 60)))
    return rows


def collusion(ctx, count):
    rng, sid = ctx.rng, ctx.fraud_seller["collusion"]
    mid, reg, rows = ctx.sellers.loc[sid, "merchant_id"], ctx.sellers.loc[sid, "registered_at"], []
    for size in split(count, 10):
        t = ctx.tag()
        s_dev, s_addr = hh("dev", f"seller-{t}"), hh("addr", f"seller-{t}")
        d0 = ctx.rand_day(reg + pd.Timedelta(days=14), reg + pd.Timedelta(days=45))
        ring = [ctx.new_customer(d0 - pd.Timedelta(days=int(rng.integers(1, 4)), hours=int(rng.integers(24))))
                for _ in range(5)]
        for i in range(size):
            c = ring[i % 5]
            when = ctx.random_ts(d0 + pd.Timedelta(days=int(rng.integers(22))))
            rows.append(make_row(rng, c, mid, sid, when, ctx.avg[mid] * rng.uniform(2, 6),
                                 device_hash=s_dev if i % 3 else c["device"], shipping_address_hash=s_addr,
                                 **ctx.fraud_kw("collusion", 30, 90)))
    return rows


def card_testing(ctx, count):
    rng, rows = ctx.rng, []
    for size in split(count, 20):
        mid = ctx.pick_merchant()
        t0 = ctx.random_ts(ctx.rand_day(ctx.start, ctx.end), hour=int(rng.integers(1, 6)))
        sid, t = ctx.pick_seller(mid, t0), ctx.tag()
        bots = [ctx.new_customer(t0 - pd.Timedelta(hours=1 + i)) for i in range(2)]
        ip, dev = hh("ip", f"bot-{t}"), hh("dev", f"bot-{t}")
        for i in range(size):
            rows.append(make_row(rng, bots[i % 2], mid, sid, t0 + pd.Timedelta(seconds=int(i * 45 + rng.integers(30))),
                                 float(rng.choice([0.5, 1, 2, 5])), card_hash=hh("card", f"bot-{t}-{i}"),
                                 ip_hash=ip, device_hash=dev, **ctx.fraud_kw("card_testing", 7, 30)))
    return rows


def stolen_card(ctx, count):
    rng, rows = ctx.rng, []
    for _ in range(count):
        mid = ctx.pick_merchant()
        when = ctx.random_ts(ctx.rand_day(ctx.start + pd.Timedelta(days=30), ctx.end))
        t = ctx.tag()
        c = ctx.new_customer(when - pd.Timedelta(hours=int(rng.integers(1, 40))), str(rng.choice(["FR", "ES"])))
        rows.append(make_row(rng, c, mid, ctx.pick_seller(mid, when), when, ctx.avg[mid] * rng.uniform(3, 8),
                             ip_country=str(rng.choice(["US", "BR", "TR"])), ip_hash=hh("ip", f"st{t}"),
                             device_hash=hh("dev", f"st{t}"), shipping_country=str(rng.choice(["FR", "BE"])),
                             shipping_address_hash=hh("addr", f"st{t}"), **ctx.fraud_kw("stolen_card", 20, 80)))
    return rows


def account_takeover(ctx, count):
    rng, rows = ctx.rng, []
    old = [c for c in ctx.H_records if c["created_at"] < ctx.start - pd.Timedelta(days=180)]
    for _ in range(count):
        mid, c = ctx.pick_merchant(), old[int(rng.integers(len(old)))]
        when = ctx.random_ts(ctx.rand_day(ctx.start + pd.Timedelta(days=30), ctx.end))
        t = ctx.tag()
        rows.append(make_row(rng, c, mid, ctx.pick_seller(mid, when), when, ctx.avg[mid] * rng.uniform(2, 4),
                             device_hash=hh("dev", f"ato{t}"), ip_hash=hh("ip", f"ato{t}"), ip_country="US",
                             shipping_country="GB", shipping_address_hash=hh("addr", f"ato{t}"),
                             **ctx.fraud_kw("account_takeover", 15, 60)))
    return rows


def friendly_fraud(ctx, df, count):
    rng = ctx.rng
    ok = df.index[(df.is_fraud == 0) & (df.amount > df.merchant_id.map(ctx.avg) * 0.8)]
    for i in rng.choice(ok, count, replace=False):
        df.loc[i, ["is_fraud", "fraud_scenario", "label_days"]] = [1, "friendly_fraud", int(rng.integers(30, 90))]


def validate(tx, customers, merchants, sellers):
    assert tx.transaction_id.is_unique, "transaction_id en double"
    assert (tx.amount > 0).all(), "montant invalide"
    assert tx.customer_id.isin(customers.customer_id).all(), "client inconnu"
    assert tx.merchant_id.isin(merchants.merchant_id).all() and tx.seller_id.isin(sellers.seller_id).all()
    m = tx.merge(customers, on="customer_id").merge(sellers[["seller_id", "registered_at", "merchant_id"]],
                                                    on="seller_id", suffixes=("", "_s"))
    assert (m.event_time > m.created_at).all(), "achat avant la creation du compte"
    assert (m.event_time >= m.registered_at).all(), "vente avant l'inscription du vendeur"
    assert (m.merchant_id == m.merchant_id_s).all(), "vendeur rattache au mauvais marchand"


def write_outputs(tx, customers, out_dir, fmt, seed, n):
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = []
    for name, d in (("transactions", tx), ("customers", customers)):
        if fmt == "parquet":
            path = out_dir / f"{name}_seed{seed}_n{n}.parquet"
            d.to_parquet(path, engine="pyarrow", index=False)
        else:
            path = out_dir / f"{name}.csv"
            d = d.copy()
            for c in d.columns:
                if str(d[c].dtype).startswith("datetime"):
                    d[c] = d[c].dt.strftime(FMT)
            d.to_csv(path, index=False)
        paths.append(path)
    return paths


def main(argv=None):
    p = argparse.ArgumentParser(description="Generateur de transactions synthetiques (Byte, marketplace)")
    p.add_argument("--data-dir", type=pathlib.Path, default=DATA_ROOT / "config",
                   help="dossier avec merchants.csv et sellers.csv (defaut : data/config)")
    p.add_argument("--out-dir", type=pathlib.Path, default=DATA_ROOT / "out", help="dossier de sortie (defaut : data/out)")
    p.add_argument("--format", choices=("parquet", "csv"), default="parquet",
                   help="format de sortie ; en parquet : transactions_seed{seed}_n{n}.parquet")
    p.add_argument("--n-transactions", type=int, default=500_000)
    p.add_argument("--n-customers", type=int, default=None, help="par defaut : max(150, n_transactions / 3)")
    p.add_argument("--fraud-rate", type=float, default=0.005, help="part de transactions frauduleuses (0.005 = 0,5 %%)")
    p.add_argument("--start", default="2026-01-01", help="date de debut AAAA-MM-JJ")
    p.add_argument("--end", default="2026-12-31", help="date de fin AAAA-MM-JJ")
    p.add_argument("--seed", type=int, default=42, help="graine aleatoire : meme graine = memes donnees")
    a = p.parse_args(argv)

    rng = np.random.default_rng(a.seed)
    merchants = pd.read_csv(a.data_dir / "merchants.csv")
    sellers = pd.read_csv(a.data_dir / "sellers.csv", parse_dates=["registered_at"])
    start, end = pd.Timestamp(a.start), pd.Timestamp(a.end)
    days = pd.date_range(start, end)
    n_cust = a.n_customers or max(150, a.n_transactions // 3)
    ctx = Ctx(rng, merchants, sellers, start, end, n_cust)

    total_fraud = round(a.n_transactions * a.fraud_rate)
    counts = allocate(total_fraud, SCENARIO_SHARE)
    for scn in SELLER_SCENARIOS:
        if scn not in ctx.fraud_seller:
            print(f"[info] aucun vendeur '{scn}' dans sellers.csv : {counts[scn]} lignes reportees sur stolen_card")
            counts["stolen_card"] += counts.pop(scn)
    n_injected = sum(v for k, v in counts.items() if k != "friendly_fraud")

    df = normal_transactions(ctx, a.n_transactions - n_injected, days)
    rows = []
    for scn, fn in (("fake_seller", fake_seller), ("phantom_sales", phantom_sales), ("collusion", collusion),
                    ("card_testing", card_testing), ("stolen_card", stolen_card), ("account_takeover", account_takeover)):
        if counts.get(scn):
            rows += fn(ctx, counts[scn])
    df = pd.concat([df, pd.DataFrame(rows)], ignore_index=True).sort_values("event_time").reset_index(drop=True)
    if counts.get("friendly_fraud"):
        friendly_fraud(ctx, df, counts["friendly_fraud"])

    delay = np.where(df.is_fraud == 1, df.label_days.fillna(90), 90)
    df["label_available_at"] = df.event_time + pd.to_timedelta(delay, unit="D")
    df.insert(0, "transaction_id", np.arange(100001, 100001 + len(df)))
    tx = df[TX_COLUMNS].copy()
    customers = pd.concat([ctx.H, pd.DataFrame(ctx.new_customers)])[["customer_id", "created_at"]].sort_values("customer_id")

    validate(tx, customers, merchants, sellers)
    paths = write_outputs(tx, customers, a.out_dir, a.format, a.seed, a.n_transactions)

    print(f"OK : {len(tx):,} transactions, {len(customers):,} clients, taux de fraude {tx.is_fraud.mean():.2%}")
    for path in paths:
        print(f"  -> {path}")
    print(tx.groupby("fraud_scenario").size().to_string())


if __name__ == "__main__":
    main()
