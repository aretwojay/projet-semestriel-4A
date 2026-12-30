export type OrderLine = { sellerId: string; grossCents: number; commissionBps: number };

export type SellerAmounts = {
  sellerId: string;
  grossCents: number;
  commissionCents: number;
  netCents: number;
};

export type OrderSplit = { grossCents: number; commissionCents: number; sellers: SellerAmounts[] };

export type ShareItem = { id: string; share: number };

export type ItemAmount = { id: string; amountCents: number };

export type SellerAmountsWithPayout = SellerAmounts & {
  payout: { grossCents: number; commissionCents: number; netCents: number };
};

export type OrderSplitWithPayout = {
  grossCents: number;
  commissionCents: number;
  payout: { grossCents: number; commissionCents: number };
  sellers: SellerAmountsWithPayout[];
};

export type SellerRefundLeft = { sellerId: string; refundLeftCents: number };

export type SellerRefund = { sellerId: string; refundCents: number };

export type RefundBalance = { refundLeftCents: number; commissionLeftCents: number };

export type RefundParts = { refundCents: number; commissionCents: number; netCents: number };

export class InvalidAmountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidAmountError";
  }
}

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function sumOf(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0);
}

function checkPositive(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new InvalidAmountError(`${label} must be a positive safe integer`);
  }
}

function checkZeroOrMore(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new InvalidAmountError(`${label} must be a non-negative safe integer`);
  }
}

function checkCommissionBps(commissionBps: number): void {
  if (!Number.isSafeInteger(commissionBps) || commissionBps < 0 || commissionBps > 5000) {
    throw new InvalidAmountError("commissionBps must be a safe integer between 0 and 5000");
  }
}

/** Throws unless every id is a non-empty string and none repeats. */
function checkUniqueIds(ids: readonly string[], label: string): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (id.trim().length === 0) throw new InvalidAmountError(`${label} must be a non-empty string`);
    if (seen.has(id)) throw new InvalidAmountError(`Duplicate ${label} '${id}'`);
    seen.add(id);
  }
}

/**
 * Shares `totalCents` in proportion to each item's `share` (largest remainder / Hamilton method,
 * exact BigInt). Everyone gets their base cents; the cents left over go one each to the biggest
 * leftovers first, ties to the smaller id (UTF-16 order). Returns cents in input order, 0 for a
 * zero share, and sums to `totalCents` whenever some share is positive (all zeros otherwise).
 * Inputs must already be checked.
 */
