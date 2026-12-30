import { describe, expect, it } from "vitest";
import {
  InvalidAmountError,
  convertCurrency,
  shareProportionally,
  shareRefundBySeller,
  splitOrderBySeller,
  splitOrderInPayoutCurrency,
  splitRefund,
} from "../../src/domain/money.js";

const sumOf = (values: number[]): number => values.reduce((sum, value) => sum + value, 0);

describe("order split by seller and currency conversion", () => {
  it("splits 12900 cents over 3 sellers at 1200 bps with exact conservation", () => {
    const split = splitOrderBySeller([
      { sellerId: "seller_01", grossCents: 4300, commissionBps: 1200 },
      { sellerId: "seller_02", grossCents: 4300, commissionBps: 1200 },
      { sellerId: "seller_03", grossCents: 4300, commissionBps: 1200 },
    ]);

    expect(split.sellers[0]).toEqual({
      sellerId: "seller_01",
      grossCents: 4300,
      commissionCents: 516,
      netCents: 3784,
    });
    expect(split.grossCents).toBe(12900);
    expect(split.commissionCents).toBe(1548);
    expect(sumOf(split.sellers.map((seller) => seller.netCents + seller.commissionCents))).toBe(
      12900,
    );
  });

  it("rounds commission half-up and gives the rest to the seller", () => {
    const split1 = splitOrderBySeller([{ sellerId: "s", grossCents: 1001, commissionBps: 1250 }]);
    expect(split1.sellers[0]).toMatchObject({ commissionCents: 125, netCents: 876 });

    // Exact .5 boundary: 1004 * 1250 / 10000 = 125.5 -> rounds half-up to 126
    const split2 = splitOrderBySeller([{ sellerId: "s", grossCents: 1004, commissionBps: 1250 }]);
    expect(split2.sellers[0]).toMatchObject({ commissionCents: 126, netCents: 878 });
  });

  it("merges lines of the same seller and rejects conflicting commissions", () => {
    expect(
      splitOrderBySeller([
        { sellerId: "s", grossCents: 100, commissionBps: 0 },
        { sellerId: "s", grossCents: 50, commissionBps: 0 },
      ]).sellers,
    ).toHaveLength(1);

    expect(() =>
      splitOrderBySeller([
        { sellerId: "s", grossCents: 100, commissionBps: 0 },
        { sellerId: "s", grossCents: 50, commissionBps: 100 },
      ]),
    ).toThrow(InvalidAmountError);
  });

  it("rejects non-integer or non-positive amounts", () => {
    for (const grossCents of [12.5, 0, -100]) {
      expect(() => splitOrderBySeller([{ sellerId: "s", grossCents, commissionBps: 0 }])).toThrow(
        InvalidAmountError,
      );
    }
    for (const commissionBps of [5001, -1, 12.5]) {
      expect(() => splitOrderBySeller([{ sellerId: "s", grossCents: 100, commissionBps }])).toThrow(
        InvalidAmountError,
      );
    }
    expect(() =>
      splitOrderBySeller([{ sellerId: "   ", grossCents: 100, commissionBps: 1200 }]),
    ).toThrow(InvalidAmountError);
    expect(() =>
      splitOrderBySeller([
        { sellerId: "s", grossCents: Number.MAX_SAFE_INTEGER, commissionBps: 0 },
        { sellerId: "s", grossCents: 1, commissionBps: 0 },
      ]),
    ).toThrow(InvalidAmountError);
    expect(() =>
      splitOrderBySeller([
        { sellerId: "s1", grossCents: Number.MAX_SAFE_INTEGER, commissionBps: 0 },
        { sellerId: "s2", grossCents: 1, commissionBps: 0 },
      ]),
    ).toThrow(InvalidAmountError);
    expect(() => splitOrderBySeller([])).toThrow(InvalidAmountError);
  });

  it("converts 10000 USD cents at 0.92 to 9200 EUR cents", () => {
    expect(convertCurrency(10000, 920_000)).toBe(9200);
    expect(convertCurrency(999, 1_170_000)).toBe(1169);
    // Exact .5 boundary: 5 * 500_000 / 1_000_000 = 2.5 -> 3
    expect(convertCurrency(5, 500_000)).toBe(3);
    expect(convertCurrency(0, 920_000)).toBe(0);
    expect(() => convertCurrency(10000, 0)).toThrow(InvalidAmountError);
    expect(() => convertCurrency(10000, -100)).toThrow(InvalidAmountError);
    expect(() => convertCurrency(10000, 1.5)).toThrow(InvalidAmountError);
    expect(() => convertCurrency(10.5, 920_000)).toThrow(InvalidAmountError);
    expect(() => convertCurrency(-1, 920_000)).toThrow(InvalidAmountError);
    expect(() => convertCurrency(Number.MAX_SAFE_INTEGER, 2_000_000)).toThrow(InvalidAmountError);
  });
});

