-- A sale can change in the CRM after it was paid. What differs is kept, so that somebody can say that they looked at
-- it, and be asked again only for something else.
ALTER TABLE won_sales
  ADD COLUMN late_terms text,
  ADD COLUMN checked_terms text;

-- What changed before this is unknown, and nobody checked it.
UPDATE won_sales SET late_terms = '' WHERE late_at IS NOT NULL;
