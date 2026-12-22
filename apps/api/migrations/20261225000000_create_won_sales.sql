-- Sales won in superbaileys, before and after they become an order. Its messages are the only ones that write
-- the terms; the team only marks the money.
CREATE TABLE won_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id text NOT NULL UNIQUE,
  -- Grows with each change of the sale there. A message with a lower one is old.
  version bigint NOT NULL,
  test boolean NOT NULL,
  -- Whoever has it can buy with these terms. It is in the link.
  access_key text NOT NULL,
  contact_id text,
  name text NOT NULL DEFAULT '',
  whatsapp text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  -- With the names and prices of when the version came: [{sizeId, name, size, priceCents, quantity}].
  items jsonb NOT NULL DEFAULT '[]',
  discount_cents integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  -- Null: the customer chooses the shipping and pays its price.
  shipping_cents integer CHECK (shipping_cents >= 0),
  received boolean NOT NULL DEFAULT false,
  -- Apart from `received`, so that a message never undoes what the team marked.
  received_by_team_at timestamptz,
  returned_at timestamptz,
  lost_at timestamptz,
  -- Its customer asked to be erased, so nothing brings it back.
  erased_at timestamptz,
  -- A version that came while an order of the sale waited for payment. It applies if that order is not paid.
  next jsonb,
  -- The sale changed after it was paid, and somebody has to look.
  late_at timestamptz,
  -- The prices hold for some days from here.
  agreed_at timestamptz NOT NULL DEFAULT now(),
  -- The order that was paid.
  order_id uuid REFERENCES orders (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE orders
  ADD COLUMN sale_id uuid REFERENCES won_sales (id),
  ADD COLUMN discount_cents integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  DROP CONSTRAINT orders_check,
  ADD CONSTRAINT orders_total_check CHECK (total_cents = items_cents + shipping_cents - discount_cents AND total_cents > 0);
-- One purchase at a time for each sale.
CREATE UNIQUE INDEX orders_one_for_sale ON orders (sale_id) WHERE status IN ('awaiting_payment', 'paid');

-- `outside`: the money was received before, without the site.
ALTER TABLE payments
  DROP CONSTRAINT payments_method_check,
  ADD CONSTRAINT payments_method_check CHECK (method IN ('pix', 'card', 'outside'));

-- What came from superbaileys and what went there, for people to follow. No customer's data, and only for some days.
CREATE TABLE integration_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  direction text NOT NULL CHECK (direction IN ('in', 'read', 'out')),
  message_id text NOT NULL,
  type text NOT NULL,
  subject text NOT NULL,
  version bigint,
  result text NOT NULL,
  problem text NOT NULL DEFAULT '',
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX integration_messages_at ON integration_messages (at);
