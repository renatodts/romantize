import type { TeamContacts } from "@romantize/core";
import type { Queries } from "../database.ts";
import type { Store } from "../store/store.ts";
import { foldText, foldedColumn } from "../store/folding.ts";

/** A contact as superbaileys has it now. */
export interface ChangedContact {
  id: string;
  version: number;
  name: string;
  whatsapp: string;
  email: string;
  /** Where the conversation with it is, or empty. Of any host: whoever shows it checks that first. */
  conversationUrl: string;
}

export interface DeletedContact {
  id: string;
  version: number;
  deleted: true;
}

/** Follows a contact. False when what is here is as new, or its person asked to be erased. */
export async function takeContact(store: Store, contact: ChangedContact | DeletedContact) {
  const nothing = { name: "", whatsapp: "", email: "", conversationUrl: "" };
  const { name, whatsapp, email, conversationUrl } = "deleted" in contact ? nothing : contact;
  const { rows } = await store.database.query(
    `INSERT INTO contacts (external_id, version, name, whatsapp, email, test, deleted_at, conversation_url)
     VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN now() END, $8)
     ON CONFLICT (external_id) DO UPDATE SET version = EXCLUDED.version, name = EXCLUDED.name, whatsapp = EXCLUDED.whatsapp,
       email = EXCLUDED.email, test = EXCLUDED.test, deleted_at = EXCLUDED.deleted_at,
       conversation_url = EXCLUDED.conversation_url, updated_at = now()
     WHERE contacts.version < EXCLUDED.version AND contacts.erased_at IS NULL
     RETURNING 1`,
    [contact.id, contact.version, name, whatsapp, email, store.test, "deleted" in contact, conversationUrl],
  );
  return rows.length > 0;
}

/**
 * Erases what came from superbaileys about whoever owns an email: contacts with it, contacts named by the sales with it, and
 * the sales that nobody paid. What was bought, or whose money came, stays, as the orders do.
 */
export async function forgetPerson(queries: Queries, email: string, test: boolean) {
  const { rows } = await queries.query<{ id: string }>(
    `INSERT INTO contacts (external_id, version, test, erased_at)
     SELECT external_id, version, test, now() FROM contacts WHERE email = $1
     UNION SELECT contact_id, 0, $2, now() FROM won_sales
       WHERE email = $1 AND contact_id IS NOT NULL AND contact_id NOT IN (SELECT external_id FROM contacts WHERE email = $1)
     ON CONFLICT (external_id) DO UPDATE SET name = '', whatsapp = '', email = '', conversation_url = '', erased_at = now(), updated_at = now()
     RETURNING external_id AS id`,
    [email, test],
  );
  const theirs = [email, rows.map(({ id }) => id)];
  // Whoever is making an order of one of them ends first, and the next statement sees that order.
  await queries.query("SELECT 1 FROM won_sales WHERE email = $1 OR contact_id = ANY($2::text[]) ORDER BY id FOR UPDATE", theirs);
  // One that is being paid ends as lost only if that payment does not come.
  await queries.query(
    `UPDATE won_sales SET name = '', whatsapp = '', email = '', link_sent_to = '', next = NULL, latest = NULL, lost_at = COALESCE(lost_at, now()),
       erased_at = now(), updated_at = now()
     WHERE (email = $1 OR contact_id = ANY($2::text[])) AND order_id IS NULL AND NOT received AND received_by_team_at IS NULL
       AND COALESCE(next->>'received', latest->>'received', 'false') <> 'true'`,
    theirs,
  );
  // What only the store knew of who buys goes from every sale, and so does what was asked of the CRM about them.
  await queries.query("UPDATE won_sales SET buyer = NULL, complete_at = NULL WHERE email = $1 OR buyer->'held'->>'email' = $1 OR contact_id = ANY($2::text[]) OR erased_at IS NOT NULL", theirs);
  await queries.query(
    `DELETE FROM sale_requests WHERE request->'contact'->>'email' = $1
       OR sale_id IN (SELECT id FROM won_sales WHERE email = $1 OR contact_id = ANY($2::text[]) OR erased_at IS NOT NULL)`,
    theirs,
  );
  await queries.query(
    `UPDATE purchase_messages SET recipient = '', said = '', request = NULL, next_at = NULL
     WHERE sale_id IN (SELECT id FROM won_sales WHERE erased_at IS NOT NULL)`,
  );
  // An order stays, but nothing about it goes again to the CRM.
  await queries.query(
    "UPDATE purchase_messages SET request = NULL, next_at = NULL WHERE request IS NOT NULL AND order_id IN (SELECT id FROM orders WHERE lower(email) = $1)",
    [email],
  );
}

const pageSize = 30;

/** The contacts by name, or those that have the text `q`. `after` is the id of the last one already shown. */
export async function listContacts(queries: Queries, { q = "", after = "" }: { q?: string; after?: string }): Promise<TeamContacts> {
  const text = foldText(q);
  const digits = q.replace(/\D/g, "");
  const { rows } = await queries.query<TeamContacts["contacts"][number]>(
    `SELECT external_id AS id, name, whatsapp, email, test FROM contacts
     WHERE deleted_at IS NULL AND erased_at IS NULL
       AND ($1 = '' OR position($1 IN ${foldedColumn("name")}) > 0 OR position($1 IN lower(email)) > 0
         OR ($2 <> '' AND position($2 IN whatsapp) > 0))
       AND ($3 = '' OR (name, external_id) > (SELECT name, external_id FROM contacts WHERE external_id = $3))
     ORDER BY name, external_id LIMIT $4`,
    [text, digits.length >= 4 ? digits : "", after, pageSize + 1],
  );
  return { contacts: rows.slice(0, pageSize), more: rows.length > pageSize };
}
