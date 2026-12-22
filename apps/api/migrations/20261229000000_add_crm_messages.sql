-- A message can also leave through the CRM, which is asked for it and tells how it ended.
ALTER TABLE purchase_messages DROP CONSTRAINT purchase_messages_channel_check;
ALTER TABLE purchase_messages ADD CONSTRAINT purchase_messages_channel_check CHECK (channel IN ('whatsapp', 'email', 'crm'));
ALTER TABLE purchase_messages
  -- What is known of one through the CRM: 'silent' had no answer, and 'unsure' is one that the CRM does not know either.
  -- Not `outcome`, which the version of before reads from `outbox_emails` without saying so.
  ADD COLUMN crm_outcome text CHECK (crm_outcome IN ('asking', 'silent', 'queued', 'unsure', 'failed', 'sent')),
  -- Why it did not leave: a code, and what the CRM wrote about it for the team.
  ADD COLUMN problem text NOT NULL DEFAULT '',
  ADD COLUMN said text NOT NULL DEFAULT '',
  -- What was asked, to be asked again exactly as it was. It has the text and the link, so it goes once the end is known.
  ADD COLUMN request jsonb,
  ADD COLUMN attempts integer NOT NULL DEFAULT 0,
  -- When to ask again how it ended. Null is never.
  ADD COLUMN next_at timestamptz,
  ADD CONSTRAINT purchase_messages_crm_check CHECK ((channel = 'crm') = (crm_outcome IS NOT NULL) AND (channel = 'crm' OR request IS NULL));
CREATE INDEX purchase_messages_next_at ON purchase_messages (next_at) WHERE next_at IS NOT NULL;

-- The number that its customer had when `link_sent_at` was first seen. For another number the link was not sent.
ALTER TABLE won_sales ADD COLUMN link_sent_to text NOT NULL DEFAULT '';
UPDATE won_sales SET link_sent_to = whatsapp WHERE link_sent_at IS NOT NULL;

-- The conversation of a purchase is found by its number.
CREATE INDEX contacts_whatsapp ON contacts (whatsapp) WHERE whatsapp <> '';
