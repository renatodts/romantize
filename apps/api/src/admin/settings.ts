import type { CompanyForm, PanelSettings, ShippingForm } from "@romantize/core";
import { formatCep, formatCnpj, formatWhatsapp } from "@romantize/core";
import type { Database, Queries, Row } from "../database.ts";
import { Fields, parseCep, parseCnpj, parseEmail, parseState, parseWhatsapp, wholeNumber } from "./fields.ts";
import { type Author, compare, writeLog } from "./log.ts";
import type { Outcome } from "./outcome.ts";

const companyColumns = {
  legalName: "legal_name",
  cnpj: "cnpj",
  stateRegister: "state_register",
  cep: "cep",
  street: "street",
  number: "number",
  complement: "complement",
  district: "district",
  city: "city",
  state: "state",
  email: "email",
  whatsapp: "whatsapp",
} satisfies Record<keyof CompanyForm, string>;

const shippingColumns = {
  originCep: "origin_cep",
  preparationDays: "preparation_days",
  pickup: "pickup",
} satisfies Record<keyof ShippingForm, string>;

export async function readSettings(queries: Queries): Promise<PanelSettings> {
  const { rows } = await queries.query<Record<string, string> & { version: number; pickup: boolean }>(
    "SELECT * FROM store_settings",
  );
  const row = rows[0];
  if (!row) throw new Error("store_settings has no row");
  const text = (column: string) => row[column] ?? "";
  return {
    version: row.version,
    company: {
      legalName: text("legal_name"),
      cnpj: formatCnpj(text("cnpj")),
      stateRegister: text("state_register"),
      cep: formatCep(text("cep")),
      street: text("street"),
      number: text("number"),
      complement: text("complement"),
      district: text("district"),
      city: text("city"),
      state: text("state"),
      email: text("email"),
      whatsapp: formatWhatsapp(text("whatsapp")),
    },
    shipping: {
      originCep: formatCep(text("origin_cep")),
      preparationDays: String(row.preparation_days ?? ""),
      pickup: row.pickup,
    },
  };
}

export function saveCompany(database: Database, author: Author, body: Record<string, unknown>) {
  const fields = new Fields();
  const text = (name: keyof CompanyForm, max: number) => fields.text(name, body[name], { max });
  const values: Row = {
    legal_name: text("legalName", 120),
    cnpj: fields.parsed("cnpj", body.cnpj, parseCnpj) ?? "",
    cep: fields.parsed("cep", body.cep, parseCep) ?? "",
    street: text("street", 120),
    number: text("number", 20),
    complement: text("complement", 60),
    district: text("district", 80),
    city: text("city", 80),
    state: fields.parsed("state", body.state, parseState) ?? "",
    email: fields.parsed("email", body.email, parseEmail) ?? "",
    whatsapp: fields.parsed("whatsapp", body.whatsapp, parseWhatsapp),
  };
  // A page opened before this field existed does not send it.
  if (body.stateRegister !== undefined) {
    values.state_register =
      fields.parsed("stateRegister", body.stateRegister, (typed) => {
        const digits = typed.replace(/[.\-/\s]/g, "");
        return /^\d{8,14}$/.test(digits) ? digits : null;
      }) ?? "";
  }
  if (values.whatsapp === null) fields.refuse("whatsapp", "required");
  return save(database, author, "company", body.version, fields, values);
}

export function saveShipping(database: Database, author: Author, body: Record<string, unknown>) {
  const fields = new Fields();
  const values: Row = {
    origin_cep: fields.parsed("originCep", body.originCep, parseCep) ?? "",
    preparation_days: fields.parsed("preparationDays", body.preparationDays, wholeNumber(0, 60)),
    pickup: body.pickup === true,
  };
  return save(database, author, "shipping", body.version, fields, values);
}

async function save(
  database: Database,
  author: Author,
  area: "company" | "shipping",
  version: unknown,
  fields: Fields,
  values: Row,
): Promise<Outcome<PanelSettings>> {
  if (!fields.valid) return { refused: fields.problems };
  return database.transaction(async (queries) => {
    await queries.query("SELECT 1 FROM store_settings FOR UPDATE");
    const before = await readSettings(queries);
    if (before.version !== version) return { problem: "changed_elsewhere" };
    const columns = Object.keys(values);
    await queries.query(
      `UPDATE store_settings SET ${columns.map((column, i) => `${column} = $${i + 1}`)}, version = version + 1`,
      Object.values(values),
    );
    const after = await readSettings(queries);
    const changes =
      area === "company"
        ? compare(before.company, after.company, Object.keys(companyColumns) as (keyof CompanyForm)[])
        : compare(before.shipping, after.shipping, Object.keys(shippingColumns) as (keyof ShippingForm)[]);
    if (changes.length > 0) await writeLog(queries, author, area, "", changes);
    return { saved: after };
  });
}
