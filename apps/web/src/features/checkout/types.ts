// Les statuts qu'un paiement peut avoir quand l'acheteur est sur la page

export type CheckoutStatus =
  "PENDING" | "FRAUD_ANALYZING" | "MANUAL_REVIEW" | "PROCESSING" | "CAPTURED" | "REFUSED" | "CANCELLED" | "EXPIRED";

// Un vendeur du panier et la part du montant qui lui revient
export interface CheckoutSeller {
  sellerId: string;
  displayName: string;
  amountCents: number;
}

// Ce que la page reçoit de l'API pour s'afficher.
// Aucune donnée sensible
export interface CheckoutSession {
  orderRef: string;
  merchantName: string;
  amountCents: number;
  currency: "EUR" | "USD" | "GBP" | "CHF";
  status: CheckoutStatus;
  sellers: CheckoutSeller[];
  returnUrl: string | null;
  cancelUrl: string | null;
}

// Ce que la page envoie quand l'acheteur clique sur « Payer »
export interface CardPayload {
  holderName: string;
  number: string;
  expMonth: number;
  expYear: number;
  cvc: string;
}

// La réponse de l'API après l'envoi de la carte
export interface SubmitResult {
  status: CheckoutStatus;
  returnUrl: string | null;
}

// Tout ce que la page peut demander à l'API.
// La vraie API et la fausse API (maquette) respectent toutes les deux ce contrat.
export interface CheckoutApi {
  getSession(token: string, signal?: AbortSignal): Promise<CheckoutSession>;
  submit(token: string, card: CardPayload, idempotencyKey: string): Promise<SubmitResult>;
  cancel(token: string): Promise<{ cancelUrl: string | null }>;
}

// L'erreur qu'on lance quand l'API répond par un échec (404, 409, 500...)
export class CheckoutApiError extends Error {
  status: number;
  title: string;

  constructor(status: number, title: string, message: string) {
    super(message);
    this.name = "CheckoutApiError";
    this.status = status;
    this.title = title;
  }
}
