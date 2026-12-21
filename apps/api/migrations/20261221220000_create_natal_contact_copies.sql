-- One row per contact already copied from the previous site's database, by its id there.
-- It outlives the contact, so a contact deleted here is not copied again.
CREATE TABLE natal_contact_copies (
  source_id bigint PRIMARY KEY,
  copied_at timestamptz NOT NULL DEFAULT now()
);