describe("proportional sharing (largest remainder / Hamilton)", () => {
  it("conserves 100 cents across 3 equal sellers with the tie going to the smaller id", () => {
    const forward = shareProportionally(100, [
      { id: "seller_01", share: 1 },
      { id: "seller_02", share: 1 },
      { id: "seller_03", share: 1 },
    ]);
    expect(forward).toEqual([
      { id: "seller_01", amountCents: 34 },
      { id: "seller_02", amountCents: 33 },
      { id: "seller_03", amountCents: 33 },
    ]);

    // Reverse input order: seller_01 still gets the extra cent
    const reversed = shareProportionally(100, [
      { id: "seller_03", share: 1 },
      { id: "seller_02", share: 1 },
      { id: "seller_01", share: 1 },
    ]);
    expect(reversed).toEqual([
      { id: "seller_03", amountCents: 33 },
      { id: "seller_02", amountCents: 33 },
      { id: "seller_01", amountCents: 34 },
    ]);
  });

  it("handles a zero total and rejects invalid inputs", () => {
    expect(
      shareProportionally(0, [
        { id: "seller_01", share: 10 },
        { id: "seller_02", share: 20 },
      ]),
    ).toEqual([
      { id: "seller_01", amountCents: 0 },
      { id: "seller_02", amountCents: 0 },
    ]);

    expect(() => shareProportionally(100, [])).toThrow(InvalidAmountError);
    expect(() =>
      shareProportionally(100, [
        { id: "seller_01", share: 1 },
        { id: "seller_01", share: 2 },
      ]),
    ).toThrow(InvalidAmountError);
    expect(() => shareProportionally(100, [{ id: "seller_01", share: 0 }])).toThrow(
      InvalidAmountError,
    );
    expect(() => shareProportionally(10.5, [{ id: "seller_01", share: 1 }])).toThrow(
      InvalidAmountError,
    );
    expect(() => shareProportionally(100, [{ id: " ", share: 1 }])).toThrow(InvalidAmountError);
    expect(() => shareProportionally(100, [{ id: "seller_01", share: -1 }])).toThrow(
      InvalidAmountError,
    );
  });

  it("handles large BigInt values", () => {
    expect(
      shareProportionally(1_000_000_000, [
        { id: "s1", share: 1_000_000_000 },
        { id: "s2", share: 2_000_000_000 },
      ]),
    ).toEqual([
      { id: "s1", amountCents: 333_333_333 },
      { id: "s2", amountCents: 666_666_667 },
    ]);
  });
});

