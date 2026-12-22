-- A payment by card. Its number never comes here, and neither does the token it was charged with.
ALTER TABLE payments
  ADD COLUMN method text NOT NULL DEFAULT 'pix' CHECK (method IN ('pix', 'card')),
  ADD COLUMN installments integer,
  -- With the interest that the customer pays to the card, if any.
  ADD COLUMN charged_cents integer,
  -- Why the gateway refused it, in the gateway's own words.
  ADD COLUMN problem text;

-- Which payment paid the order. The version before this one does not fill it in.
ALTER TABLE orders ADD COLUMN paid_by uuid REFERENCES payments (id);
UPDATE orders SET paid_by = payments.id FROM payments
  WHERE payments.order_id = orders.id AND payments.status = 'paid' AND orders.status = 'paid';

-- What happened to a simulated payment after it was made. The rest of it is in its id.
CREATE TABLE simulated_ends (
  gateway_id text PRIMARY KEY,
  state text NOT NULL CHECK (state IN ('canceled', 'refunded')),
  created_at timestamptz NOT NULL DEFAULT now()
);
