-- The terms of the last `sale.won` that was taken, while they are not the ones in the row: a payment is still
-- open, or the sale was already paid. The next version is compared with them, and a received sale keeps their
-- prices. Without anything about the customer.
ALTER TABLE won_sales ADD COLUMN latest jsonb;
