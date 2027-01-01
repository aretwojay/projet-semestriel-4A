import { useEffect, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { Button } from "../../components/Button";
import { ByteLogo } from "../../components/ByteLogo";
import { formatCentimes } from "../../lib/money";
import { checkoutApi } from "./api-client";
import { CardForm } from "./CardForm";
import { OrderSummary } from "./OrderSummary";
import { ResultPanel } from "./ResultPannel";
import {
  CheckoutApiError,
  type CardPayload,
  type CheckoutApi,
  type CheckoutSession,
  type CheckoutStatus,
} from "./types";

function getErrorMessage(error: unknown): string {
  if (error instanceof CheckoutApiError) {
    return error.message;
  }
  return "Impossible de joindre le serveur. Réessayez dans un instant.";
}

function PageLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-page space-y-6 px-4 py-8">
      <ByteLogo className="text-2xl" />
      {children}
      <p className="text-center text-xs text-text-muted">Paiement sécurisé par Byte</p>
    </main>
  );
}

interface CheckoutPageProps {
  api?: CheckoutApi;
}

export default function CheckoutPage({ api = checkoutApi }: CheckoutPageProps) {
  const { token = "" } = useParams();

  const [session, setSession] = useState<CheckoutSession | null>(null);
  const [loadError, setLoadError] = useState("");
  const [payError, setPayError] = useState("");
  const [isPaying, setIsPaying] = useState(false);
  const [finalStatus, setFinalStatus] = useState<CheckoutStatus | null>(null);
  const [returnUrl, setReturnUrl] = useState<string | null>(null);

  // si l'acheteur clique deux fois, il n'est débité qu'une fois
  const [idempotencyKey] = useState(crypto.randomUUID());

  useEffect(() => {
    async function loadSession() {
      try {
        const result = await api.getSession(token);
        setSession(result);
        setReturnUrl(result.returnUrl);
        // Si le paiement est déjà traité, on montre directement le résultat
        if (result.status !== "PENDING") {
          setFinalStatus(result.status);
        }
      } catch (error) {
        setLoadError(getErrorMessage(error));
      }
    }
    loadSession();
  }, [api, token]);

  async function handlePay(card: CardPayload) {
    setIsPaying(true);
    setPayError("");
    try {
      const answer = await api.submit(token, card, idempotencyKey);
      setFinalStatus(answer.status);
      setReturnUrl(answer.returnUrl);
    } catch (error) {
      setPayError(getErrorMessage(error));
    }
    setIsPaying(false);
  }

  async function handleCancel() {
    try {
      const answer = await api.cancel(token);
      setFinalStatus("CANCELLED");
      setReturnUrl(answer.cancelUrl);
    } catch (error) {
      setPayError(getErrorMessage(error));
    }
  }

  // Écran 1 : le lien ne marche pas
  if (loadError) {
    return (
      <PageLayout>
        <p role="alert" className="alert alert-error">
          {loadError}
        </p>
      </PageLayout>
    );
  }

  // Écran 2 : la commande est en train de charger
  if (!session) {
    return (
      <PageLayout>
        <p className="text-sm text-text-muted">Chargement de la commande...</p>
      </PageLayout>
    );
  }

  // Écran 3 : paiement terminé (ou annulé)
  if (finalStatus) {
    return (
      <PageLayout>
        <ResultPanel status={finalStatus} returnUrl={returnUrl} />
      </PageLayout>
    );
  }

  // Écran 4 : le formulaire de paiement
  return (
    <PageLayout>
      <OrderSummary session={session} />

      <section className="card space-y-4">
        <h2 className="text-base font-semibold">Payer par carte</h2>

        {payError && (
          <p role="alert" className="alert alert-error">
            {payError}
          </p>
        )}

        <CardForm
          amountLabel={formatCentimes(session.amountCents, session.currency)}
          isPaying={isPaying}
          onPay={handlePay}
        />

        <Button variant="ghost" onClick={handleCancel} disabled={isPaying}>
          Annuler et revenir à la boutique
        </Button>
      </section>
    </PageLayout>
  );
}
