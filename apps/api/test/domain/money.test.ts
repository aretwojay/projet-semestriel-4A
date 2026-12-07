import { describe, expect, it } from "vitest";
import {
  InvalidAmountError,
  computeMarketplaceSplit,
  convertToSettlementCents,
} from "../../src/domain/money.js";

describe("marketplace split and FX conversion", () => {
  it("splits 12900 cents over 3 sellers at 1200 bps with exact conservation", () => {
    const r = computeMarketplaceSplit([
      { sellerId: "seller_01", grossCents: 4300, commissionBps: 1200 },
      { sellerId: "seller_02", grossCents: 4300, commissionBps: 1200 },
      { sellerId: "seller_03", grossCents: 4300, commissionBps: 1200 },
    ]);

    expect(r.sellers[0]).toEqual({
      sellerId: "seller_01",
      grossCents: 4300,
      commissionCents: 516,
      netCents: 3784,
    });
    expect(r.totalGrossCents).toBe(12900);
    expect(r.totalCommissionCents).toBe(1548);
    expect(r.sellers.reduce((s, x) => s + x.netCents + x.commissionCents, 0)).toBe(12900);
  });

  it("rounds commission half-up and gives the remainder to the seller", () => {
    const r1 = computeMarketplaceSplit([{ sellerId: "s", grossCents: 1001, commissionBps: 1250 }]);
    expect(r1.sellers[0]).toMatchObject({ commissionCents: 125, netCents: 876 });

    // Exact .5 boundary: 1004 * 1250 / 10000 = 125.5 -> rounds half-up to 126
    const r2 = computeMarketplaceSplit([{ sellerId: "s", grossCents: 1004, commissionBps: 1250 }]);
    expect(r2.sellers[0]).toMatchObject({ commissionCents: 126, netCents: 878 });
  });

  it("merges lines of the same seller and rejects conflicting commissions", () => {
    expect(
      computeMarketplaceSplit([
        { sellerId: "s", grossCents: 100, commissionBps: 0 },
        { sellerId: "s", grossCents: 50, commissionBps: 0 },
      ]).sellers,
    ).toHaveLength(1);

    expect(() =>
      computeMarketplaceSplit([
        { sellerId: "s", grossCents: 100, commissionBps: 0 },
        { sellerId: "s", grossCents: 50, commissionBps: 100 },
      ]),
    ).toThrow(InvalidAmountError);
  });

  it("rejects non-integer or non-positive amounts", () => {
    for (const g of [12.5, 0, -100]) {
      expect(() =>
        computeMarketplaceSplit([{ sellerId: "s", grossCents: g, commissionBps: 0 }]),
      ).toThrow(InvalidAmountError);
    }
    expect(() =>
      computeMarketplaceSplit([{ sellerId: "s", grossCents: 100, commissionBps: 5001 }]),
    ).toThrow(InvalidAmountError);
    expect(() =>
      computeMarketplaceSplit([{ sellerId: "s", grossCents: 100, commissionBps: -1 }]),
    ).toThrow(InvalidAmountError);
    expect(() =>
      computeMarketplaceSplit([{ sellerId: "s", grossCents: 100, commissionBps: 12.5 }]),
    ).toThrow(InvalidAmountError);
    expect(() =>
      computeMarketplaceSplit([{ sellerId: "   ", grossCents: 100, commissionBps: 1200 }]),
    ).toThrow(InvalidAmountError);
    expect(() => computeMarketplaceSplit([])).toThrow(InvalidAmountError);
  });

  it("converts 10000 USD cents at 0.92 to 9200 EUR cents", () => {
    expect(convertToSettlementCents(10000, 920_000)).toBe(9200);
    expect(convertToSettlementCents(999, 1_170_000)).toBe(1169);
    // Exact .5 boundary: 5 * 500_000 / 1_000_000 = 2.5 -> 3
    expect(convertToSettlementCents(5, 500_000)).toBe(3);
    expect(() => convertToSettlementCents(10000, 0)).toThrow(InvalidAmountError);
    expect(() => convertToSettlementCents(10000, -100)).toThrow(InvalidAmountError);
    expect(() => convertToSettlementCents(10000, 1.5)).toThrow(InvalidAmountError);
    expect(() => convertToSettlementCents(10.5, 920_000)).toThrow(InvalidAmountError);
  });
});

