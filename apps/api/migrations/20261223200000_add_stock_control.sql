-- False when the candle is for sale without a count. Its count stays stored, for when the control is back on.
ALTER TABLE products ADD COLUMN tracks_stock boolean NOT NULL DEFAULT true;
