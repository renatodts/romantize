-- Where a paid order is. `status` goes on saying only how its payment is.
ALTER TABLE orders
  ADD COLUMN preparing_at timestamptz,
  ADD COLUMN sent_at timestamptz,
  ADD COLUMN delivered_at timestamptz,
  -- The carrier could not deliver it.
  ADD COLUMN undelivered_at timestamptz,
  -- The customer gave up the purchase. Closed when the customer keeps it after all.
  ADD COLUMN withdrawal_asked_at timestamptz,
  ADD COLUMN withdrawal_closed_at timestamptz,
  -- Marked by the team, which issues the invoice elsewhere.
  ADD COLUMN invoice_issued boolean NOT NULL DEFAULT false;

-- Carriers ask for it with an invoice. Empty for a company that has none.
ALTER TABLE store_settings ADD COLUMN state_register text NOT NULL DEFAULT '';

-- A parcel, sent by hand or with a label bought here.
CREATE TABLE shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders (id),
  provider text NOT NULL CHECK (provider IN ('manual', 'simulated', 'melhor-envio')),
  -- 'buying' until the label can be printed.
  status text NOT NULL CHECK (status IN ('buying', 'ready', 'posted', 'delivered', 'undelivered', 'returned', 'canceled')),
  -- The label at the provider. Saved before it is paid, so that the same one is never paid twice.
  carrier_id text,
  -- What takes it, as people read it.
  service text NOT NULL,
  tracking text NOT NULL DEFAULT '',
  price_cents integer,
  invoice_key text NOT NULL DEFAULT '',
  -- What the provider said when it refused something, for the team to read.
  problem text NOT NULL DEFAULT '',
  -- The team said how it was sent, so the provider is no longer asked.
  by_hand boolean NOT NULL DEFAULT false,
  -- When paying was asked for. A label that the provider then does not find may still have been paid.
  pay_asked_at timestamptz,
  cancel_asked_at timestamptz,
  checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, carrier_id)
);
CREATE INDEX shipments_order_id ON shipments (order_id);
-- One parcel at a time.
CREATE UNIQUE INDEX shipments_one_live ON shipments (order_id) WHERE status NOT IN ('canceled', 'returned');
