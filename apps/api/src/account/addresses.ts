import { type Address, addressLimit, type CustomerForm, formatCep, type SavedAddress } from "@romantize/core";
import { Fields } from "../admin/fields.ts";
import type { Database, Queries } from "../database.ts";
import { readAddress } from "../store/customer.ts";
import { isUuid } from "../store/sale.ts";
import { AccountRefusal } from "./refusal.ts";

const valuesOf = ({ cep, street, number, complement, district, city, state }: Address) => [
  cep,
  street,
  number,
  complement,
  district,
  city,
  state,
];

/** The main one first, then the newest. */
export async function listAddresses(queries: Queries, customer: string): Promise<SavedAddress[]> {
  const { rows } = await queries.query<SavedAddress>(
    `SELECT id, main, cep, street, number, complement, district, city, state FROM customer_addresses
     WHERE customer_id = $1 ORDER BY main DESC, created_at DESC`,
    [customer],
  );
  return rows.map((row) => ({ ...row, cep: formatCep(row.cep) }));
}

/**
 * One change at a time in each account. An order being made holds a share of the same row, and does not wait.
 * False when the account was erased meanwhile.
 */
async function holdCustomer(queries: Queries, customer: string) {
  const { rows } = await queries.query(`SELECT 1 FROM customers WHERE "id" = $1 FOR NO KEY UPDATE`, [customer]);
  return rows.length > 0;
}

function read(body: Record<string, unknown>) {
  const fields = new Fields();
  const address = readAddress(fields, body);
  if (!fields.valid) throw new AccountRefusal("invalid", fields.problems);
  return address;
}

export async function addAddress(database: Database, customer: string, body: Record<string, unknown>) {
  const address = read(body);
  await database.transaction(async (queries) => {
    if (!(await holdCustomer(queries, customer))) throw new AccountRefusal("signed_out");
    const id = await insertAddress(queries, customer, address);
    if (!id) throw new AccountRefusal("too_many_addresses");
    if (body.main === true) await setMain(queries, customer, id);
  });
}

/** Null when there is no room. The first is the main one. */
async function insertAddress(queries: Queries, customer: string, address: Address) {
  const { rows } = await queries.query<{ id: string }>(
    `INSERT INTO customer_addresses (customer_id, cep, street, number, complement, district, city, state, main)
     SELECT $1, $2, $3, $4, $5, $6, $7, $8, count(*) = 0 FROM customer_addresses WHERE customer_id = $1
     HAVING count(*) < $9 RETURNING id`,
    [customer, ...valuesOf(address), addressLimit],
  );
  return rows[0]?.id ?? null;
}

async function setMain(queries: Queries, customer: string, id: string) {
  await queries.query("UPDATE customer_addresses SET main = false WHERE customer_id = $1 AND main AND id <> $2", [
    customer,
    id,
  ]);
  await queries.query("UPDATE customer_addresses SET main = true WHERE customer_id = $1 AND id = $2", [customer, id]);
}

export async function changeAddress(database: Database, customer: string, id: string, body: Record<string, unknown>) {
  if (!isUuid(id)) throw new AccountRefusal("not_found");
  const address = read(body);
  await database.transaction(async (queries) => {
    await holdCustomer(queries, customer);
    const { rows } = await queries.query(
      `UPDATE customer_addresses SET cep = $3, street = $4, number = $5, complement = $6, district = $7, city = $8,
         state = $9 WHERE customer_id = $1 AND id = $2 RETURNING id`,
      [customer, id, ...valuesOf(address)],
    );
    if (rows.length === 0) throw new AccountRefusal("not_found");
    if (body.main === true) await setMain(queries, customer, id);
  });
}

export async function removeAddress(database: Database, customer: string, id: string) {
  if (!isUuid(id)) throw new AccountRefusal("not_found");
  await database.transaction(async (queries) => {
    await holdCustomer(queries, customer);
    const { rows } = await queries.query<{ main: boolean }>(
      "DELETE FROM customer_addresses WHERE customer_id = $1 AND id = $2 RETURNING main",
      [customer, id],
    );
    if (!rows[0]) throw new AccountRefusal("not_found");
    const newest = rows[0].main && (await listAddresses(queries, customer))[0];
    if (newest) await setMain(queries, customer, newest.id);
  });
}

/**
 * Keeps what a purchase typed: a new address, and the WhatsApp and CPF that the account did not have. Runs
 * inside the order's transaction, and never stops the order.
 */
export async function rememberPurchase(queries: Queries, customer: string, form: CustomerForm, pickup: boolean) {
  if (!(await holdCustomer(queries, customer))) return;
  await queries.query(
    `UPDATE customers SET whatsapp = CASE WHEN whatsapp = '' THEN $2 ELSE whatsapp END,
       cpf = CASE WHEN cpf = '' THEN $3 ELSE cpf END WHERE "id" = $1`,
    [customer, form.whatsapp, form.cpf],
  );
  if (pickup) return;
  const plain = (address: Address) => valuesOf({ ...address, cep: address.cep.replace("-", "") }).join("\n").toLowerCase();
  const saved = await listAddresses(queries, customer);
  if (!saved.some((address) => plain(address) === plain(form))) await insertAddress(queries, customer, form);
}
