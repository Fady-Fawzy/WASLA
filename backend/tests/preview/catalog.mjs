// Run only against an isolated preview seeded with synthetic test accounts.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.ts";
import { parseEnv } from "../../src/config/env.ts";
import { disconnectDatabase } from "../../src/config/database.ts";

assert.ok(process.env.PREVIEW_ACCOUNTS && process.env.DATABASE_URL);
const { email, password } = JSON.parse(readFileSync(process.env.PREVIEW_ACCOUNTS)).find(u => u.role === "Supplier");
function instance() {
  return request(createApp({env: parseEnv({
    DATABASE_URL: process.env.DATABASE_URL, NODE_ENV: "production",
    WASLA_CATALOG_STORE: "postgres", WASLA_CATALOG_DIR: join(tmpdir(), randomUUID()), LOG_LEVEL: "silent"
  })}));
}
const api = instance();
const path = "/api/v1/supplier-catalog";
try {
  const result = await api.post("/api/v1/auth/sign-in").send({email, password}).expect(200);
  const cookie = result.headers["set-cookie"][0].split(";")[0];
  const item = {materialCode: "ST-016", unitPrice: 21.25, deliveryDays: 2};
  const other = instance();
  const list = async () => (await other.get(path).set("Cookie",cookie).expect(200)).body.items;
  assert.deepEqual(await list(), []);
  try {
    await api.post(path).set("Cookie",cookie).send(item).expect(200);
    assert.deepEqual(await list(), [item]);
    item.unitPrice = 42;
    await api.post(path).set("Cookie",cookie).send(item).expect(200);
    assert.deepEqual(await list(), [item]);
  } finally {
    await api.post(path + "/remove").set("Cookie",cookie).send({materialCode:item.materialCode}).expect(204);
    assert.deepEqual(await list(), []);
    await api.post("/api/v1/auth/sign-out").set("Cookie",cookie);
  }
  console.log("Supplier catalog survived instance changes, update and removal");
} finally {
  await disconnectDatabase();
}