describe("order split in payout currency", () => {
  it("keeps seller payouts adding up to the converted total", () => {
    // Rate 0.333333: naive per-seller sum(round(100 * 0.333333)) = 33 * 3 = 99
    // while round(300 * 0.333333) = 100.
    const split = splitOrderInPayoutCurrency(
      [
        { sellerId: "seller_01", grossCents: 100, commissionBps: 1000 },
        { sellerId: "seller_02", grossCents: 100, commissionBps: 1000 },
        { sellerId: "seller_03", grossCents: 100, commissionBps: 1000 },
      ],
      333_333,
    );
    expect(split.payout).toEqual({ grossCents: 100, commissionCents: 10 });
    // Commission 10 over three equal shares: the extra cent goes to seller_01 (smaller id).
    expect(split.sellers.map((seller) => [seller.sellerId, seller.payout])).toEqual([
      ["seller_01", { commissionCents: 4, netCents: 30, grossCents: 34 }],
      ["seller_02", { commissionCents: 3, netCents: 30, grossCents: 33 }],
      ["seller_03", { commissionCents: 3, netCents: 30, grossCents: 33 }],
    ]);
  });

  it("handles a zero-commission seller", () => {
    const split = splitOrderInPayoutCurrency(
      [{ sellerId: "merch_novatech_gear_house", grossCents: 8900, commissionBps: 0 }],
      920_000,
    );
    expect(split.payout).toEqual({ grossCents: 8188, commissionCents: 0 });
    expect(split.sellers[0]?.payout).toEqual({
      grossCents: 8188,
      commissionCents: 0,
      netCents: 8188,
    });
  });

  it("gives 0 payout commission to a zero-commission seller among others", () => {
    const split = splitOrderInPayoutCurrency(
      [
        { sellerId: "a", grossCents: 1, commissionBps: 100 }, // commission rounds to 0
        { sellerId: "b", grossCents: 999, commissionBps: 5000 },
        { sellerId: "c", grossCents: 3, commissionBps: 4999 },
      ],
      1_333_333,
    );
    expect(split.payout).toEqual({ grossCents: 1337, commissionCents: 668 });
    expect(split.sellers.map((seller) => [seller.sellerId, seller.payout])).toEqual([
      ["a", { grossCents: 1, commissionCents: 0, netCents: 1 }],
      ["b", { grossCents: 1332, commissionCents: 667, netCents: 665 }],
      ["c", { grossCents: 4, commissionCents: 1, netCents: 3 }],
    ]);
  });

  it("never produces a negative payout net on 1-cent orders", () => {
    const split = splitOrderInPayoutCurrency(
      [
        { sellerId: "seller_a", grossCents: 1, commissionBps: 0 },
        { sellerId: "seller_b", grossCents: 1, commissionBps: 0 },
        { sellerId: "seller_c", grossCents: 1, commissionBps: 5000 }, // commission=1, net=0
      ],
      780_000,
    );
    expect(split.payout).toEqual({ grossCents: 2, commissionCents: 1 });
    for (const { payout } of split.sellers) {
      expect(payout.netCents).toBeGreaterThanOrEqual(0);
      expect(payout.commissionCents).toBeGreaterThanOrEqual(0);
      expect(payout.grossCents).toBe(payout.commissionCents + payout.netCents);
    }
    expect(sumOf(split.sellers.map((seller) => seller.payout.grossCents))).toBe(2);
  });

  it("rejects invalid lines and rates", () => {
    expect(() => splitOrderInPayoutCurrency([], 1_000_000)).toThrow(InvalidAmountError);
    expect(() =>
      splitOrderInPayoutCurrency([{ sellerId: "s", grossCents: 100, commissionBps: 0 }], 0),
    ).toThrow(InvalidAmountError);
  });
});

