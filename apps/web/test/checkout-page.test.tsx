import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";
import CheckoutPage from "../src/features/checkout/CheckoutPage";
import { createMockCheckoutApi } from "../src/features/checkout/mock-api";

function openCheckout(token: string) {
  render(
    <MemoryRouter initialEntries={["/checkout/" + token]}>
      <Routes>
        <Route path="/checkout/:token" element={<CheckoutPage api={createMockCheckoutApi(0)} />} />
      </Routes>
    </MemoryRouter>,
  );
}

// Remplit le formulaire avec une carte, puis clique sur « Payer »
async function payWithCard(cardNumber: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Nom sur la carte"), "Alex Martin");
  await user.type(screen.getByLabelText("Numéro de carte"), cardNumber);
  await user.type(screen.getByLabelText("Expiration"), "1230");
  await user.type(screen.getByLabelText("Cryptogramme"), "123");
  await user.click(screen.getByRole("button", { name: /Payer/ }));
}

describe("Page de paiement", () => {
  it("affiche la commande et la part de chaque vendeur", async () => {
    openCheckout("demo");

    expect(await screen.findByText("ByteMarket")).toBeInTheDocument();
    expect(screen.getByText("Commande #BYT-48292")).toBeInTheDocument();
    expect(screen.getByText("Atelier Maison")).toBeInTheDocument();
    expect(screen.getByText("TechLab")).toBeInTheDocument();
    expect(screen.getByText("L'Atelier Mode")).toBeInTheDocument();
  });

  it("affiche un message si le lien n'existe pas", async () => {
    openCheckout("lien-faux");

    const message = await screen.findByRole("alert");
    expect(message).toHaveTextContent("Ce lien de paiement est introuvable ou a expiré.");
  });

  it("affiche les erreurs et met le curseur sur le premier champ si on paie sans rien remplir", async () => {
    const user = userEvent.setup();
    openCheckout("demo");
    await screen.findByText("ByteMarket");

    await user.click(screen.getByRole("button", { name: /Payer/ }));

    expect(screen.getByText("Indiquez le nom inscrit sur la carte.")).toBeInTheDocument();
    expect(screen.getByText("Ce numéro de carte n'est pas valide.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nom sur la carte")).toHaveFocus();
  });

  it("met des espaces dans le numéro et reconnaît une carte Visa", async () => {
    const user = userEvent.setup();
    openCheckout("demo");
    await screen.findByText("ByteMarket");

    await user.type(screen.getByLabelText("Numéro de carte"), "4242424242424242");

    expect(screen.getByLabelText("Numéro de carte")).toHaveValue("4242 4242 4242 4242");
    expect(screen.getByText("Visa")).toBeInTheDocument();
  });

  it("affiche « Paiement en cours » avec une carte acceptée", async () => {
    openCheckout("demo");
    await screen.findByText("ByteMarket");

    await payWithCard("4242424242424242");

    expect(await screen.findByText("Paiement en cours")).toBeInTheDocument();
  });

  it("affiche « Paiement refusé » avec la carte de test refusée", async () => {
    openCheckout("demo");
    await screen.findByText("ByteMarket");

    await payWithCard("4000000000000002");

    expect(await screen.findByText("Paiement refusé")).toBeInTheDocument();
  });

  it("affiche « Paiement en vérification » avec la carte de test à vérifier", async () => {
    openCheckout("demo");
    await screen.findByText("ByteMarket");

    await payWithCard("4000000000000341");

    expect(await screen.findByText("Paiement en vérification")).toBeInTheDocument();
  });

  it("affiche « Paiement annulé » quand on clique sur Annuler", async () => {
    const user = userEvent.setup();
    openCheckout("demo");
    await screen.findByText("ByteMarket");

    await user.click(screen.getByRole("button", { name: "Annuler et revenir à la boutique" }));

    expect(await screen.findByText("Paiement annulé")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour à la boutique" })).toHaveAttribute(
      "href",
      "https://bytemarket.example/panier",
    );
  });
});
