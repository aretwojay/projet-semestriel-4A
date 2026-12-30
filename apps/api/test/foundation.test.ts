import express from "express";
import pino from "pino";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "../src/db/migrate.js";
import { requestLogger } from "../src/http/request-logger.js";
import { buildTestApp, type TestApp } from "./helpers/test-app.js";

describe("API foundation", () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await buildTestApp();
  });

  afterAll(async () => {
    await t.pool.end();
  });

  it("GET /health answers ok with a generated correlation id", async () => {
    const res = await request(t.app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
    expect(res.headers["x-correlation-id"]).toMatch(/^corr_[a-f0-9]{32}$/);
  });

  it("keeps a valid incoming X-Correlation-Id and replaces an invalid one", async () => {
    const kept = await request(t.app).get("/health").set("X-Correlation-Id", "abc_12345678");
    expect(kept.headers["x-correlation-id"]).toBe("abc_12345678");
    const replaced = await request(t.app).get("/health").set("X-Correlation-Id", "bad id!");
    expect(replaced.headers["x-correlation-id"]).toMatch(/^corr_/);
  });

  it("unknown routes and malformed JSON return RFC 9457 problems", async () => {
    const notFound = await request(t.app).get("/nope");
    expect(notFound.status).toBe(404);
    expect(notFound.headers["content-type"]).toContain("application/problem+json");
    expect(notFound.body).toMatchObject({ type: "https://byte.dev/problems/not-found", status: 404 });
    expect(notFound.body.correlationId).toMatch(/^corr_/);

    const malformed = await request(t.app)
      .post("/health")
      .set("Content-Type", "application/json")
      .send('{"pan":"4242');
    expect(malformed.status).toBe(400);
    expect(malformed.headers["content-type"]).toContain("application/problem+json");
    expect(JSON.stringify(malformed.body)).not.toContain("4242");
  });

  it("logs requests without their query string, cookies or credentials", async () => {
    t.logs.length = 0;
    await request(t.app)
      .get("/health?client_secret=QUERYSECRET&pan=4242424242424242")
      .set("Authorization", "Bearer AUTHSECRET")
      .set("Cookie", "session=COOKIESECRET");
    const logs = t.logs.join("");
    expect(logs).toContain('"url":"/health"');
    expect(logs).not.toMatch(/QUERYSECRET|4242424242424242|AUTHSECRET|COOKIESECRET/);
  });

  it("masks sensitive fields at any usual depth and the Set-Cookie header", async () => {
    const app = express();
    app.use(requestLogger(pino({ level: "info" }, t.logSink)));
    app.use(express.json());
    app.post("/probe", (req, res) => {
      req.log.info(req.body, "top level");
      req.log.info({ body: req.body }, "nested");
      res.setHeader("Set-Cookie", "session=SETCOOKIESECRET").json({});
    });
    t.logs.length = 0;
    await request(app)
      .post("/probe")
      .send({ pan: "TOPPAN", card: { pan: "DEEPPAN", cvv: "DEEPCVV" }, orderRef: "VISIBLE" });
    const logs = t.logs.join("");
    expect(logs).toContain("VISIBLE");
    expect(logs).not.toMatch(/TOPPAN|DEEPPAN|DEEPCVV|SETCOOKIESECRET/);
  });

  it("migrations already applied are not re-applied", async () => {
    expect(await runMigrations(t.pool, t.config.migrationsDir)).toEqual([]);
  });
});
