import { CheckoutApiError, type CheckoutApi, type CheckoutSession, type SubmitResult } from "./types";

// L'adresse de démo : http://localhost:5174/checkout/demo
export const MOCK_TOKEN = "demo";

// Des numéros de test qui passent le contrôle de Luhn.
// Les 4 derniers chiffres décident du résultat dans la maquette.
export const TEST_CARDS = {
  accepted: "4242 4242 4242 4242",
  refused: "4000 0000 0000 0002",
  review: "4000 0000 0000 0341",
};

// La commande de démonstration : 129,00 € répartis entre 3 vendeurs
const DEMO_SESSION: CheckoutSession = {
  orderRef: "#BYT-48292",
  merchantName: "ByteMarket",
  amountCents: 12900,
  currency: "EUR",
  status: "PENDING",
  sellers: [
    { sellerId: "seller_01", displayName: "Atelier Maison", amountCents: 6900 },
    { sellerId: "seller_02", displayName: "TechLab", amountCents: 3500 },
    { sellerId: "seller_03", displayName: "L'Atelier Mode", amountCents: 2500 },
  ],
  returnUrl: "https://bytemarket.example/commande/confirmee",
  cancelUrl: "https://bytemarket.example/panier",
};

// attend pour imiter le temps de réponse d'un vrai serveur
function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

// la fausse API qui garde tout en mémoire
// et sert tant que les routes /v1/checkout n'existent pas encore côté API
export function createMockCheckoutApi(delay = 600): CheckoutApi {
  let currentStatus = DEMO_SESSION.status;

  // Pour chaque clé d'idempotence, on garde la réponse déjà donnée
  const savedAnswers = new Map<string, SubmitResult>();

  async function getSession(token: string): Promise<CheckoutSession> {
    await wait(delay);
    if (token !== MOCK_TOKEN) {
      throw new CheckoutApiError(404, "Not Found", "Ce lien de paiement est introuvable ou a expiré.");
    }
    return { ...DEMO_SESSION, status: currentStatus };
  }

  async function submit(token: string, card: { number: string }, idempotencyKey: string): Promise<SubmitResult> {
    await wait(delay);

    // Même clé = même réponse pour ne jamais débiter deux fois
    const savedAnswer = savedAnswers.get(idempotencyKey);
    if (savedAnswer) {
      return savedAnswer;
    }

    if (currentStatus !== "PENDING") {
      throw new CheckoutApiError(409, "Conflict", "Ce paiement a déjà été traité.");
    }

    const lastFourDigits = card.number.slice(-4);
    if (lastFourDigits === "0002") {
      currentStatus = "REFUSED";
    } else if (lastFourDigits === "0341") {
      currentStatus = "MANUAL_REVIEW";
    } else {
      currentStatus = "PROCESSING";
    }

    const answer: SubmitResult = { status: currentStatus, returnUrl: DEMO_SESSION.returnUrl };
    savedAnswers.set(idempotencyKey, answer);
    return answer;
  }

  async function cancel(): Promise<{ cancelUrl: string | null }> {
    await wait(delay);
    currentStatus = "CANCELLED";
    return { cancelUrl: DEMO_SESSION.cancelUrl };
  }

  return { getSession, submit, cancel };
}
