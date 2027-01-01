import { describe, expect, it } from "vitest";
import { isValidLuhn } from "../src/lib/luhn";

describe("isValidLuhn", () => {
  it("accepte une carte Visa valide", () => {
    expect(isValidLuhn("4242 4242 4242 4242")).toBe(true);
  });

  it("accepte un numéro sans espaces", () => {
    expect(isValidLuhn("4000000000000002")).toBe(true);
  });

  it("accepte une carte Mastercard valide", () => {
    expect(isValidLuhn("5555 5555 5555 4444")).toBe(true);
  });

  it("refuse un numéro avec un chiffre faux", () => {
    expect(isValidLuhn("4242 4242 4242 4241")).toBe(false);
  });

  it("refuse un numéro qui contient une lettre", () => {
    expect(isValidLuhn("4242 4242 4242 42a2")).toBe(false);
  });

  it("refuse un numéro trop court", () => {
    expect(isValidLuhn("4242 4242")).toBe(false);
  });

  it("refuse un champ vide", () => {
    expect(isValidLuhn("")).toBe(false);
  });
});
