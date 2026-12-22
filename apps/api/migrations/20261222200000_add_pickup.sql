-- The customer comes for the order, so its address columns are empty text.
ALTER TABLE orders ADD COLUMN pickup boolean NOT NULL DEFAULT false;
