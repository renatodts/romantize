-- A copy of the contacts of superbaileys, which owns them. Nothing here changes one, except the person's own request
-- to be erased.
CREATE TABLE contacts (
  external_id text PRIMARY KEY,
  version bigint NOT NULL,
  name text NOT NULL DEFAULT '',
  -- Digits only, or empty when what came is not a phone number.
  whatsapp text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  test boolean NOT NULL,
  -- Erased there. Only the id and the version stay, so that an old message does not bring it back.
  deleted_at timestamptz,
  -- The person asked the store to be erased, so no message brings it back.
  erased_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contacts_email ON contacts (email) WHERE email <> '';
CREATE INDEX won_sales_email ON won_sales (email) WHERE email <> '';

-- Where the reading of what superbaileys changed is. One row.
CREATE TABLE integration_state (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  -- What only superbaileys understands. Null before the first reading.
  feed_next text,
  -- When it was last asked, and when it last answered well.
  feed_asked_at timestamptz,
  feed_read_at timestamptz,
  feed_problem text NOT NULL DEFAULT ''
);
INSERT INTO integration_state DEFAULT VALUES;
