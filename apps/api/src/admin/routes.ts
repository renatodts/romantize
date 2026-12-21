import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Database } from "../database.ts";
import { failure } from "../failure.ts";
import { jsonBody, onlyStaff, type Staff, type StaffEnv } from "../staff/routes.ts";
import type { Outcome } from "./outcome.ts";
import { readOverview } from "./overview.ts";
import { maxPhotoBytes, storePhoto } from "./photo.ts";
import { createProduct, listProducts, readProduct, saveProduct } from "./products.ts";
import { readSettings, saveCompany, saveShipping } from "./settings.ts";
import { countStock, readMovements } from "./stock.ts";

const sizeId = ":sizeId{[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}}";

/** Everything under `/api/admin`. The guard comes first, so no route can be reached around it. */
export function adminRoutes(database: Database, staff: Staff) {
  const admin = new Hono<StaffEnv>();
  admin.use(onlyStaff(staff));

  const limit = (maxSize: number) =>
    bodyLimit({ maxSize, onError: (c) => c.json(failure("too_large"), 413) });
  const photoLimit = limit(maxPhotoBytes);
  const formLimit = limit(100_000);
  admin.use((c, next) => (c.req.path.endsWith("/photos") ? photoLimit(c, next) : formLimit(c, next)));

  admin.get("/me", (c) => {
    const { name, email } = c.get("staff");
    return c.json({ name, email });
  });

  admin.get("/overview", async (c) => c.json(await readOverview(database)));

  admin.get("/products", async (c) => c.json(await listProducts(database)));
  admin.post("/products", async (c) =>
    answer(c, await createProduct(database, c.get("staff"), await jsonBody(c)), 201),
  );
  admin.get("/products/:id", async (c) => {
    const product = await readProduct(database, c.req.param("id"));
    return product ? c.json(product) : c.json(failure("not_found"), 404);
  });
  admin.put("/products/:id", async (c) =>
    answer(c, await saveProduct(database, c.get("staff"), c.req.param("id"), await jsonBody(c))),
  );

  admin.post("/photos", async (c) => {
    const photo = await storePhoto(database, new Uint8Array(await c.req.arrayBuffer()));
    if (typeof photo !== "string") return c.json(photo, 201);
    return c.json(failure(photo), photo === "too_large" ? 413 : 400);
  });

  admin.get("/stock", async (c) => c.json(await listProducts(database)));
  admin.post(`/stock/${sizeId}`, async (c) =>
    answer(c, await countStock(database, c.get("staff"), c.req.param("sizeId"), await jsonBody(c))),
  );
  admin.get(`/stock/${sizeId}/movements`, async (c) =>
    c.json(await readMovements(database, c.req.param("sizeId"))),
  );

  admin.get("/settings", async (c) => c.json(await readSettings(database)));
  admin.put("/settings/company", async (c) =>
    answer(c, await saveCompany(database, c.get("staff"), await jsonBody(c))),
  );
  admin.put("/settings/shipping", async (c) =>
    answer(c, await saveShipping(database, c.get("staff"), await jsonBody(c))),
  );

  admin.all("*", (c) => c.json(failure("not_found"), 404));
  return admin;
}

function answer(c: Context, outcome: Outcome<object>, status: 200 | 201 = 200) {
  if ("saved" in outcome) return c.json(outcome.saved, status);
  if ("refused" in outcome) return c.json(failure("invalid", { fields: outcome.refused }), 400);
  return c.json(failure(outcome.problem), outcome.problem === "not_found" ? 404 : 409);
}
