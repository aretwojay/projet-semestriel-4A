import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp, resetDb, type TestApp } from "./helpers/test-app.js";

describe("transaction refunds", () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await buildTestApp();
  });

  afterAll(async () => {
    await t.pool.end();
  });

  beforeEach(async () => {
    await resetDb(t.pool);
  });

  async function addTransaction() {
    const result = await t.pool.query<{ id: string }>(
      "INSERT INTO transactions (captured_cents) VALUES (10000) RETURNING id",
    );
    const id = result.rows[0]!.id;
    await t.pool.query(
      "INSERT INTO transaction_sellers (transaction_id, seller_id, captured_cents) VALUES ($1, 'seller-a', 6000), ($1, 'seller-b', 4000)",
      [id],
    );
    return id;
  }

  it("splits a refund between sellers", async () => {
    const id = await addTransaction();
    const res = await request(t.app).post(`/v1/transactions/${id}/refunds`).send({ amountCents: 1000 });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("partially_refunded");
    expect(res.body.sellers).toEqual([
      { sellerId: "seller-a", amountCents: 600 },
      { sellerId: "seller-b", amountCents: 400 },
    ]);
    const balances = await t.pool.query<{ seller_id: string; refunded_cents: string }>(
      "SELECT seller_id, refunded_cents FROM transaction_sellers WHERE transaction_id = $1 ORDER BY seller_id",
      [id],
    );
    expect(balances.rows).toEqual([
      { seller_id: "seller-a", refunded_cents: "600" },
      { seller_id: "seller-b", refunded_cents: "400" },
    ]);
  });

  it("refunds only the selected seller", async () => {
    const id = await addTransaction();
    const res = await request(t.app)
      .post(`/v1/transactions/${id}/refunds`)
      .send({ amountCents: 500, sellerId: "seller-a" });

    expect(res.status).toBe(201);
    expect(res.body.sellers).toEqual([{ sellerId: "seller-a", amountCents: 500 }]);
  });

  it("marks a full refund", async () => {
    const id = await addTransaction();
    const res = await request(t.app).post(`/v1/transactions/${id}/refunds`).send({ amountCents: 10000 });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("refunded");
    const tx = await t.pool.query<{ status: string }>("SELECT status FROM transactions WHERE id = $1", [id]);
    expect(tx.rows[0]!.status).toBe("refunded");
  });

  it("rejects refunds above the captured amount", async () => {
    const id = await addTransaction();
    const res = await request(t.app).post(`/v1/transactions/${id}/refunds`).send({ amountCents: 10001 });

    expect(res.status).toBe(409);
    const refundCount = await t.pool.query<{ count: string }>("SELECT count(*) FROM refunds");
    expect(refundCount.rows[0]!.count).toBe("0");
  });

  it("caps refunds after earlier refunds", async () => {
    const id = await addTransaction();
    await request(t.app).post(`/v1/transactions/${id}/refunds`).send({ amountCents: 6000 });
    const res = await request(t.app).post(`/v1/transactions/${id}/refunds`).send({ amountCents: 5000 });

    expect(res.status).toBe(409);
  });

  it("rejects refunds above the seller amount", async () => {
    const id = await addTransaction();
    const res = await request(t.app)
      .post(`/v1/transactions/${id}/refunds`)
      .send({ amountCents: 6001, sellerId: "seller-a" });

    expect(res.status).toBe(409);
  });

  it("rejects an unknown transaction", async () => {
    const res = await request(t.app)
      .post("/v1/transactions/00000000-0000-4000-8000-000000000000/refunds")
      .send({ amountCents: 100 });

    expect(res.status).toBe(404);
  });
});
