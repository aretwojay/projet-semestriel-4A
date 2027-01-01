//Les montants circulent en centimes entiers donc
// on ne divise par 100 qu'au moment de l'affichage.

export function formatCentimes(cents: number, currency: string, locale = "fr-FR"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);
}
