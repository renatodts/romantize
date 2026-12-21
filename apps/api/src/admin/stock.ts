import { type StockMovement, stockReasons } from "@romantize/core";
import type { Database, Queries } from "../database.ts";
import { Fields, wholeNumber } from "./fields.ts";
import { type Author, writeLog } from "./log.ts";
import type { Outcome } from "./outcome.ts";

interface SizeRow {
  stock: number;
  label: string;
  product: string;
}

/** Records a new count of one size, against the count the person was looking at. */
export async function countStock(
  database: Database,
  author: Author,
  sizeId: string,
  body: Record<string, unknown>,
): Promise<Outcome<{ stock: number }>> {
  const fields = new Fields();
  const quantity = fields.parsed("quantity", body.quantity, wholeNumber(0, 100_000));
  if (quantity === null) fields.refuse("quantity", "required");
  const reason = stockReasons.find((option) => option === body.reason);
  if (!reason) fields.refuse("reason", "required");
  if (quantity === null || !reason || !fields.valid) return { refused: fields.problems };

  return database.transaction(async (queries) => {
    const { rows } = await queries.query<SizeRow>(
      `SELECT product_sizes.stock, product_sizes.label, products.name AS product
       FROM product_sizes JOIN products ON products.id = product_sizes.product_id
       WHERE product_sizes.id = $1 AND product_sizes.removed_at IS NULL FOR UPDATE OF product_sizes`,
      [sizeId],
    );
    const size = rows[0];
    if (!size) return { problem: "not_found" };
    if (size.stock !== body.expected) return { problem: "changed_elsewhere" };
    if (size.stock === quantity) return { refused: { quantity: "unchanged" } };

    await queries.query("UPDATE product_sizes SET stock = $2 WHERE id = $1", [sizeId, quantity]);
    await queries.query(
      `INSERT INTO stock_movements (size_id, from_quantity, to_quantity, reason, user_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [sizeId, size.stock, quantity, reason, author.id],
    );
    await writeLog(queries, author, "stock", size.product, [
      { field: "stock", size: size.label, from: size.stock, to: quantity },
    ]);
    return { saved: { stock: quantity } };
  });
}

export async function readMovements(queries: Queries, sizeId: string) {
  const { rows } = await queries.query<StockMovement>(
    `SELECT stock_movements.at, "user"."name" AS by, from_quantity AS "from", to_quantity AS "to", reason
     FROM stock_movements LEFT JOIN "user" ON "user"."id" = stock_movements.user_id
     WHERE size_id = $1 ORDER BY stock_movements.id DESC LIMIT 100`,
    [sizeId],
  );
  return rows;
}
