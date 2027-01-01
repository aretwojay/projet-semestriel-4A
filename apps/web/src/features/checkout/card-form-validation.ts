import { digitsOnly, isCvcValid, isExpiryValid } from "../../lib/card";
import { isValidLuhn } from "../../lib/luhn";
import type { CardPayload } from "./types";

// Donnees saiaies par l'utilisateur
export interface CardFormValues {
  holderName: string;
  number: string;
  expiry: string;
  cvc: string;
}

// Un message d'erreur par champ
export interface CardFormErrors {
  holderName?: string;
  number?: string;
  expiry?: string;
  cvc?: string;
}

export function validateCardForm(values: CardFormValues, today: Date = new Date()): CardFormErrors {
  const errors: CardFormErrors = {};

  if (values.holderName.trim().length < 2) {
    errors.holderName = "Indiquez le nom inscrit sur la carte.";
  }
  if (!isValidLuhn(values.number)) {
    errors.number = "Ce numéro de carte n'est pas valide.";
  }
  if (!isExpiryValid(values.expiry, today)) {
    errors.expiry = "Date invalide ou dépassée (format MM/AA).";
  }
  if (!isCvcValid(values.cvc)) {
    errors.cvc = "Le cryptogramme comporte 3 ou 4 chiffres.";
  }

  return errors;
}

// formatte et transforme la saisie en données propres pour l'API
export function toCardPayload(values: CardFormValues): CardPayload {
  const month = Number(values.expiry.slice(0, 2));
  const year = 2000 + Number(values.expiry.slice(3, 5));

  return {
    holderName: values.holderName.trim(),
    number: digitsOnly(values.number),
    expMonth: month,
    expYear: year,
    cvc: values.cvc,
  };
}
