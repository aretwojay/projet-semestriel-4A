import { describe, expect, it } from "vitest";
import { toCardPayload, validateCardForm } from "../src/features/checkout/card-form-validation";

const today = new Date(2027, 0, 15);

const goodCard = {
  holderName: "Alex Martin",
  number: "4242 4242 4242 4242",
  expiry: "12/30",
  cvc: "123",
};

describe("validateCardForm", () => {
  it("ne renvoie aucune erreur pour une carte correcte", () => {
    const errors = validateCardForm(goodCard, today);
    expect(errors).toEqual({});
  });

  it("refuse un nom trop court", () => {
    const errors = validateCardForm({ ...goodCard, holderName: "A" }, today);
    expect(errors.holderName).toBe("Indiquez le nom inscrit sur la carte.");
  });

  it("refuse un numéro de carte faux", () => {
    const errors = validateCardForm({ ...goodCard, number: "4242 4242 4242 4241" }, today);
    expect(errors.number).toBe("Ce numéro de carte n'est pas valide.");
  });

  it("refuse une carte expirée", () => {
    const errors = validateCardForm({ ...goodCard, expiry: "12/26" }, today);
    expect(errors.expiry).toBe("Date invalide ou dépassée (format MM/AA).");
  });

  it("refuse un cryptogramme de 2 chiffres", () => {
    const errors = validateCardForm({ ...goodCard, cvc: "12" }, today);
    expect(errors.cvc).toBe("Le cryptogramme comporte 3 ou 4 chiffres.");
  });

  it("renvoie les 4 erreurs si le formulaire est vide", () => {
    const errors = validateCardForm({ holderName: "", number: "", expiry: "", cvc: "" }, today);
    expect(errors.holderName).toBeDefined();
    expect(errors.number).toBeDefined();
    expect(errors.expiry).toBeDefined();
    expect(errors.cvc).toBeDefined();
  });
});

describe("toCardPayload", () => {
  it("nettoie la saisie avant de l'envoyer à l'API", () => {
    const card = toCardPayload({ ...goodCard, holderName: "  Alex Martin  " });
    expect(card).toEqual({
      holderName: "Alex Martin",
      number: "4242424242424242",
      expMonth: 12,
      expYear: 2030,
      cvc: "123",
    });
  });
});
