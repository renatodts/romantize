-- What the CRM was asked about a sale: to make it, to change it, or to give it up. What waits here is no sale yet.
CREATE TABLE sale_requests (
  -- Chosen by the page, and the `requestId` of every try, so that no click or retry makes two sales.
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('create', 'change', 'lose')),
  sale_id uuid REFERENCES won_sales (id),
  user_id text NOT NULL REFERENCES "user" ("id"),
  test boolean NOT NULL,
  -- 'told': given up there, and `sale.lost` is still to come.
  state text NOT NULL DEFAULT 'asking' CHECK (state IN ('asking', 'told', 'refused', 'done')),
  -- A try had no answer, so it may have been done. True while one is on its way, for a restart in the middle.
  in_doubt boolean NOT NULL DEFAULT true,
  -- Of what was typed, to tell a repeated request from another one with the same id.
  form_hash text NOT NULL,
  -- Exactly what is asked, the candles with the prices that were on the screen, and what the CRM is never told.
  request jsonb,
  agreed jsonb,
  buyer jsonb,
  problem text NOT NULL DEFAULT '',
  said text NOT NULL DEFAULT '',
  attempts integer NOT NULL DEFAULT 0,
  -- When to ask again, or to stop waiting for `sale.lost`. Null is never.
  next_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind = 'create' OR sale_id IS NOT NULL)
);
CREATE UNIQUE INDEX sale_requests_open ON sale_requests (sale_id) WHERE state IN ('asking', 'told');
CREATE INDEX sale_requests_sale_id ON sale_requests (sale_id);
CREATE INDEX sale_requests_next_at ON sale_requests (next_at) WHERE next_at IS NOT NULL;

-- What the team knows of who buys, before the order: the CPF, the address and how it goes. Never told to the CRM, and
-- emptied when an order pays the sale, or when it is no longer of use.
ALTER TABLE won_sales
  ADD COLUMN buyer jsonb,
  -- When to try next to make the order of a sale that was received with everything. Null is never.
  ADD COLUMN complete_at timestamptz;
CREATE INDEX won_sales_complete_at ON won_sales (complete_at) WHERE complete_at IS NOT NULL;
