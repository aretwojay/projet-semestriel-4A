import { CheckoutApiError, type CardPayload, type CheckoutApi, type CheckoutSession, type SubmitResult } from "./types";

// Si l'API répond par une erreur, le message est lu et une CheckoutApiError est lancée
async function throwIfError(response: Response): Promise<void> {
  if (response.ok) {
    return;
  }

  let title = "Erreur";
  let message = "Le serveur a répondu avec le code " + response.status;

  try {
    const problem = await response.json();
    if (problem.title) {
      title = problem.title;
    }
    if (problem.detail) {
      message = problem.detail;
    }
  } catch {
    // message par défaut
  }

  throw new CheckoutApiError(response.status, title, message);
}

// La vraie API HTTP qui parle au serveur

export function createHttpCheckoutApi(): CheckoutApi {
  function checkoutUrl(token: string): string {
    return "/v1/checkout/" + encodeURIComponent(token);
  }

  async function getSession(token: string, signal?: AbortSignal): Promise<CheckoutSession> {
    const response = await fetch(checkoutUrl(token), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: signal ?? null,
    });
    await throwIfError(response);
    return response.json();
  }

  async function submit(token: string, card: CardPayload, idempotencyKey: string): Promise<SubmitResult> {
    const response = await fetch(checkoutUrl(token) + "/submit", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(card),
    });
    await throwIfError(response);
    return response.json();
  }

  async function cancel(token: string): Promise<{ cancelUrl: string | null }> {
    const response = await fetch(checkoutUrl(token) + "/cancel", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
    await throwIfError(response);
    return response.json();
  }

  return { getSession, submit, cancel };
}
