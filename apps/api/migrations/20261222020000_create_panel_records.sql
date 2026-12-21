-- Who changed what in the panel, and when.
CREATE TABLE admin_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  user_id text NOT NULL REFERENCES "user" ("id"),
  area text NOT NULL,
  subject text NOT NULL,
  changes jsonb NOT NULL
);

CREATE TABLE stock_movements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  size_id uuid NOT NULL REFERENCES product_sizes (id),
  from_quantity integer NOT NULL,
  to_quantity integer NOT NULL,
  reason text NOT NULL,
  user_id text REFERENCES "user" ("id")
);
CREATE INDEX stock_movements_size_id ON stock_movements (size_id, id DESC);
