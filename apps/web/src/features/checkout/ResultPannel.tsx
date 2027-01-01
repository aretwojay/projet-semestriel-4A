import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faCircleCheck,
  faCircleXmark,
  faClock,
  faHourglassHalf,
  faTriangleExclamation,
  type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import type { CheckoutStatus } from "./types";

interface ResultPanelProps {
  status: CheckoutStatus;
  returnUrl: string | null;
}

export function ResultPanel({ status, returnUrl }: ResultPanelProps) {
  let title = "";
  let message = "";
  let alertClass = "";
  let icon: IconDefinition;

  if (status === "CAPTURED") {
    title = "Paiement accepté";
    message = "Merci ! une confirmation vous a été envoyée par e-mail.";
    alertClass = "alert-success";
    icon = faCircleCheck;
  } else if (status === "REFUSED") {
    title = "Paiement refusé";
    message = "Votre banque a refusé le paiement. Aucun montant n'a été débité.";
    alertClass = "alert-error";
    icon = faCircleXmark;
  } else if (status === "MANUAL_REVIEW") {
    title = "Paiement en vérification";
    message = "Nous vérifions votre paiement. Vous recevrez une réponse par e-mail.";
    alertClass = "alert-warning";
    icon = faTriangleExclamation;
  } else if (status === "CANCELLED") {
    title = "Paiement annulé";
    message = "Vous n'avez pas été débité.";
    alertClass = "alert-info";
    icon = faArrowLeft;
  } else if (status === "EXPIRED") {
    title = "Lien expiré";
    message = "Ce lien de paiement n'est plus valable. Recommencez depuis la boutique.";
    alertClass = "alert-error";
    icon = faClock;
  } else {
    // PENDING, FRAUD_ANALYZING et PROCESSING : la banque n'a pas encore répondu
    title = "Paiement en cours";
    message = "Votre paiement est en cours de traitement. Vous recevrez une confirmation par e-mail.";
    alertClass = "alert-info";
    icon = faHourglassHalf;
  }

  return (
    <section className="card text-center">
      <div role="status" className={"alert " + alertClass}>
        <FontAwesomeIcon icon={icon} className="text-3xl" />
        <h1 className="mt-2 text-lg font-semibold">{title}</h1>
        <p className="mt-1">{message}</p>
      </div>

      {returnUrl && (
        <a href={returnUrl} className="btn btn-secondary mt-4 block">
          Retour à la boutique
        </a>
      )}
    </section>
  );
}
