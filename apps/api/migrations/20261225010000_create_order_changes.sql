-- Each change of an order that superbaileys is told about, whoever made it. Only added to, and with no foreign key, so that
-- it never locks an order. A reader takes a SHARE lock first, because versions are given before they are
-- committed: without it, one could be passed over for good.
CREATE TABLE order_changes (
  version bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_changes_order_id ON order_changes (order_id, version);

-- How far each order was told.
CREATE TABLE order_sends (
  order_id uuid PRIMARY KEY,
  -- The last change of the order that is known here.
  version bigint NOT NULL,
  -- The one that superbaileys accepted.
  accepted bigint,
  -- Accepted by nobody: there was no address to send to.
  simulated boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  failing_since timestamptz,
  -- Given up, until a new change or a person starts it again.
  stopped_at timestamptz,
  problem text NOT NULL DEFAULT ''
);
CREATE INDEX order_sends_version ON order_sends (version);

CREATE FUNCTION note_order_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN
    INSERT INTO order_changes (order_id) VALUES (NEW.id);
  ELSIF TG_TABLE_NAME = 'refunds' THEN
    INSERT INTO order_changes (order_id) SELECT order_id FROM payments WHERE id = NEW.payment_id;
  ELSE
    INSERT INTO order_changes (order_id) VALUES (NEW.order_id);
  END IF;
  RETURN NULL;
END $$;

-- Only for what the message says. A check of a parcel, or a new try of a refund, tells nothing.
CREATE TRIGGER orders_made AFTER INSERT ON orders FOR EACH ROW EXECUTE FUNCTION note_order_change();
CREATE TRIGGER orders_changed AFTER UPDATE ON orders FOR EACH ROW
  WHEN ((OLD.status, OLD.paid_at, OLD.paid_by, OLD.preparing_at, OLD.sent_at, OLD.delivered_at, OLD.undelivered_at,
         OLD.withdrawal_asked_at, OLD.withdrawal_closed_at)
    IS DISTINCT FROM (NEW.status, NEW.paid_at, NEW.paid_by, NEW.preparing_at, NEW.sent_at, NEW.delivered_at, NEW.undelivered_at,
         NEW.withdrawal_asked_at, NEW.withdrawal_closed_at))
  EXECUTE FUNCTION note_order_change();
CREATE TRIGGER shipments_made AFTER INSERT ON shipments FOR EACH ROW
  WHEN (NEW.status IN ('posted', 'delivered', 'undelivered')) EXECUTE FUNCTION note_order_change();
CREATE TRIGGER shipments_changed AFTER UPDATE ON shipments FOR EACH ROW
  WHEN ((OLD.service, OLD.tracking, OLD.status IN ('posted', 'delivered', 'undelivered'))
      IS DISTINCT FROM (NEW.service, NEW.tracking, NEW.status IN ('posted', 'delivered', 'undelivered'))
    AND (OLD.status IN ('posted', 'delivered', 'undelivered') OR NEW.status IN ('posted', 'delivered', 'undelivered')))
  EXECUTE FUNCTION note_order_change();
CREATE TRIGGER refunds_made AFTER INSERT ON refunds FOR EACH ROW EXECUTE FUNCTION note_order_change();
CREATE TRIGGER refunds_changed AFTER UPDATE ON refunds FOR EACH ROW
  WHEN ((OLD.status, OLD.cents) IS DISTINCT FROM (NEW.status, NEW.cents)) EXECUTE FUNCTION note_order_change();

-- The orders of before are told too, oldest first.
INSERT INTO order_changes (order_id) SELECT id FROM orders ORDER BY number;
