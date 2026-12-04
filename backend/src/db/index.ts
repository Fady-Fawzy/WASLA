import * as relations from "./relations.js";
import * as tables from "./schema.js";

/** Full Drizzle schema (tables + relations) passed to `drizzle()` so `db.query.*` is typed. */
export const schema = { ...tables, ...relations };

export * from "./schema.js";
