import express from "express";
import type pg from "pg";
import { z } from "zod";
import { withTransaction } from "../db/tx.js";
import { ProblemError } from "./problem.js";

const MAX_CENTS = BigInt(Number.MAX_SAFE_INTEGER);
const ParamsSchema = z.object({ transactionId: z.uuid() });
const BodySchema = z.object({
  amountCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  sellerId: z.string().trim().min(1).optional(),
});

type SellerBalance = {
  seller_id: string;
  captured_cents: string;
  refunded_cents: string;
};

type RefundShare = {
  sellerId: string;
  amountCents: bigint;
};

function allocateProportionally(sellers: SellerBalance[], amountCents: bigint): RefundShare[] {
  const balances = sellers.map((seller) => ({
    sellerId: seller.seller_id,
    remaining: BigInt(seller.captured_cents) - BigInt(seller.refunded_cents),
  }));
  const total = balances.reduce((sum, seller) => sum + seller.remaining, 0n);
  if (amountCents > total) {
    throw new ProblemError(409, "refund-too-large", "Refund Too Large", "Refund is above the remaining amount");
  }

  const shares = balances.map((seller) => {
    const numerator = amountCents * seller.remaining;
    return {
      sellerId: seller.sellerId,
      remaining: seller.remaining,
      amountCents: numerator / total,
      remainder: numerator % total,
    };
  });

  let centsLeft = amountCents - shares.reduce((sum, share) => sum + share.amountCents, 0n);
  const ordered = [...shares].sort((a, b) => {
    if (a.remainder === b.remainder) return a.sellerId.localeCompare(b.sellerId);
    return a.remainder > b.remainder ? -1 : 1;
  });
  for (const share of ordered) {
    if (centsLeft === 0n) break;
    if (share.amountCents < share.remaining) {
      share.amountCents += 1n;
      centsLeft -= 1n;
    }
  }

  return shares
    .filter((share) => share.amountCents > 0n)
    .map(({ sellerId, amountCents: shareAmount }) => ({ sellerId, amountCents: shareAmount }));
}

export function refundRouter(pool: pg.Pool): express.Router {
  const router = express.Router();

  router.post("/:transactionId/refunds", async (req, res, next) => {
    try {
      const { transactionId } = ParamsSchema.parse(req.params);
      const { amountCents: amountNumber, sellerId } = BodySchema.parse(req.body);
      const amountCents = BigInt(amountNumber);

      const result = await withTransaction(pool, async (client) => {
        const transactionResult = await client.query<{
          captured_cents: string;
          refunded_cents: string;
          status: string;
        }>(
          "SELECT captured_cents, refunded_cents, status FROM transactions WHERE id = $1 FOR UPDATE",
          [transactionId],
        );
        const transaction = transactionResult.rows[0];
        if (!transaction) {
          throw new ProblemError(404, "transaction-not-found", "Transaction Not Found", "Transaction was not found");
        }

        const sellerResult = await client.query<SellerBalance>(
          "SELECT seller_id, captured_cents, refunded_cents FROM transaction_sellers WHERE transaction_id = $1 ORDER BY seller_id FOR UPDATE",
          [transactionId],
        );
        const sellers = sellerResult.rows;
        const capturedCents = BigInt(transaction.captured_cents);
        const refundedCents = BigInt(transaction.refunded_cents);
        const sharesTotal = sellers.reduce((sum, seller) => sum + BigInt(seller.captured_cents), 0n);
        const sellersRefunded = sellers.reduce((sum, seller) => sum + BigInt(seller.refunded_cents), 0n);
        const remainingCents = capturedCents - refundedCents;

        if (sellers.length === 0 || sharesTotal !== capturedCents || sellersRefunded !== refundedCents) {
          throw new ProblemError(409, "invalid-transaction", "Invalid Transaction", "Seller amounts do not match transaction");
        }
        if (transaction.status === "refunded" || amountCents > remainingCents) {
          throw new ProblemError(409, "refund-too-large", "Refund Too Large", "Refund is above the remaining amount");
        }
        if (amountCents > MAX_CENTS) {
          throw new ProblemError(422, "invalid-amount", "Invalid Amount", "Refund amount is too large");
        }

        let shares: RefundShare[];
        if (sellerId) {
          const seller = sellers.find((row) => row.seller_id === sellerId);
          if (!seller) {
            throw new ProblemError(404, "seller-not-found", "Seller Not Found", "Seller is not on this transaction");
          }
          const sellerRemaining = BigInt(seller.captured_cents) - BigInt(seller.refunded_cents);
          if (amountCents > sellerRemaining) {
            throw new ProblemError(409, "refund-too-large", "Refund Too Large", "Refund is above seller's remaining amount");
          }
          shares = [{ sellerId, amountCents }];
        } else {
          shares = allocateProportionally(sellers, amountCents);
        }

        const refundResult = await client.query<{ id: string }>(
          "INSERT INTO refunds (transaction_id, amount_cents) VALUES ($1, $2) RETURNING id",
          [transactionId, amountCents.toString()],
        );
        const refundId = refundResult.rows[0]!.id;

        for (const share of shares) {
          await client.query(
            "UPDATE transaction_sellers SET refunded_cents = refunded_cents + $1 WHERE transaction_id = $2 AND seller_id = $3",
            [share.amountCents.toString(), transactionId, share.sellerId],
          );
          await client.query(
            "INSERT INTO refund_sellers (refund_id, seller_id, amount_cents) VALUES ($1, $2, $3)",
            [refundId, share.sellerId, share.amountCents.toString()],
          );
        }

        const newRefunded = refundedCents + amountCents;
        const status = newRefunded === capturedCents ? "refunded" : "partially_refunded";
        await client.query(
          "UPDATE transactions SET refunded_cents = $1, status = $2 WHERE id = $3",
          [newRefunded.toString(), status, transactionId],
        );

        return {
          id: refundId,
          transactionId,
          amountCents: amountNumber,
          status,
          sellers: shares.map((share) => ({ sellerId: share.sellerId, amountCents: Number(share.amountCents) })),
        };
      });

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
