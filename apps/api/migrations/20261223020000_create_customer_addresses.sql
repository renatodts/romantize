-- The addresses a customer saved, written as an order keeps them.
CREATE TABLE customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id text NOT NULL REFERENCES customers ("id") ON DELETE CASCADE,
  cep text NOT NULL,
  street text NOT NULL,
  number text NOT NULL,
  complement text NOT NULL DEFAULT '',
  district text NOT NULL,
  city text NOT NULL,
  state text NOT NULL,
  main boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX customer_addresses_customer ON customer_addresses (customer_id);
CREATE UNIQUE INDEX customer_addresses_main ON customer_addresses (customer_id) WHERE main;
