import { formatCentimes } from "../../lib/money";
import type { CheckoutSession } from "./types";

interface OrderSummaryProps {
  session: CheckoutSession;
}

// récap de la commande : le marchand, le total et la part de chaque vendeur
export function OrderSummary({ session }: OrderSummaryProps) {
  return (
    <section className="card">
      <p className="text-xs text-text-muted">Commande {session.orderRef}</p>
      <h1 className="mt-1 text-lg font-semibold">{session.merchantName}</h1>
      <p className="mt-4 text-3xl font-bold">{formatCentimes(session.amountCents, session.currency)}</p>

      <h2 className="mt-6 mb-2 text-xs font-medium text-text-muted">Répartition entre les vendeurs</h2>
      <ul className="space-y-2">
        {session.sellers.map((seller) => (
          <li key={seller.sellerId} className="flex justify-between text-sm">
            <span>{seller.displayName}</span>
            <span className="font-mono">{formatCentimes(seller.amountCents, session.currency)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
