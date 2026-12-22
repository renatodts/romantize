-- Collections become records the team edits, and the site's large photos leave its code.

-- "wide" is for computers and "tall" for phones. "home" is the collection's section on the home, and
-- "page" is the top of its own page.
CREATE TABLE collections (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  -- The public address, /colecoes/<slug>. Customers share it, so it never changes.
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  -- Written on the home after the number of fragrances.
  text text NOT NULL DEFAULT '',
  position integer NOT NULL,
  home_wide_id uuid REFERENCES photos (id),
  home_tall_id uuid REFERENCES photos (id),
  page_wide_id uuid REFERENCES photos (id),
  page_tall_id uuid REFERENCES photos (id),
  version integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX collections_name ON collections (lower(name));

-- A place of the site with a photo and words of its own. A new place is a new row.
CREATE TABLE banners (
  place text PRIMARY KEY,
  position integer NOT NULL,
  title text NOT NULL,
  text text NOT NULL DEFAULT '',
  wide_id uuid REFERENCES photos (id),
  tall_id uuid REFERENCES photos (id),
  version integer NOT NULL DEFAULT 1
);

INSERT INTO photos (path, width, height)
SELECT '/assets/placeholders/' || name || '-wide.jpg', 1920, 1080
FROM unnest(ARRAY['home-rituais', 'home-natal', 'home-velas', 'home-historia']) AS name
UNION ALL
SELECT '/assets/placeholders/' || name || '-tall.jpg', 1080, 1920
FROM unnest(ARRAY['home-rituais', 'home-natal', 'home-velas', 'home-historia']) AS name
UNION ALL
SELECT '/assets/placeholders/' || name || '-wide.jpg', 1920, 800
FROM unnest(ARRAY['colecao-rituais', 'colecao-natal']) AS name
UNION ALL
SELECT '/assets/placeholders/' || name || '-tall.jpg', 1080, 1350
FROM unnest(ARRAY['colecao-rituais', 'colecao-natal']) AS name;

INSERT INTO collections (id, slug, name, text, position, home_wide_id, home_tall_id, page_wide_id, page_tall_id)
SELECT seed.id, seed.slug, seed.name, seed.text, seed.position,
  (SELECT id FROM photos WHERE path = '/assets/placeholders/home-' || seed.photo || '-wide.jpg'),
  (SELECT id FROM photos WHERE path = '/assets/placeholders/home-' || seed.photo || '-tall.jpg'),
  (SELECT id FROM photos WHERE path = '/assets/placeholders/colecao-' || seed.photo || '-wide.jpg'),
  (SELECT id FROM photos WHERE path = '/assets/placeholders/colecao-' || seed.photo || '-tall.jpg')
FROM (VALUES
  ('rituais', 'pequenos-rituais', 'Pequenos Rituais', 'para desacelerar', 1, 'rituais'),
  ('natal-2026', 'natal-2026', 'Natal', 'para celebrar', 2, 'natal')
) AS seed (id, slug, name, text, position, photo);

INSERT INTO banners (place, position, title, text, wide_id, tall_id)
SELECT seed.place, seed.position, seed.title, seed.text,
  (SELECT id FROM photos WHERE path = '/assets/placeholders/home-' || seed.place || '-wide.jpg'),
  (SELECT id FROM photos WHERE path = '/assets/placeholders/home-' || seed.place || '-tall.jpg')
FROM (VALUES
  ('velas', 1, 'Todas as velas', 'Feitas à mão com cera 100% vegetal'),
  ('historia', 2, 'Nossa história', 'Não vendemos velas. Criamos pausas.')
) AS seed (place, position, title, text);

-- The two names this check allowed are now rows, and the version still running keeps writing them.
ALTER TABLE products DROP CONSTRAINT products_collection_check;
ALTER TABLE products ADD CONSTRAINT products_collection FOREIGN KEY (collection) REFERENCES collections (id);
