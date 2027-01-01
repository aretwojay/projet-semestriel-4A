// Vérifie qu'un numéro de carte respecte la formule de Luhn.
// repèrer les fautes de frappe
export function isValidLuhn(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\s/g, "");

  const onlyDigits = /^\d+$/.test(digits);
  const goodLength = digits.length >= 12 && digits.length <= 19;
  if (!onlyDigits || !goodLength) {
    return false;
  }

  let total = 0;
  let shouldDouble = false;

  // On parcourt le numéro de droite à gauche
  for (let position = digits.length - 1; position >= 0; position--) {
    let digit = Number(digits[position]);

    if (shouldDouble) {
      digit = digit * 2;
      if (digit > 9) {
        digit = digit - 9;
      }
    }

    total = total + digit;
    shouldDouble = !shouldDouble;
  }

  return total % 10 === 0;
}
