import { createHttpCheckoutApi } from "./http-api";
import { createMockCheckoutApi } from "./mock-api";
import type { CheckoutApi } from "./types";

// seuls les variables d'environnement de Vite qui commencent par VITE_
// sont visibles dans le navigateur, par defaut on utilise la fausse API

function chooseApi(): CheckoutApi {
  if (import.meta.env.VITE_CHECKOUT_API === "http") {
    return createHttpCheckoutApi();
  }
  return createMockCheckoutApi();
}

export const checkoutApi = chooseApi();
