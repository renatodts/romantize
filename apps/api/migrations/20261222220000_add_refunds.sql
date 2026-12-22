-- An order can be called off, before or after it is paid.
ALTER TABLE orders
  DROP CONSTRAINT orders_status_check,
  ADD CONSTRAINT orders_status_check CHECK (status IN ('awaiting_payment', 'paid', 'expired', 'canceled')),
  ADD COLUMN canceled_at timestamptz;

-- The units that left the stock when the order was paid. They are the ones that return if it is canceled.
ALTER TABLE order_items ADD COLUMN taken integer NOT NULL DEFAULT 0;

-- Money to give back, always the whole payment. It is written with what caused it, and the API asks the
-- gateway until the gateway itself says that it was returned.
CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL UNIQUE REFERENCES payments (id),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'done')),
  created_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  -- When the team was told that it takes too long.
  warned_at timestamptz,
  done_at timestamptz
);
CREATE INDEX refunds_waiting ON refunds (next_at) WHERE status = 'waiting';