function shareCents(totalCents: number, items: readonly ShareItem[]): number[] {
  const totalShares = items.reduce((sum, item) => sum + BigInt(item.share), 0n);
  if (totalShares === 0n) return items.map(() => 0);

  const total = BigInt(totalCents);
  let centsLeft = totalCents;
  const parts = items.map(({ id, share }) => {
    const exact = total * BigInt(share);
    const baseCents = Number(exact / totalShares);
    centsLeft -= baseCents;
    return { id, cents: baseCents, leftover: exact % totalShares };
  });

  const biggestLeftoverFirst = [...parts].sort((a, b) => {
    if (a.leftover !== b.leftover) return a.leftover > b.leftover ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  // Each part loses less than 1 cent, so centsLeft < parts.length.
  for (const part of biggestLeftoverFirst.slice(0, centsLeft)) part.cents += 1;
  return parts.map((part) => part.cents);
}

/**
 * Splits an order across sellers in exact integer cents. Lines of the same seller are merged;
 * different commission rates for one seller throw. Commission rounds half-up (exact integer) and
 * the seller keeps the rest.
 */
export function splitOrderBySeller(lines: readonly OrderLine[]): OrderSplit {
  if (lines.length === 0) throw new InvalidAmountError("At least one order line is required");

  const totalsBySeller = new Map<string, { grossCents: number; commissionBps: number }>();
  for (const line of lines) {
    if (line.sellerId.trim().length === 0) {
      throw new InvalidAmountError("sellerId must be a non-empty string");
    }
    checkPositive(line.grossCents, `grossCents for ${line.sellerId}`);
    checkCommissionBps(line.commissionBps);

    const sellerSoFar = totalsBySeller.get(line.sellerId);
    if (!sellerSoFar) {
      const { grossCents, commissionBps } = line;
      totalsBySeller.set(line.sellerId, { grossCents, commissionBps });
    } else if (sellerSoFar.commissionBps !== line.commissionBps) {
      throw new InvalidAmountError(`Conflicting commissionBps for seller '${line.sellerId}'`);
    } else {
      sellerSoFar.grossCents += line.grossCents;
      checkPositive(sellerSoFar.grossCents, `grossCents for ${line.sellerId}`);
    }
  }

  const sellers = [...totalsBySeller].map(([sellerId, { grossCents, commissionBps }]) => {
    const commissionCents = Number(
      (BigInt(grossCents) * BigInt(commissionBps) + 5_000n) / 10_000n,
    );
    return { sellerId, grossCents, commissionCents, netCents: grossCents - commissionCents };
  });
  const grossCents = sumOf(sellers.map((seller) => seller.grossCents));
  const commissionCents = sumOf(sellers.map((seller) => seller.commissionCents));
  checkPositive(grossCents, "order grossCents");
  return { grossCents, commissionCents, sellers };
}

/** Converts cents to another currency, rounding half-up. Rate in micros: 1.000000 = 1_000_000. */
export function convertCurrency(amountCents: number, exchangeRateMicros: number): number {
  checkZeroOrMore(amountCents, "amountCents");
  checkPositive(exchangeRateMicros, "exchangeRateMicros");
  const converted = (BigInt(amountCents) * BigInt(exchangeRateMicros) + 500_000n) / 1_000_000n;
  if (converted > MAX_SAFE_BIGINT) {
    throw new InvalidAmountError("Converted amount exceeds MAX_SAFE_INTEGER");
  }
  return Number(converted);
}

/** Shares `totalCents` in proportion to each item's positive `share`; the sum is always exact. */
export function shareProportionally(totalCents: number, items: readonly ShareItem[]): ItemAmount[] {
  checkZeroOrMore(totalCents, "totalCents");
  if (items.length === 0) throw new InvalidAmountError("At least one item is required");
  checkUniqueIds(items.map((item) => item.id), "item.id");
  for (const item of items) checkPositive(item.share, `share for ${item.id}`);

  const cents = shareCents(totalCents, items);
  return items.map((item, index) => ({ id: item.id, amountCents: cents[index] ?? 0 }));
}

/**
 * Splits an order by seller, then converts it to the payout currency so that for every seller
 * `payout.grossCents = payout.commissionCents + payout.netCents`, nothing is negative, and the
 * sellers' payout amounts add up exactly to the converted totals.
 *
 * Commission and net are shared separately, so a seller's `payout.grossCents` can differ from
 * `round(grossCents * rate)` by up to 2 cents, and a very small seller can get 0 payout net.
 */
export function splitOrderInPayoutCurrency(
  lines: readonly OrderLine[],
  exchangeRateMicros: number,
): OrderSplitWithPayout {
  const split = splitOrderBySeller(lines);
  const payoutGrossCents = convertCurrency(split.grossCents, exchangeRateMicros);
  const payoutCommissionCents = convertCurrency(split.commissionCents, exchangeRateMicros);

  const commissionCents = shareCents(
    payoutCommissionCents,
    split.sellers.map((seller) => ({ id: seller.sellerId, share: seller.commissionCents })),
  );
  const netCents = shareCents(
    payoutGrossCents - payoutCommissionCents,
    split.sellers.map((seller) => ({ id: seller.sellerId, share: seller.netCents })),
  );

  const sellers = split.sellers.map((seller, index) => {
    const commission = commissionCents[index] ?? 0;
    const net = netCents[index] ?? 0;
    const payout = { grossCents: commission + net, commissionCents: commission, netCents: net };
    return { ...seller, payout };
  });
  return {
    ...split,
    payout: { grossCents: payoutGrossCents, commissionCents: payoutCommissionCents },
    sellers,
  };
}

/** Shares a refund across sellers in proportion to the refund each has left (largest remainder). */
export function shareRefundBySeller(
  refundCents: number,
  sellers: readonly SellerRefundLeft[],
): SellerRefund[] {
  checkPositive(refundCents, "refundCents");
  if (sellers.length === 0) throw new InvalidAmountError("At least one seller is required");
  checkUniqueIds(sellers.map((seller) => seller.sellerId), "sellerId");

  let refundLeftCents = 0n;
  for (const seller of sellers) {
    checkZeroOrMore(seller.refundLeftCents, `refundLeftCents for ${seller.sellerId}`);
    refundLeftCents += BigInt(seller.refundLeftCents);
  }
  if (BigInt(refundCents) > refundLeftCents) {
    throw new InvalidAmountError(
      `refund (${refundCents}) is more than the refund left (${refundLeftCents})`,
    );
  }

  const cents = shareCents(
    refundCents,
    sellers.map((seller) => ({ id: seller.sellerId, share: seller.refundLeftCents })),
  );
  return sellers.map((seller, index) => ({
    sellerId: seller.sellerId,
    refundCents: cents[index] ?? 0,
  }));
}

/**
 * Splits one seller's refund into the commission Byte gives back and the net the seller gives back.
 * The balance is what the sale has left once `PENDING` and `SUCCEEDED` refunds are deducted.
 * Commission is `refund * commissionLeft / refundLeft` rounded half-up (exact BigInt), so the refund
 * that empties the balance returns exactly the commission left, without any rounding drift.
 */
export function splitRefund(refundCents: number, balance: RefundBalance): RefundParts {
  const { refundLeftCents, commissionLeftCents } = balance;
  checkPositive(refundCents, "refundCents");
  checkPositive(refundLeftCents, "refundLeftCents");
  checkZeroOrMore(commissionLeftCents, "commissionLeftCents");
  if (refundCents > refundLeftCents) {
    throw new InvalidAmountError(
      `refund (${refundCents}) is more than the refund left (${refundLeftCents})`,
    );
  }
  if (commissionLeftCents > refundLeftCents) {
    throw new InvalidAmountError("commissionLeftCents must not exceed refundLeftCents");
  }

  const refundLeft = BigInt(refundLeftCents);
  const commissionCents = Number(
    (2n * BigInt(refundCents) * BigInt(commissionLeftCents) + refundLeft) / (2n * refundLeft),
  );
  return { refundCents, commissionCents, netCents: refundCents - commissionCents };
}
