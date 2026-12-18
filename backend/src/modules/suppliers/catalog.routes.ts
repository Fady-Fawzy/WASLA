import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import type { Database } from "../../config/database.js";
import type { AppEnv } from "../../config/env.js";
import { material } from "../../db/index.js";
import { requireAuth, requireRole, type AuthState } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { NotFoundError } from "../../shared/errors/app-error.js";
import { requiredText, unitPrice } from "../../shared/http/fields.js";

const key = z.strictObject({ materialCode: requiredText("Material code", 50) });
const entry = key.extend({ unitPrice, deliveryDays: z.number().int().nonnegative() });
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

// Keep private price lists outside the web root. A new account reusing a numeric ID
// must not inherit the previous account's prices. No user text becomes a path.
function catalogPath(env: AppEnv, auth: AuthState) {
  const root = env.WASLA_CATALOG_DIR ?? (env.NODE_ENV === "test"
    ? join(tmpdir(), "wasla-catalog-tests", String(process.pid))
    : join(homedir(), ".wasla", "supplier-catalog"));
  const db = env.DATABASE_URL ? new URL(env.DATABASE_URL) : null;
  const identity = [db?.host, db?.pathname, auth.userId, auth.account.createdAt];
  return join(root, digest(JSON.stringify(identity)));
}

async function listEntries(directory: string) {
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const items = [];
  for (const file of files) {
    if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
    const raw = await readFile(join(directory, file), "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null; // removed during the listing
      throw error;
    });
    if (raw !== null) items.push(entry.parse(JSON.parse(raw)));
  }
  return items;
}

export function createSupplierCatalogRouter({ env, getDb }: { env: AppEnv; getDb: () => Database }) {
  const router = Router();
  router.use(requireAuth(getDb), requireRole("Supplier"));
  router.get("/", async (_req, res) => {
    if (env.WASLA_CATALOG_STORE === "postgres") {
      const { rows } = await getDb().$client.query(
        'SELECT material_code AS "materialCode", unit_price::float8 AS "unitPrice", delivery_days::float8 AS "deliveryDays" FROM portal.supplier_catalog WHERE supplier_id = $1 ORDER BY material_code',
        [res.locals.auth!.userId],
      );
      res.set("Cache-Control", "private, no-store").json({ items: rows });
      return;
    }
    const items = await listEntries(catalogPath(env, res.locals.auth!));
    res.set("Cache-Control", "private, no-store").json({ items });
  });

  router.post("/", validateRequest({ body: entry }), async (_req, res) => {
    const item = res.locals.validated!.body as z.output<typeof entry>;
    const [known] = await getDb().select({ code: material.MAT_code }).from(material).where(eq(material.MAT_code, item.materialCode));
    if (!known) throw new NotFoundError("Unknown material.", "MATERIAL_NOT_FOUND");
    if (env.WASLA_CATALOG_STORE === "postgres") {
      await getDb().$client.query(
        `INSERT INTO portal.supplier_catalog (supplier_id, material_code, unit_price, delivery_days)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (supplier_id, material_code) DO UPDATE
         SET unit_price = excluded.unit_price, delivery_days = excluded.delivery_days`,
        [res.locals.auth!.userId, item.materialCode, item.unitPrice, item.deliveryDays],
      );
      res.json(item);
      return;
    }
    const dir = catalogPath(env, res.locals.auth!);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    // Replace just this material atomically, so parallel edits to different materials survive.
    const temp = join(dir, randomUUID() + ".tmp");
    try {
      await writeFile(temp, JSON.stringify(item), { flag: "wx", mode: 0o600 });
      await rename(temp, join(dir, digest(item.materialCode) + ".json"));
    } finally {
      await rm(temp, { force: true });
    }
    res.json(item);
  });

  router.post("/remove", validateRequest({ body: key }), async (_req, res) => {
    const { materialCode } = res.locals.validated!.body as z.output<typeof key>;
    if (env.WASLA_CATALOG_STORE === "postgres") {
      await getDb().$client.query(
        "DELETE FROM portal.supplier_catalog WHERE supplier_id = $1 AND material_code = $2",
        [res.locals.auth!.userId, materialCode],
      );
      res.sendStatus(204);
      return;
    }
    await rm(join(catalogPath(env, res.locals.auth!), digest(materialCode) + ".json"), { force: true });
    res.sendStatus(204);
  });
  return router;
}
