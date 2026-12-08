CREATE TABLE transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  captured_cents bigint NOT NULL CHECK (captured_cents > 0 AND captured_cents <= 9007199254740991),
  refunded_cents bigint NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0 AND refunded_cents <= captured_cents),
  status text NOT NULL DEFAULT 'captured' CHECK (status IN ('captured', 'partially_refunded', 'refunded')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE transaction_sellers (
  transaction_id uuid NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  seller_id text NOT NULL CHECK (length(trim(seller_id)) > 0),
  captured_cents bigint NOT NULL CHECK (captured_cents > 0 AND captured_cents <= 9007199254740991),
  refunded_cents bigint NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0 AND refunded_cents <= captured_cents),
  PRIMARY KEY (transaction_id, seller_id)
);

CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES transactions(id),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE refund_sellers (
  refund_id uuid NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
  seller_id text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 9007199254740991),
  PRIMARY KEY (refund_id, seller_id)
);
