-- The catalog the site shows and the team edits, starting with the candles sold on 2026-12-21.

-- A photo is either a file the site already serves (path) or one uploaded in the panel (data, WebP).
CREATE TABLE photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path text,
  data bytea,
  width integer NOT NULL,
  height integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((path IS NULL) <> (data IS NULL))
);

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  collection text NOT NULL CHECK (collection IN ('natal-2026', 'rituais')),
  name text NOT NULL,
  scent text NOT NULL DEFAULT '',
  mood text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT false,
  position integer NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Weight and measures are of the candle already packed. A removed size keeps its row.
CREATE TABLE product_sizes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products (id),
  label text NOT NULL,
  price_cents integer CHECK (price_cents > 0),
  weight_g integer CHECK (weight_g > 0),
  length_cm integer CHECK (length_cm > 0),
  width_cm integer CHECK (width_cm > 0),
  height_cm integer CHECK (height_cm > 0),
  photo_id uuid REFERENCES photos (id),
  photo_alt text NOT NULL DEFAULT '',
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  position integer NOT NULL,
  removed_at timestamptz
);
CREATE INDEX product_sizes_product_id ON product_sizes (product_id);
CREATE UNIQUE INDEX product_sizes_current_label ON product_sizes (product_id, lower(label)) WHERE removed_at IS NULL;

-- One row.
CREATE TABLE store_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  legal_name text NOT NULL DEFAULT '',
  cnpj text NOT NULL DEFAULT '',
  cep text NOT NULL DEFAULT '',
  street text NOT NULL DEFAULT '',
  number text NOT NULL DEFAULT '',
  complement text NOT NULL DEFAULT '',
  district text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  whatsapp text NOT NULL,
  origin_cep text NOT NULL DEFAULT '',
  preparation_days integer CHECK (preparation_days BETWEEN 0 AND 60),
  pickup boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1
);
INSERT INTO store_settings (whatsapp) VALUES ('5548936182576');

INSERT INTO products (slug, collection, name, scent, mood, published, position) VALUES
  ('grande-alegria', 'natal-2026', 'Grande Alegria', 'Laranja e canela', '', true, 1),
  ('tesouros', 'natal-2026', 'Tesouros', 'Cedro e mirra', '', true, 2),
  ('belem', 'natal-2026', 'Belém', 'Vinho tinto', '', true, 3),
  ('doce-entardecer', 'rituais', 'Doce Entardecer', 'Cereja & Avelã', 'Aconchego, recompensa, fim de tarde', true, 1),
  ('calma', 'rituais', 'Calma', 'Lavanda Francesa', 'Descanso, desacelerar, noite', true, 2),
  ('clara-manha', 'rituais', 'Clara Manhã', 'Chá Branco', 'Leveza, recomeço, frescor', true, 3);

WITH seed (slug, label, price_cents, position, path, width, height, alt) AS (
  VALUES
    ('grande-alegria', '150 g', 7000, 1, '/assets/natal-grande-alegria.webp', 676, 720, 'Vela Grande Alegria, laranja e canela, 150 g, em vidro com tampa dourada.'),
    ('tesouros', '150 g', 7000, 1, '/assets/natal-tesouros.webp', 677, 720, 'Vela Tesouros, cedro e mirra, 150 g, em vidro com tampa dourada.'),
    ('belem', '150 g', 7000, 1, '/assets/natal-belem.webp', 676, 720, 'Vela Belém, vinho tinto, 150 g, em vidro com tampa dourada.'),
    ('doce-entardecer', '100 g', 5000, 1, '/assets/doce-100.jpg', 1050, 1400, 'Vela Doce Entardecer de 100 g.'),
    ('doce-entardecer', '170 g', 6500, 2, '/assets/doce-170.jpg', 1050, 1400, 'Vela Doce Entardecer de 170 g, acesa, com rótulo terracota.'),
    ('calma', '100 g', 5000, 1, '/assets/calma-100.jpg', 1050, 1400, 'Vela Calma de 100 g.'),
    ('calma', '170 g', 6500, 2, '/assets/calma-170.jpg', 1050, 1400, 'Vela Calma de 170 g, com rótulo lavanda, sobre uma bandeja de madeira.'),
    ('clara-manha', '100 g', 5000, 1, '/assets/clara-100.jpg', 1050, 1400, 'Vela Clara Manhã de 100 g.'),
    ('clara-manha', '170 g', 6500, 2, '/assets/clara-170.jpg', 1050, 1400, 'Vela Clara Manhã de 170 g, com rótulo verde, sobre madeira.')
), seeded_photos AS (
  INSERT INTO photos (path, width, height) SELECT path, width, height FROM seed RETURNING id, path
)
INSERT INTO product_sizes (product_id, label, price_cents, position, photo_id, photo_alt)
SELECT products.id, seed.label, seed.price_cents, seed.position, seeded_photos.id, seed.alt
FROM seed
JOIN products ON products.slug = seed.slug
JOIN seeded_photos ON seeded_photos.path = seed.path;