describe("refund shared by seller", () => {
  const sellers = [
    { sellerId: "seller_01", refundLeftCents: 4300 },
    { sellerId: "seller_02", refundLeftCents: 0 },
    { sellerId: "seller_03", refundLeftCents: 4300 },
  ];

  it("shares by refund left and skips sellers with nothing left", () => {
    expect(shareRefundBySeller(100, sellers)).toEqual([
      { sellerId: "seller_01", refundCents: 50 },
      { sellerId: "seller_02", refundCents: 0 },
      { sellerId: "seller_03", refundCents: 50 },
    ]);
    expect(shareRefundBySeller(8600, sellers)).toEqual([
      { sellerId: "seller_01", refundCents: 4300 },
      { sellerId: "seller_02", refundCents: 0 },
      { sellerId: "seller_03", refundCents: 4300 },
    ]);
  });

  it("gives an indivisible cent to the smaller id", () => {
    expect(
      shareRefundBySeller(100, [
        { sellerId: "seller_01", refundLeftCents: 500 },
        { sellerId: "seller_02", refundLeftCents: 500 },
        { sellerId: "seller_03", refundLeftCents: 500 },
      ]),
    ).toEqual([
      { sellerId: "seller_01", refundCents: 34 },
      { sellerId: "seller_02", refundCents: 33 },
      { sellerId: "seller_03", refundCents: 33 },
    ]);
  });

  it("rejects invalid refunds", () => {
    expect(() => shareRefundBySeller(8601, sellers)).toThrow(InvalidAmountError);
    expect(() => shareRefundBySeller(0, [{ sellerId: "s1", refundLeftCents: 100 }])).toThrow(
      InvalidAmountError,
    );
    expect(() => shareRefundBySeller(1, [{ sellerId: "s1", refundLeftCents: 0 }])).toThrow(
      InvalidAmountError,
    );
    expect(() => shareRefundBySeller(1, [])).toThrow(InvalidAmountError);
    expect(() => shareRefundBySeller(1.5, sellers)).toThrow(InvalidAmountError);
    for (const badSellers of [
      [{ sellerId: "s1", refundLeftCents: 10 }, { sellerId: "s1", refundLeftCents: 10 }],
      [{ sellerId: "  ", refundLeftCents: 10 }],
      [{ sellerId: "s1", refundLeftCents: -1 }],
      [{ sellerId: "s1", refundLeftCents: 2.5 }],
    ]) {
      expect(() => shareRefundBySeller(1, badSellers)).toThrow(InvalidAmountError);
    }
  });
});

describe("commission returned on a refund", () => {
  it("returns commission in proportion to the refund, so the seller only gives back the net", () => {
    // seller_01: 69,00 EUR gross, 8,28 EUR commission, 60,72 EUR net received.
    expect(splitRefund(6900, { refundLeftCents: 6900, commissionLeftCents: 828 })).toEqual({
      refundCents: 6900,
      commissionCents: 828,
      netCents: 6072,
    });
    expect(splitRefund(3450, { refundLeftCents: 6900, commissionLeftCents: 828 })).toEqual({
      refundCents: 3450,
      commissionCents: 414,
      netCents: 3036,
    });
  });

  it("rounds half-up and leaves the difference to the last refund", () => {
    // 100-cent sale with 10 cents commission: 3.30 -> 3, then 3.45 -> 3, then the 4 left.
    expect(splitRefund(33, { refundLeftCents: 100, commissionLeftCents: 10 }).commissionCents).toBe(3);
    expect(splitRefund(33, { refundLeftCents: 67, commissionLeftCents: 7 }).commissionCents).toBe(3);
    expect(splitRefund(34, { refundLeftCents: 34, commissionLeftCents: 4 }).commissionCents).toBe(4);
    expect(splitRefund(1, { refundLeftCents: 2, commissionLeftCents: 1 }).commissionCents).toBe(1);
  });

  it("stays exact on amounts whose product exceeds the safe integer range", () => {
    expect(
      splitRefund(8_261_766_709, {
        refundLeftCents: 9_007_199_254_740_991,
        commissionLeftCents: 4_503_599_627_370_495,
      }),
    ).toEqual({
      refundCents: 8_261_766_709,
      commissionCents: 4_130_883_354,
      netCents: 4_130_883_355,
    });
  });

  it("rejects a refund above what is left and inconsistent balances", () => {
    const left = { refundLeftCents: 100, commissionLeftCents: 10 };
    for (const refundCents of [0, -1, 1.5, 101]) {
      expect(() => splitRefund(refundCents, left)).toThrow(InvalidAmountError);
    }
    expect(() => splitRefund(1, { refundLeftCents: 100, commissionLeftCents: -1 })).toThrow(
      InvalidAmountError,
    );
    expect(() => splitRefund(1, { refundLeftCents: 100, commissionLeftCents: 101 })).toThrow(
      InvalidAmountError,
    );
  });
});

