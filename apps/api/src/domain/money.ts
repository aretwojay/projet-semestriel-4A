export type SellerLine = {
  sellerId: string;
  grossCents: number;
  commissionBps: number;
};

export type SellerAllocation = {
  sellerId: string;
  grossCents: number;
  commissionCents: number;
  netCents: number;
};

export type MarketplaceSplit = {
  totalGrossCents: number;
  totalCommissionCents: number;
  sellers: SellerAllocation[];
};

export class InvalidAmountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidAmountError";
  }
}

function assertPositiveInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new InvalidAmountError(`${label} must be a positive safe integer`);
  }
}

function assertCommissionBps(bps: number): void {
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 5000) {
    throw new InvalidAmountError("commissionBps must be a safe integer between 0 and 5000");
  }
}

/**
 * Splits a marketplace basket across sellers in exact integer cents.
 * Duplicate seller lines are merged; conflicting commission rates throw InvalidAmountError.
 * Commission rounds half-up (`Math.round`) and the seller receives the exact remainder.
 */
export function computeMarketplaceSplit(lines: readonly SellerLine[]): MarketplaceSplit {
  if (lines.length === 0) {
    throw new InvalidAmountError("At least one seller line is required");
  }

  const grouped = new Map<string, { grossCents: number; commissionBps: number }>();

  for (const line of lines) {
    if (line.sellerId.trim().length === 0) {
      throw new InvalidAmountError("sellerId must be a non-empty string");
    }
    assertPositiveInteger(line.grossCents, `grossCents for ${line.sellerId}`);
    assertCommissionBps(line.commissionBps);

    const existing = grouped.get(line.sellerId);
    if (existing) {
      if (existing.commissionBps !== line.commissionBps) {
        throw new InvalidAmountError(
          `Conflicting commissionBps for seller '${line.sellerId}'`,
        );
      }
      existing.grossCents += line.grossCents;
    } else {
      grouped.set(line.sellerId, {
        grossCents: line.grossCents,
        commissionBps: line.commissionBps,
      });
    }
  }

  const sellers: SellerAllocation[] = [];
  let totalGrossCents = 0;
  let totalCommissionCents = 0;

  for (const [sellerId, data] of grouped.entries()) {
    const commissionCents = Math.round((data.grossCents * data.commissionBps) / 10000);
    const netCents = data.grossCents - commissionCents;

    sellers.push({
      sellerId,
      grossCents: data.grossCents,
      commissionCents,
      netCents,
    });
    totalGrossCents += data.grossCents;
    totalCommissionCents += commissionCents;
  }

  return {
    totalGrossCents,
    totalCommissionCents,
    sellers,
  };
}

/**
 * Converts an integer cent amount to settlement currency cents using a rate in micros
 * (`1.000000` = `1_000_000`).
 */
export function convertToSettlementCents(amountCents: number, rateMicros: number): number {
  assertPositiveInteger(amountCents, "amountCents");
  assertPositiveInteger(rateMicros, "rateMicros");
  return Math.round((amountCents * rateMicros) / 1_000_000);
}

