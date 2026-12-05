CREATE TABLE natal_contacts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text,
  email text,
  whatsapp text,
  candle text,
  created_at timestamptz NOT NULL DEFAULT now()
);
