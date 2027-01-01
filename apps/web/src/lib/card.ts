export type CardBrand = "visa" | "mastercard" | "unknown";

// filtre les caractères non numériques
export function digitsOnly(text: string): string {
  return text.replace(/\D/g, "");
}

// La marque de la carte se reconnaît aux premiers chiffres du numéro
export function detectBrand(cardNumber: string): CardBrand {
  if (cardNumber.startsWith("4")) {
    return "visa";
  }

  const firstTwo = Number(cardNumber.slice(0, 2));
  const isMastercard = (firstTwo >= 51 && firstTwo <= 55) || (firstTwo >= 22 && firstTwo <= 27);
  if (isMastercard) {
    return "mastercard";
  }

  return "unknown";
}

// formate un numéro de carte en groupes de 4 chiffres séparés par des espaces
export function formatCardNumber(text: string): string {
  const digits = digitsOnly(text).slice(0, 19);

  const groups: string[] = [];
  for (let start = 0; start < digits.length; start += 4) {
    groups.push(digits.slice(start, start + 4));
  }

  return groups.join(" ");
}

// "1229" devient "12/29"
export function formatExpiry(text: string): string {
  const digits = digitsOnly(text).slice(0, 4);

  if (digits.length <= 2) {
    return digits;
  }

  const month = digits.slice(0, 2);
  const year = digits.slice(2);
  return month + "/" + year;
}

// Une carte "12/29" reste valable jusqu'au 31 décembre 2029 inclus
export function isExpiryValid(expiry: string, today: Date = new Date()): boolean {
  const isWellWritten = /^\d{2}\/\d{2}$/.test(expiry);
  if (!isWellWritten) {
    return false;
  }

  const month = Number(expiry.slice(0, 2));
  const year = 2000 + Number(expiry.slice(3, 5));
  if (month < 1 || month > 12) {
    return false;
  }

  // En JavaScript les mois vont de 0 à 11 : new Date(2029, 12, 1) est donc le 1er janvier 2030,
  // le premier jour où la carte n'est plus valable.
  const firstDayExpired = new Date(year, month, 1);
  return today < firstDayExpired;
}

// CVC: 3 chiffres (4 pour American Express)
export function isCvcValid(cvc: string): boolean {
  return /^\d{3,4}$/.test(cvc);
}
