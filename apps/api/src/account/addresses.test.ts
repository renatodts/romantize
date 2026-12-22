import type { Account } from "@romantize/core";
import { beforeEach, describe, expect, test } from "vitest";
import { Browser } from "../staff/staff.testing.ts";
import { createOrder } from "../store/purchase.ts";
import { refusal } from "../store/store.testing.ts";
import { createTestAccounts } from "./account.testing.ts";

let shop: Awaited<ReturnType<typeof createTestAccounts>>;
let ana: Browser;
beforeEach(async () => {
  shop = await createTestAccounts();
  ana = await shop.join("ana@example.com");
});

const home = {
  cep: "88010-000",
  street: "Rua das Flores",
  number: "10",
  complement: "",
  district: "Centro",
  city: "Florianópolis",
  state: "SC",
};
const read = async (browser = ana) => (await (await browser.get("/account")).json()) as Account;
const add = (changes: object = {}, browser = ana) => browser.post("/account/addresses", { ...home, ...changes });
const remove = (id: string | undefined, browser = ana) => browser.send("DELETE", `/account/addresses/${id}`);
const streets = async () => (await read()).addresses.map(({ number, main }) => (main ? `${number} main` : number));

test("the details follow the rules of the purchase, and only the name is required", async () => {
  const save = (body: object) => ana.put("/account/details", body);
  expect(await (await save({ name: " Ana  Lima ", whatsapp: "(48) 93618-2576", cpf: "52998224725" })).json()).toMatchObject({
    name: "Ana Lima",
    email: "ana@example.com",
    whatsapp: "48 93618-2576",
    cpf: "529.982.247-25",
  });
  expect(await refusal(await save({ name: "", whatsapp: "123", cpf: "11111111111" }))).toEqual([
    400,
    "invalid",
    { name: "required", whatsapp: "invalid", cpf: "invalid" },
  ]);
  expect((await read()).name).toBe("Ana Lima");
  expect(await (await save({ name: "Ana", whatsapp: "", cpf: "" })).json()).toMatchObject({ whatsapp: "", cpf: "" });
});

describe("addresses", () => {
  test("are added, changed and read as people write them", async () => {
    expect((await (await add({ cep: "88010000" })).json()).addresses).toEqual([
      { ...home, id: expect.any(String), main: true },
    ]);
    const id = (await read()).addresses[0]?.id;
    await ana.put(`/account/addresses/${id}`, { ...home, number: "12" });
    expect(await streets()).toEqual(["12 main"]);
    expect(await refusal(await add({ cep: "1", number: "" }))).toEqual([
      400,
      "invalid",
      { cep: "invalid", number: "required" },
    ]);
  });

  test("have one main, the first, which passes to the newest when it is removed", async () => {
    for (const number of ["1", "2", "3"]) await add({ number });
    expect(await streets()).toEqual(["1 main", "3", "2"]);
    const { addresses } = await read();
    await ana.put(`/account/addresses/${addresses[2]?.id}`, { ...addresses[2], main: true });
    expect(await streets()).toEqual(["2 main", "3", "1"]);
    await remove(addresses[2]?.id);
    expect(await streets()).toEqual(["3 main", "1"]);
    await remove(addresses[0]?.id);
    expect(await streets()).toEqual(["3 main"]);
    await remove(addresses[1]?.id);
    expect(await streets()).toEqual([]);
  });

  test("are at most ten", async () => {
    for (let number = 1; number <= 10; number++) expect((await add({ number: `${number}` })).status).toBe(200);
    expect(await refusal(await add())).toEqual([409, "too_many_addresses"]);
    // The purchase goes on, and nothing is added.
    await shop.buy(ana, { account: true, remember: true });
    expect((await read()).addresses).toHaveLength(10);
  });

  test("of someone else answer as if they did not exist", async () => {
    await add();
    const id = (await read()).addresses[0]?.id;
    const bia = await shop.join("bia@example.com");
    const missing = [404, "not_found"];
    expect(await refusal(await bia.put(`/account/addresses/${id}`, { ...home, number: "99", main: true }))).toEqual(missing);
    expect(await refusal(await remove(id, bia))).toEqual(missing);
    expect(await refusal(await remove("nada"))).toEqual(missing);
    expect(await refusal(await remove(id, new Browser(shop.api)))).toEqual([401, "signed_out"]);
    expect(await streets()).toEqual(["10 main"]);
  });
});

describe("a purchase that is to be remembered", () => {
  const buy = (changes: object = {}) => shop.buy(ana, { account: true, remember: true, ...changes });

  test("saves its address once, and fills only what was empty", async () => {
    await buy();
    const first = await read();
    expect(first.addresses).toHaveLength(1);
    expect([first.whatsapp, first.cpf]).not.toContain("");
    await buy({ street: ` ${first.addresses[0]?.street.toUpperCase()} `, whatsapp: "11988887777" });
    expect(await read()).toEqual(first);
    await buy({ number: "77" });
    expect((await read()).addresses.map(({ number, main }) => [number, main])).toEqual([
      [first.addresses[0]?.number, true],
      ["77", false],
    ]);
  });

  test("saves no address for a pickup", async () => {
    await buy({ delivery: "pickup", shippingId: "", expected: { itemsCents: 6500, shippingCents: 0 } });
    expect(await read()).toMatchObject({ addresses: [], cpf: expect.stringMatching(/\d/) });
  });

  test("is made when the account is erased at the same moment", async () => {
    const erased = { id: "erased", name: "Ana", email: shop.form().email.toLowerCase(), confirmed: true };
    await createOrder(shop.store, shop.form({ account: true, remember: true }), erased);
    const { rows } = await shop.database.query("SELECT customer_id FROM orders");
    expect(rows).toEqual([{ customer_id: null }]);
    expect(await shop.count("customer_addresses")).toBe(0);
  });

  test("saves nothing when unmarked, or without the account", async () => {
    await buy({ remember: false });
    await buy({ account: false });
    await shop.buy(new Browser(shop.api), { remember: true });
    expect(await read()).toMatchObject({ addresses: [], whatsapp: "", cpf: "" });
  });
});
