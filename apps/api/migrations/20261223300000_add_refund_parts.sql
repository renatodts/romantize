-- A refund can be a part of the payment, when the customer pays for the delivery or for the way back.
ALTER TABLE refunds
  -- Null for all of the payment, with the interest of its installments.
  ADD COLUMN cents integer CHECK (cents > 0),
  -- What was taken from it, as the customer reads it.
  ADD COLUMN kept_shipping_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN kept_return_cents integer NOT NULL DEFAULT 0,
  -- When it was first asked for, while that request may have worked. A clear refusal empties it.
  ADD COLUMN asked_at timestamptz,
  -- Changes only after a refusal, so that a repeated request never returns the money twice.
  ADD COLUMN request_key uuid NOT NULL DEFAULT gen_random_uuid(),
  -- The store stopped asking for it, and someone of the team returns the money and says so.
  ADD COLUMN by_hand boolean NOT NULL DEFAULT false;

-- How much of a simulated payment was returned. Null for all of it.
ALTER TABLE simulated_ends ADD COLUMN cents integer;
