-- Where the conversation with a contact is, as superbaileys sent it, in https and of any host. Whoever shows it
-- checks the host first.
ALTER TABLE contacts ADD COLUMN conversation_url text NOT NULL DEFAULT '';

ALTER TABLE won_sales
  -- The last request of the store that superbaileys applied to the sale.
  ADD COLUMN request_id uuid,
  -- When somebody last asked for new prices. Another time here is the only thing that renews an expired link.
  ADD COLUMN renewed_at timestamptz,
  -- When the link was last sent by WhatsApp.
  ADD COLUMN link_sent_at timestamptz;
