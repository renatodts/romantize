-- What a candle's page tells beyond its sizes and prices.
ALTER TABLE products ADD COLUMN description text NOT NULL DEFAULT '';
ALTER TABLE product_sizes ADD COLUMN burn_hours integer CHECK (burn_hours BETWEEN 1 AND 500);

-- Shown after the photos of the sizes.
CREATE TABLE product_photos (
  product_id uuid NOT NULL REFERENCES products (id),
  position integer NOT NULL,
  photo_id uuid NOT NULL REFERENCES photos (id),
  alt text NOT NULL DEFAULT '',
  PRIMARY KEY (product_id, position)
);
