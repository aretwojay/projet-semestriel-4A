import { useState, type FormEvent } from "react";
import { Button } from "../../components/Button";
import { Input } from "../../components/Input";
import { detectBrand, digitsOnly, formatCardNumber, formatExpiry } from "../../lib/card";
import { toCardPayload, validateCardForm, type CardFormErrors } from "./card-form-validation";
import type { CardPayload } from "./types";
import { faCcMastercard, faCcVisa } from "@fortawesome/free-brands-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

interface CardFormProps {
  amountLabel: string;
  isPaying: boolean;
  onPay: (card: CardPayload) => void;
}

function focusField(id: string) {
  const field = document.getElementById(id);
  if (field) {
    field.focus();
  }
}

export function CardForm({ amountLabel, isPaying, onPay }: CardFormProps) {
  const [holderName, setHolderName] = useState("");
  const [number, setNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvc, setCvc] = useState("");

  const [hasTriedToPay, setHasTriedToPay] = useState(false);

  const values = { holderName, number, expiry, cvc };

  let errors: CardFormErrors = {};
  if (hasTriedToPay) {
    errors = validateCardForm(values);
  }

  const brand = detectBrand(number);
  let brandName = "";
  let visaClass = "text-line-strong";
  let mastercardClass = "text-line-strong";
  if (brand === "visa") {
    brandName = "Visa";
    visaClass = "text-visa";
  } else if (brand === "mastercard") {
    brandName = "Mastercard";
    mastercardClass = "text-mastercard";
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setHasTriedToPay(true);

    const newErrors = validateCardForm(values);

    if (newErrors.holderName) {
      focusField("card-name");
    } else if (newErrors.number) {
      focusField("card-number");
    } else if (newErrors.expiry) {
      focusField("card-expiry");
    } else if (newErrors.cvc) {
      focusField("card-cvc");
    } else {
      onPay(toCardPayload(values));
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <Input
        id="card-name"
        label="Nom sur la carte"
        value={holderName}
        onChange={setHolderName}
        placeholder="Alex Martin"
        error={errors.holderName}
      />

      <div>
        <Input
          id="card-number"
          label="Numéro de carte"
          value={number}
          onChange={(text) => setNumber(formatCardNumber(text))}
          placeholder="1234 5678 9012 3456"
          error={errors.number}
        />
        <div className="mt-2 flex items-center gap-2 text-3xl">
          <FontAwesomeIcon icon={faCcVisa} className={"transition-colors duration-300 " + visaClass} />
          <FontAwesomeIcon icon={faCcMastercard} className={"transition-colors duration-300 " + mastercardClass} />
          {brandName && <span className="sr-only">{brandName}</span>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Input
          id="card-expiry"
          label="Expiration"
          value={expiry}
          onChange={(text) => setExpiry(formatExpiry(text))}
          placeholder="MM/AA"
          error={errors.expiry}
        />
        <Input
          id="card-cvc"
          label="Cryptogramme"
          value={cvc}
          onChange={(text) => setCvc(digitsOnly(text).slice(0, 4))}
          placeholder="123"
          hint="3 chiffres au dos"
          error={errors.cvc}
        />
      </div>

      <Button type="submit" loading={isPaying}>
        Payer {amountLabel}
      </Button>
    </form>
  );
}
