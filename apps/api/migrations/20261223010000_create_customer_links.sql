-- The links sent to customers. The email carries the token; only its hash is kept.
CREATE TABLE customer_links (
  token_hash text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers ("id") ON DELETE CASCADE,
  -- 'confirm': the email is theirs. 'reset': a new password.
  kind text NOT NULL CHECK (kind IN ('confirm', 'reset')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_links_customer ON customer_links (customer_id);
