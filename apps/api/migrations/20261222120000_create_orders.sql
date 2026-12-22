-- What the store sells. An order copies the names, prices and address it was made with.
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number integer GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
  -- Whoever has it can see the order. It is in the link of the emails.
  access_key text NOT NULL,
  -- Chosen by the browser, so that a repeated request never makes a second order.
  request_key uuid NOT NULL UNIQUE,
  request_hash text NOT NULL,
  -- Made while the store was in test: nothing was charged, and the stock does not change.
  test boolean NOT NULL,
  status text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment', 'paid', 'expired')),
  name text NOT NULL,
  email text NOT NULL,
  whatsapp text NOT NULL,
  cpf text NOT NULL,
  cep text NOT NULL,
  street text NOT NULL,
  street_number text NOT NULL,
  complement text NOT NULL,
  district text NOT NULL,
  city text NOT NULL,
  state text NOT NULL,
  items_cents integer NOT NULL CHECK (items_cents > 0),
  shipping_cents integer NOT NULL CHECK (shipping_cents >= 0),
  total_cents integer NOT NULL CHECK (total_cents = items_cents + shipping_cents),
  -- The carrier's own id for the service, and what the customer read when choosing it.
  shipping_service text NOT NULL,
  shipping_name text NOT NULL,
  shipping_days integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  -- Paid when no unit was left, so someone must talk to the customer.
  stock_short boolean NOT NULL DEFAULT false
);
CREATE INDEX orders_awaiting ON orders (expires_at) WHERE status = 'awaiting_payment';

CREATE TABLE order_items (
  order_id uuid NOT NULL REFERENCES orders (id),
  size_id uuid NOT NULL REFERENCES product_sizes (id),
  product_name text NOT NULL,
  size_label text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents > 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (order_id, size_id)
);
CREATE INDEX order_items_size_id ON order_items (size_id);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders (id),
  provider text NOT NULL,
  -- 'creating' until the gateway answers with a code.
  status text NOT NULL DEFAULT 'creating' CHECK (status IN ('creating', 'open', 'paid', 'closed')),
  idempotency_key uuid NOT NULL DEFAULT gen_random_uuid(),
  gateway_id text,
  qr_code text,
  ticket_url text,
  expires_at timestamptz,
  checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, gateway_id)
);
CREATE INDEX payments_order_id ON payments (order_id);
-- One way to pay an order at a time.
CREATE UNIQUE INDEX payments_one_open ON payments (order_id) WHERE status IN ('creating', 'open');

-- Notices from the services, kept before they are used. What they say is always confirmed.
CREATE TABLE webhook_events (
  key text PRIMARY KEY,
  provider text NOT NULL,
  gateway_id text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
CREATE INDEX webhook_events_waiting ON webhook_events (received_at) WHERE processed_at IS NULL;

-- Emails already written, waiting to leave. A key exists once, so an email is sent once.
CREATE TABLE outbox_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  recipient text NOT NULL,
  subject text NOT NULL,
  html text NOT NULL,
  text text NOT NULL,
  -- Written in the test store, so it may only go to the team.
  test boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  first_attempt_at timestamptz,
  next_at timestamptz NOT NULL DEFAULT now(),
  outcome text CHECK (outcome IN ('sent', 'simulated', 'held_back', 'given_up')),
  done_at timestamptz
);
CREATE INDEX outbox_emails_waiting ON outbox_emails (next_at) WHERE outcome IS NULL;