describe("money invariants (seeded property check)", () => {
  // mulberry32: tiny deterministic random generator so failures are reproducible.
  function randomFrom(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  it("conserves cents and stays non-negative across random orders, rates and refunds", () => {
    const random = randomFrom(0x5eed);
    const randomInt = (min: number, max: number): number =>
      min + Math.floor(random() * (max - min + 1));

    for (let run = 0; run < 2000; run += 1) {
      const lines = Array.from({ length: randomInt(1, 6) }, (_, index) => ({
        sellerId: `seller_${String(index).padStart(2, "0")}`,
        grossCents: randomInt(1, 100_000),
        commissionBps: randomInt(0, 5000),
      }));
      const exchangeRateMicros =
        random() < 0.5 ? randomInt(1, 999_999) : randomInt(1_000_000, 150_000_000);
      const context = JSON.stringify({ run, lines, exchangeRateMicros });

      const split = splitOrderInPayoutCurrency(lines, exchangeRateMicros);
      const payouts = split.sellers.map((seller) => seller.payout);
      expect(sumOf(payouts.map((payout) => payout.grossCents)), context).toBe(
        split.payout.grossCents,
      );
      expect(sumOf(payouts.map((payout) => payout.commissionCents)), context).toBe(
        split.payout.commissionCents,
      );
      for (const payout of payouts) {
        expect(payout.commissionCents, context).toBeGreaterThanOrEqual(0);
        expect(payout.netCents, context).toBeGreaterThanOrEqual(0);
        expect(payout.grossCents, context).toBe(payout.commissionCents + payout.netCents);
      }

      const refundsLeft = split.sellers.map((seller) => ({
        sellerId: seller.sellerId,
        refundLeftCents: random() < 0.2 ? 0 : randomInt(0, seller.grossCents),
      }));
      const totalLeft = sumOf(refundsLeft.map((seller) => seller.refundLeftCents));
      if (totalLeft === 0) continue;
      const refundCents = randomInt(1, totalLeft);
      const refunds = shareRefundBySeller(refundCents, refundsLeft);
      expect(sumOf(refunds.map((refund) => refund.refundCents)), context).toBe(refundCents);
      refunds.forEach((refund, index) => {
        expect(refund.refundCents, context).toBeGreaterThanOrEqual(0);
        expect(refund.refundCents, context).toBeLessThanOrEqual(
          refundsLeft[index]?.refundLeftCents ?? 0,
        );
      });
    }
  });

  it("gives back exactly the commission and the net after any sequence of partial refunds", () => {
    const random = randomFrom(0xc0de);
    const randomInt = (min: number, max: number): number =>
      min + Math.floor(random() * (max - min + 1));

    for (let run = 0; run < 2000; run += 1) {
      const line = {
        sellerId: "s",
        grossCents: randomInt(1, 20_000),
        commissionBps: randomInt(0, 5000),
      };
      const { grossCents, commissionCents } = splitOrderBySeller([line]);
      const netCents = grossCents - commissionCents;
      const context = JSON.stringify({ run, line });
      let refundLeftCents = line.grossCents;
      let commissionLeftCents = commissionCents;
      let netReturned = 0;
      while (refundLeftCents > 0) {
        const part = splitRefund(randomInt(1, refundLeftCents), {
          refundLeftCents,
          commissionLeftCents,
        });
        expect(part.commissionCents, context).toBeGreaterThanOrEqual(0);
        expect(part.netCents, context).toBeGreaterThanOrEqual(0);
        // A failed refund gives its reservation back: the balance must be unchanged.
        if (random() < 0.2) continue;
        refundLeftCents -= part.refundCents;
        commissionLeftCents -= part.commissionCents;
        netReturned += part.netCents;
        expect(netReturned, context).toBeLessThanOrEqual(netCents);
      }
      expect(commissionLeftCents, context).toBe(0);
      expect(netReturned, context).toBe(netCents);
    }
  });

  it("changes nothing at rate 1.0", () => {
    const random = randomFrom(42);
    for (let run = 0; run < 500; run += 1) {
      const lines = Array.from({ length: 1 + Math.floor(random() * 5) }, (_, index) => ({
        sellerId: `seller_${index}`,
        grossCents: 1 + Math.floor(random() * 100_000),
        commissionBps: Math.floor(random() * 5001),
      }));
      for (const { payout, ...seller } of splitOrderInPayoutCurrency(lines, 1_000_000).sellers) {
        expect(payout).toEqual({
          grossCents: seller.grossCents,
          commissionCents: seller.commissionCents,
          netCents: seller.netCents,
        });
      }
    }
  });
});
