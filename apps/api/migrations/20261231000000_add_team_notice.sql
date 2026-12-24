-- superbaileys is told that the team changed, and never what: it reads the list again.
ALTER TABLE integration_state
  -- A hash of the list as it was last looked at. Null before the first time, which is told too.
  ADD COLUMN team_seen text,
  -- Grows with every change that was seen. What was accepted is the last one that superbaileys took.
  ADD COLUMN team_version integer NOT NULL DEFAULT 0,
  ADD COLUMN team_accepted integer NOT NULL DEFAULT 0,
  ADD COLUMN team_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN team_next_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN team_failing_since timestamptz,
  ADD COLUMN team_stopped boolean NOT NULL DEFAULT false;
