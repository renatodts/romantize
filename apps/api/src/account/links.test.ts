import { beforeEach, describe, expect, test } from "vitest";
import { Browser } from "../staff/staff.testing.ts";
import { sendEmails } from "../store/outbox.ts";
import { refusal } from "../store/store.testing.ts";
import { createTestAccounts, password } from "./account.testing.ts";

let shop: Awaited<ReturnType<typeof createTestAccounts>>;
let ana: Browser;
beforeEach(async () => {
  shop = await createTestAccounts();
  ana = await shop.join("ana@example.com");
});

const visitor = () => new Browser(shop.api);
const newPassword = "outra senha longa";
const rowsOf = async (text: string) => (await shop.database.query<Record<string, unknown>>(text)).rows;
/** The emails of accounts, the oldest first. */
const emails = async (kind = "") =>
  (await rowsOf(`SELECT recipient, subject, html, text FROM outbox_emails WHERE key LIKE 'account-${kind}%' ORDER BY created_at`)) as {
    recipient: string;
    subject: string;
    html: string;
    text: string;
  }[];
const tokenOf = async (kind: "confirm" | "reset") => (await emails(kind)).at(-1)?.text.match(/#([\w-]+)/)?.[1] ?? "";
const confirm = (browser: Browser, token: string) => browser.post("/account/confirm", { token });
const recover = (email = "ana@example.com") => visitor().post("/account/recovery", { email });
const reset = async (browser = visitor(), typed = newPassword) =>
  browser.post("/account/reset", { token: await tokenOf("reset"), password: typed });
const signIn = async (typed: string) =>
  (await visitor().post("/account/sign-in", { email: "ana@example.com", password: typed })).status;

describe("confirming the email", () => {
  test("shows the orders made with it and no account, before and after, and nobody else's", async () => {
    const guest = await shop.buy(visitor());
    const bia = await shop.join("bia@example.com");
    // Bia's own order. It cannot have another email, so the tie is written here to see that it wins.
    const hers = await shop.buy(bia, { account: true, email: "bia@example.com" });
    await shop.database.query("UPDATE orders SET email = 'ana@example.com' WHERE number = $1", [hers]);
    expect(await shop.listed(ana)).toEqual([]);

    expect(await (await confirm(ana, await tokenOfAna())).json()).toMatchObject({ email: "ana@example.com", confirmed: true });
    expect(await shop.listed(ana)).toEqual([guest]);
    const later = await shop.buy(visitor());
    expect(await shop.listed(ana)).toEqual([later, guest]);
    expect(await shop.listed(bia)).toEqual([hers]);
  });

  const tokenOfAna = async () =>
    (await emails("confirm")).find(({ recipient }) => recipient === "ana@example.com")?.text.match(/#([\w-]+)/)?.[1] ?? "";

  test("needs the session of the same account, and a link that still works", async () => {
    const token = await tokenOfAna();
    const expired = [410, "link_expired"];
    expect(await refusal(await confirm(visitor(), token))).toEqual([401, "signed_out"]);
    const bia = await shop.join("bia@example.com");
    expect(await refusal(await confirm(bia, token))).toEqual(expired);
    expect(await refusal(await confirm(ana, "invented"))).toEqual(expired);
    expect(await refusal(await ana.post("/account/confirm"))).toEqual(expired);
    await recover();
    expect(await refusal(await confirm(ana, await tokenOf("reset")))).toEqual(expired);
    await shop.database.query("UPDATE customer_links SET expires_at = now()");
    expect(await refusal(await confirm(ana, token))).toEqual(expired);
    expect(await rowsOf(`SELECT 1 FROM customers WHERE "emailVerified"`)).toEqual([]);
  });

  test("can be opened twice, and asked for again until it is done", async () => {
    await ana.post("/account/confirmation");
    expect(await emails()).toHaveLength(2);
    const token = await tokenOf("confirm");
    expect((await confirm(ana, token)).status).toBe(200);
    expect((await confirm(ana, token)).status).toBe(200);
    expect((await ana.post("/account/confirmation")).status).toBe(200);
    expect(await emails()).toHaveLength(2);
  });
});

describe("a new password by link", () => {
  test("gives the same answer to any email, and writes only to one that has an account", async () => {
    const answers = [await recover(), await recover("ninguem@example.com")];
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(await Promise.all(answers.map((answer) => answer.text()))).toEqual(['{"test":true}', '{"test":true}']);
    expect((await emails("reset")).map(({ recipient }) => recipient)).toEqual(["ana@example.com"]);
    expect(await refusal(await recover("ana"))).toEqual([400, "invalid", { email: "invalid" }]);
  });

  test("ends every session and every other link, confirms the email, and opens the account", async () => {
    await recover();
    await recover();
    const browser = visitor();
    expect((await reset(browser)).status).toBe(200);
    expect(await (await browser.get("/account")).json()).toMatchObject({ email: "ana@example.com", confirmed: true });
    expect(await (await ana.get("/account")).json()).toBeNull();
    expect(await shop.count("customer_links")).toBe(0);
    expect(await refusal(await reset())).toEqual([410, "link_expired"]);
    expect([await signIn(password), await signIn(newPassword)]).toEqual([401, 200]);
  });

  test("keeps the link when the password is refused, and not after its hour", async () => {
    await recover();
    expect(await refusal(await reset(visitor(), "curta"))).toEqual([400, "invalid", { password: "invalid" }]);
    await shop.database.query("UPDATE customer_links SET expires_at = now()");
    expect(await refusal(await reset())).toEqual([410, "link_expired"]);
    expect(await signIn(password)).toBe(200);
  });

  test("takes out what a stranger left in an account whose email was never confirmed", async () => {
    await shop.buy(ana, { account: true });
    await shop.database.query("UPDATE customers SET whatsapp = '5548999999999', cpf = '52998224725'");
    await recover();
    const owner = visitor();
    await reset(owner);
    expect(await (await owner.get("/account")).json()).toMatchObject({ name: "ana", whatsapp: "", cpf: "" });
    expect(await rowsOf("SELECT customer_id FROM orders")).toEqual([{ customer_id: null }]);
    // It has this email, now confirmed.
    expect(await shop.listed(owner)).toHaveLength(1);
  });

  test("keeps everything in an account whose email was confirmed", async () => {
    await confirm(ana, await tokenOf("confirm"));
    await shop.buy(ana, { account: true });
    await shop.database.query("UPDATE customers SET whatsapp = '5548936182576'");
    await recover();
    const browser = visitor();
    await reset(browser);
    expect(await (await browser.get("/account")).json()).toMatchObject({ name: "Ana Souza", whatsapp: "48 93618-2576" });
    expect(await rowsOf("SELECT 1 FROM orders WHERE customer_id IS NOT NULL")).toHaveLength(1);
  });
});

describe("the emails of accounts", () => {
  test("carry a link and nothing that was typed", async () => {
    await shop.join("bia@example.com", "Ligue para 0800 <b>agora</b>");
    await recover("bia@example.com");
    const sent = (await emails()).filter(({ recipient }) => recipient === "bia@example.com");
    expect(sent.map(({ subject }) => subject)).toEqual(["Confirme o seu email", "Crie uma nova senha"]);
    expect(JSON.stringify(sent)).not.toContain("0800");
    expect(sent[0]?.text).toMatch(/https:\/\/panel\.test\/conta\/confirmar#[\w-]{43}/);
    expect(sent[1]?.text).toMatch(/https:\/\/panel\.test\/conta\/nova-senha#[\w-]{43}/);
  });

  test("keep only the hash of the link, and lose their text once they are done", async () => {
    const token = await tokenOf("confirm");
    expect(JSON.stringify(await rowsOf("SELECT * FROM customer_links"))).not.toContain(token);
    await shop.buy(visitor());
    await sendEmails(shop.store);
    expect(await emails()).toEqual([{ recipient: "ana@example.com", subject: "Confirme o seu email", html: "", text: "" }]);
    expect((await rowsOf("SELECT text FROM outbox_emails WHERE key LIKE 'order-%'"))[0]?.text).toContain("Recebemos");
    // In the test store, a customer's email does not leave.
    expect(shop.sent).toEqual([]);
  });

  test("reach the team in the test store, after the emails of orders", async () => {
    await shop.database.query("UPDATE store_settings SET email = 'ana@example.com'");
    await shop.database.query(
      `INSERT INTO outbox_emails (key, recipient, subject, html, text, test, created_at)
       SELECT 'account-reset:' || n, 'ana@example.com', 'conta', '', '', true, now() - interval '2 days' FROM generate_series(1, 25) AS n`,
    );
    await shop.database.query(
      `INSERT INTO outbox_emails (key, recipient, subject, html, text, test) VALUES ('order-paid:1', 'ana@example.com', 'pedido', '', '', true)`,
    );
    await sendEmails(shop.store);
    expect(shop.sent).toHaveLength(20);
    expect(shop.sent.map(({ subject }) => subject)).toContain("pedido");
  });

  test("are at most 5 a day for an address, however it is asked", async () => {
    for (let i = 0; i < 6; i++) expect((await recover()).status).toBe(200);
    expect(await emails()).toHaveLength(5);
    expect(await refusal(await ana.post("/account/confirmation"))).toEqual([429, "too_many"]);
    // Erased and made again.
    await shop.database.query("DELETE FROM customers");
    await shop.join("ana@example.com");
    expect(await emails()).toHaveLength(5);
    await shop.database.query("UPDATE outbox_emails SET created_at = now() - interval '25 hours'");
    await recover();
    expect(await emails()).toHaveLength(6);
  });

  test("are at most 50 a day for everyone, and accounts are still made", async () => {
    await shop.database.query(
      `INSERT INTO outbox_emails (key, recipient, subject, html, text, test)
       SELECT 'account-confirm:' || n, n || '@example.com', '', '', '', true FROM generate_series(1, 49) AS n`,
    );
    const bia = await shop.join("bia@example.com");
    expect((await bia.get("/account")).status).toBe(200);
    expect(await emails()).toHaveLength(50);
  });
});
