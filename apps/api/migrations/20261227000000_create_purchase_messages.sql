-- What the team wrote to a customer about a purchase. The text is not here: in WhatsApp it can still change before it
-- is sent, and an email is in `outbox_emails`, by the key `message:<id>`, with how it ended.
CREATE TABLE purchase_messages (
  -- Chosen by the page, so that a repeated request never writes twice.
  id uuid PRIMARY KEY,
  order_id uuid REFERENCES orders (id),
  sale_id uuid REFERENCES won_sales (id),
  kind text NOT NULL CHECK (kind IN ('link', 'pay', 'expired', 'pickup', 'sent', 'undelivered', 'talk')),
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'email')),
  -- The telephone or the email it went to. Erased with its person.
  recipient text NOT NULL,
  user_id text NOT NULL REFERENCES "user" ("id"),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(order_id, sale_id) = 1)
);
CREATE INDEX purchase_messages_order_id ON purchase_messages (order_id, created_at) WHERE order_id IS NOT NULL;
CREATE INDEX purchase_messages_sale_id ON purchase_messages (sale_id, created_at) WHERE sale_id IS NOT NULL;

-- After this an email does not leave any more. Null for one that is good at any time.
ALTER TABLE outbox_emails ADD COLUMN send_until timestamptz;
-- 'dropped': what it asked for was done before it left.
ALTER TABLE outbox_emails DROP CONSTRAINT outbox_emails_outcome_check;
ALTER TABLE outbox_emails ADD CONSTRAINT outbox_emails_outcome_check
  CHECK (outcome IN ('sent', 'simulated', 'held_back', 'given_up', 'dropped'));
