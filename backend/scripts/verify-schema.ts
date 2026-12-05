import "dotenv/config";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import * as drizzleSchema from "../src/db/schema.js";

interface ColumnSpec {
  name: string;
  sqlType: string;
  nullable: boolean;
  isIdentity: boolean;
  hasDefault: boolean;
}

interface ConstraintSpec {
  name: string;
  kind: "PK" | "UQ" | "FK" | "CK";
  columns: string[];
  refTable?: string;
  refColumns?: string[];
  table: string;
}

interface TableSpec {
  name: string;
  columns: ColumnSpec[];
}

interface ParsedSchema {
  tables: Map<string, TableSpec>;
  constraints: Map<string, ConstraintSpec>;
}

const EXPECTED_COUNTS = {
  tables: 29,
  columns: 151,
  primaryKeys: 29,
  compositePrimaryKeys: 7,
  foreignKeys: 46,
  checkConstraints: 25,
  uniqueConstraints: 1,
  identities: 13,
  defaults: 4,
} as const;

const BD_11_AFFECTED_COLUMNS = [
  "UserAccount.Ucreation_date (TIMESTAMP(0) WITHOUT TIME ZONE, provisional clock_timestamp()::timestamp(0) default)",
  "WorkRequest.WRsubmission_date (TIMESTAMP(0) WITHOUT TIME ZONE)",
  "SiteInspection.SIdate (TIMESTAMP(0) WITHOUT TIME ZONE)",
  "Message.Msent_time (TIMESTAMP(0) WITHOUT TIME ZONE)",
  "Complaint.COMsent_date (TIMESTAMP(0) WITHOUT TIME ZONE)",
  "MaterialTransfer.MTdate (TIMESTAMP(0) WITHOUT TIME ZONE)",
  "SupplierOffer.SOsubmission_date (TIMESTAMP(0) WITHOUT TIME ZONE)",
  "Payment.PAYdate (TIMESTAMP(0) WITHOUT TIME ZONE)",
  "Payment.Verification_date (TIMESTAMP(0) WITHOUT TIME ZONE NULL)",
];

const BD_12_AFFECTED_COLUMNS = [
  "UserAccount.Uemail (VARCHAR(254), UQ_UserAccount_Email)",
  "Material.MAT_code (VARCHAR(50), PK_Material) + 6 referencing Material_code FK columns (OfferContainsMaterial, CompanyRequestContainsMaterial, ProjectMaterialRequestsMaterial, WarehouseMaterial, TransferredMaterials, ProjectStock)",
  "Payment.PAY_ref (VARCHAR(100), PK_Payment) + PaymentProject.PAY_ref (FK_PaymentProject_Payment)",
];

function normalizeSqlServerType(raw: string): string {
  const upper = raw.replace(/\s+/g, "").toUpperCase();
  if (upper === "INT") return "INTEGER";
  if (upper === "BIT") return "BOOLEAN";
  if (upper === "NVARCHAR(MAX)") return "TEXT";
  if (upper.startsWith("NVARCHAR(")) return upper.replace("NVARCHAR", "VARCHAR");
  if (upper.startsWith("DECIMAL(")) return upper.replace("DECIMAL", "NUMERIC");
  if (upper === "DATETIME2(0)") return "TIMESTAMP(0)";
  if (upper === "DATE") return "DATE";
  return upper;
}

function normalizePostgresType(raw: string): string {
  const upper = raw.replace(/\s+/g, "").toUpperCase();
  return upper.replace("WITHOUTTIMEZONE", "");
}

function parseSqlServerSchema(source: string): ParsedSchema {
  const tables = new Map<string, TableSpec>();
  const constraints = new Map<string, ConstraintSpec>();

  const tableRegex = /CREATE TABLE dbo\.\[?(\w+)\]?\s*\(([\s\S]*?)\n\);/g;
  for (const match of source.matchAll(tableRegex)) {
    const tableName = match[1]!;
    const body = match[2]!;
    const columns: ColumnSpec[] = [];

    const lines = body.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!.trim();
      const colMatch = line.match(
        /^([A-Za-z_][A-Za-z0-9_]*)\s+(INT|BIT|NVARCHAR\([^)]+\)|DECIMAL\([^)]+\)|DATETIME2\(\d+\)|DATE)(?=\s|$|,)(.*)$/i,
      );
      if (colMatch) {
        let rest = colMatch[3] ?? "";
        let lookahead = i + 1;
        while (lookahead < lines.length) {
          const next = lines[lookahead]!.trim();
          if (
            next === "" ||
            next.startsWith("CONSTRAINT") ||
            /^[A-Za-z_][A-Za-z0-9_]*\s+(INT|BIT|NVARCHAR|DECIMAL|DATETIME2|DATE)\b/i.test(next)
          ) {
            break;
          }
          rest += ` ${next}`;
          i = lookahead;
          lookahead++;
        }

        columns.push({
          name: colMatch[1]!,
          sqlType: normalizeSqlServerType(colMatch[2]!),
          nullable: !/\bNOT\s+NULL\b/i.test(rest),
          isIdentity: /\bIDENTITY\s*\(\s*1\s*,\s*1\s*\)/i.test(rest),
          hasDefault: /\bDEFAULT\b/i.test(rest),
        });
      }
    }

    tables.set(tableName, { name: tableName, columns });

    const pkRegex = /CONSTRAINT\s+(\w+)\s+PRIMARY\s+KEY\s*\(([^)]+)\)/gi;
    for (const pk of body.matchAll(pkRegex)) {
      const cols = pk[2]!.split(",").map((c) => c.trim());
      constraints.set(pk[1]!, { name: pk[1]!, kind: "PK", table: tableName, columns: cols });
    }

    const uqRegex = /CONSTRAINT\s+(\w+)\s+UNIQUE\s*\(([^)]+)\)/gi;
    for (const uq of body.matchAll(uqRegex)) {
      const cols = uq[2]!.split(",").map((c) => c.trim());
      constraints.set(uq[1]!, { name: uq[1]!, kind: "UQ", table: tableName, columns: cols });
    }

    const ckRegex = /CONSTRAINT\s+(\w+)\s+CHECK\s*\(/gi;
    for (const ck of body.matchAll(ckRegex)) {
      constraints.set(ck[1]!, { name: ck[1]!, kind: "CK", table: tableName, columns: [] });
    }

    const fkRegex =
      /CONSTRAINT\s+(\w+)\s+FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+dbo\.\[?(\w+)\]?\s*\(([^)]+)\)/gi;
    for (const fk of body.matchAll(fkRegex)) {
      constraints.set(fk[1]!, {
        name: fk[1]!,
        kind: "FK",
        table: tableName,
        columns: fk[2]!.split(",").map((c) => c.trim()),
        refTable: fk[3]!,
        refColumns: fk[4]!.split(",").map((c) => c.trim()),
      });
    }
  }

  const alterFkRegex =
    /ALTER\s+TABLE\s+dbo\.(\w+)\s+ADD\s+CONSTRAINT\s+(\w+)\s+FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+dbo\.(\w+)\s*\(([^)]+)\)/gi;
  for (const fk of source.matchAll(alterFkRegex)) {
    constraints.set(fk[2]!, {
      name: fk[2]!,
      kind: "FK",
      table: fk[1]!,
      columns: fk[3]!.split(",").map((c) => c.trim()),
      refTable: fk[4]!,
      refColumns: fk[5]!.split(",").map((c) => c.trim()),
    });
  }

  return { tables, constraints };
}

function parsePostgresMigration(source: string): ParsedSchema {
  const tables = new Map<string, TableSpec>();
  const constraints = new Map<string, ConstraintSpec>();

  const tableRegex = /CREATE TABLE "dbo"\."(\w+)"\s*\(([\s\S]*?)\n\);/g;
  for (const match of source.matchAll(tableRegex)) {
    const tableName = match[1]!;
    const body = match[2]!;
    const columns: ColumnSpec[] = [];

    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.replace(/--.*$/, "").trim();
      const colMatch = line.match(
        /^"(\w+)"\s+(INTEGER|BOOLEAN|TEXT|DATE|VARCHAR\(\d+\)|NUMERIC\(\d+,\s*\d+\)|TIMESTAMP\(0\)\s+WITHOUT\s+TIME\s+ZONE)(?=\s|$|,)(.*)$/,
      );
      if (colMatch) {
        const rest = colMatch[3] ?? "";
        columns.push({
          name: colMatch[1]!,
          sqlType: normalizePostgresType(colMatch[2]!),
          nullable: !/\bNOT\s+NULL\b/.test(rest),
          isIdentity: /\bGENERATED ALWAYS AS IDENTITY\b/.test(rest),
          hasDefault: /\bDEFAULT\b/.test(rest),
        });
      }
    }

    tables.set(tableName, { name: tableName, columns });

    const pkRegex = /CONSTRAINT\s+"(\w+)"\s+PRIMARY KEY\s*\(([^)]+)\)/g;
    for (const pk of body.matchAll(pkRegex)) {
      const cols = pk[2]!.split(",").map((c) => c.replace(/"/g, "").trim());
      constraints.set(pk[1]!, { name: pk[1]!, kind: "PK", table: tableName, columns: cols });
    }

    const uqRegex = /CONSTRAINT\s+"(\w+)"\s+UNIQUE\s*\(([^)]+)\)/g;
    for (const uq of body.matchAll(uqRegex)) {
      const cols = uq[2]!.split(",").map((c) => c.replace(/"/g, "").trim());
      constraints.set(uq[1]!, { name: uq[1]!, kind: "UQ", table: tableName, columns: cols });
    }

    const ckRegex = /CONSTRAINT\s+"(\w+)"\s+CHECK\s*\(/g;
    for (const ck of body.matchAll(ckRegex)) {
      constraints.set(ck[1]!, { name: ck[1]!, kind: "CK", table: tableName, columns: [] });
    }

    const fkRegex =
      /CONSTRAINT\s+"(\w+)"\s+FOREIGN KEY\s*\(([^)]+)\)\s+REFERENCES\s+"dbo"\."(\w+)"\s*\(([^)]+)\)\s+ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE/g;
    for (const fk of body.matchAll(fkRegex)) {
      constraints.set(fk[1]!, {
        name: fk[1]!,
        kind: "FK",
        table: tableName,
        columns: fk[2]!.split(",").map((c) => c.replace(/"/g, "").trim()),
        refTable: fk[3]!,
        refColumns: fk[4]!.split(",").map((c) => c.replace(/"/g, "").trim()),
      });
    }
  }

  const alterFkRegex =
    /ALTER TABLE "dbo"\."(\w+)"\s+ADD CONSTRAINT "(\w+)"\s+FOREIGN KEY\s*\(([^)]+)\)\s+REFERENCES "dbo"\."(\w+)"\s*\(([^)]+)\)\s+ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE/g;
  for (const fk of source.matchAll(alterFkRegex)) {
    constraints.set(fk[2]!, {
      name: fk[2]!,
      kind: "FK",
      table: fk[1]!,
      columns: fk[3]!.split(",").map((c) => c.replace(/"/g, "").trim()),
      refTable: fk[4]!,
      refColumns: fk[5]!.split(",").map((c) => c.replace(/"/g, "").trim()),
    });
  }

  return { tables, constraints };
}

interface DrizzleParsed {
  models: Map<string, Set<string>>;
  schemas: Set<string>;
  pkNames: Set<string>;
  uqNames: Set<string>;
  fkNames: Set<string>;
  ckNames: Set<string>;
  identities: number;
  defaults: number;
}

function parseDrizzleSchema(): DrizzleParsed {
  const models = new Map<string, Set<string>>();
  const schemas = new Set<string>();
  const pkNames = new Set<string>();
  const uqNames = new Set<string>();
  const fkNames = new Set<string>();
  const ckNames = new Set<string>();
  let identities = 0;
  let defaults = 0;

  for (const exported of Object.values(drizzleSchema)) {
    if (!is(exported, PgTable)) continue;
    const config = getTableConfig(exported);
    if (config.schema) schemas.add(config.schema);

    const scalarCols = new Set<string>();
    for (const column of config.columns) {
      scalarCols.add(column.name);
      if (column.generatedIdentity) {
        identities++;
      } else if (column.hasDefault) {
        defaults++;
      }
      if (column.primary) {
        throw new Error(`Drizzle column ${config.name}.${column.name} must declare its PK via a named primaryKey().`);
      }
    }

    for (const pk of config.primaryKeys) pkNames.add(pk.getName());
    for (const uq of config.uniqueConstraints) {
      const name = uq.getName();
      if (!name) throw new Error(`Drizzle unique constraint in ${config.name} must be explicitly named.`);
      uqNames.add(name);
    }
    for (const ck of config.checks) ckNames.add(ck.name);
    for (const fk of config.foreignKeys) {
      const name = fk.getName();
      if (fk.onDelete !== "no action" || fk.onUpdate !== "no action") {
        throw new Error(`Drizzle foreign key ${name} in ${config.name} must explicitly specify "no action".`);
      }
      fkNames.add(name);
    }

    models.set(config.name, scalarCols);
  }

  return { models, schemas, pkNames, uqNames, fkNames, ckNames, identities, defaults };
}

async function verifyLivePostgres(
  expected: ParsedSchema,
  url: string,
): Promise<{ errors: string[]; tableCount: number; colCount: number }> {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: url });
  await client.connect();

  const errors: string[] = [];
  try {
    const tablesRes = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'dbo' AND table_type = 'BASE TABLE'`,
    );
    const liveTables = new Set(tablesRes.rows.map((r) => r.table_name));
    if (liveTables.size !== expected.tables.size) {
      errors.push(`Live PostgreSQL dbo table count ${liveTables.size} !== ${expected.tables.size}`);
    }
    for (const tableName of expected.tables.keys()) {
      if (!liveTables.has(tableName)) errors.push(`Missing live table dbo.${tableName}`);
    }

    const colsRes = await client.query<{
      table_name: string;
      column_name: string;
      is_nullable: string;
    }>(`SELECT table_name, column_name, is_nullable FROM information_schema.columns WHERE table_schema = 'dbo'`);
    const liveCols = new Set(colsRes.rows.map((r) => `${r.table_name}.${r.column_name}:${r.is_nullable}`));
    for (const table of expected.tables.values()) {
      for (const col of table.columns) {
        const key = `${table.name}.${col.name}:${col.nullable ? "YES" : "NO"}`;
        if (!liveCols.has(key)) errors.push(`Missing or mismatched live column ${key}`);
      }
    }

    const conRes = await client.query<{ conname: string; contype: string }>(
      `SELECT c.conname, c.contype
       FROM pg_constraint c
       JOIN pg_namespace n ON n.oid = c.connamespace
       WHERE n.nspname = 'dbo'`,
    );
    const liveCons = new Map(conRes.rows.map((r) => [r.conname, r.contype]));
    for (const [name, spec] of expected.constraints) {
      const expectedType =
        spec.kind === "PK" ? "p" : spec.kind === "UQ" ? "u" : spec.kind === "FK" ? "f" : "c";
      if (liveCons.get(name) !== expectedType) {
        errors.push(`Missing or wrong-type live constraint ${name} (expected ${spec.kind})`);
      }
    }

    return { errors, tableCount: liveTables.size, colCount: colsRes.rows.length };
  } finally {
    await client.end();
  }
}

/**
 * Applies the column changes of the migrations after 0000 (only SET/DROP NOT NULL on dbo tables
 * so far, e.g. 0002_client_payments), so the migrated schema is what is compared with schema.txt.
 */
function applyLaterMigrations(schema: ParsedSchema, drizzleDir: string): void {
  const files = readdirSync(drizzleDir)
    .filter((name) => /^\d{4}_.*\.sql$/.test(name) && !name.startsWith("0000_"))
    .sort();
  const nullability = /ALTER TABLE "dbo"\."(\w+)" ALTER COLUMN "(\w+)" (SET|DROP) NOT NULL/g;
  for (const file of files) {
    const source = readFileSync(path.join(drizzleDir, file), "utf8");
    for (const [, table, column, change] of source.matchAll(nullability)) {
      const col = schema.tables.get(table!)?.columns.find((c) => c.name === column);
      if (!col) throw new Error(`${file}: changes unknown column dbo.${table}.${column}`);
      col.nullable = change === "DROP";
    }
  }
}

async function main(): Promise<void> {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const backendRoot = path.resolve(__dirname, "..");
  const repoRoot = path.resolve(backendRoot, "..");

  const schemaTxtPath = path.join(repoRoot, "schema.txt");
  const migrationPath = path.join(backendRoot, "drizzle", "0000_initial_wasla.sql");

  const schemaTxtRaw = readFileSync(schemaTxtPath, "utf8");
  const migrationRaw = readFileSync(migrationPath, "utf8");

  const schemaHash = createHash("sha256").update(schemaTxtRaw, "utf8").digest("hex");
  const sqlServer = parseSqlServerSchema(schemaTxtRaw);
  const postgresSql = parsePostgresMigration(migrationRaw);
  applyLaterMigrations(postgresSql, path.join(backendRoot, "drizzle"));
  const drizzleParsed = parseDrizzleSchema();

  const errors: string[] = [];

  const countByKind = (schema: ParsedSchema, kind: ConstraintSpec["kind"]): number =>
    [...schema.constraints.values()].filter((c) => c.kind === kind).length;

  const sqlColCount = [...sqlServer.tables.values()].reduce((acc, t) => acc + t.columns.length, 0);
  const pgColCount = [...postgresSql.tables.values()].reduce((acc, t) => acc + t.columns.length, 0);
  const sqlIdentities = [...sqlServer.tables.values()].reduce(
    (acc, t) => acc + t.columns.filter((c) => c.isIdentity).length,
    0,
  );
  const pgIdentities = [...postgresSql.tables.values()].reduce(
    (acc, t) => acc + t.columns.filter((c) => c.isIdentity).length,
    0,
  );
  const sqlDefaults = [...sqlServer.tables.values()].reduce(
    (acc, t) => acc + t.columns.filter((c) => c.hasDefault).length,
    0,
  );
  const pgDefaults = [...postgresSql.tables.values()].reduce(
    (acc, t) => acc + t.columns.filter((c) => c.hasDefault).length,
    0,
  );
  const sqlCompositePks = [...sqlServer.constraints.values()].filter(
    (c) => c.kind === "PK" && c.columns.length > 1,
  ).length;
  const pgCompositePks = [...postgresSql.constraints.values()].filter(
    (c) => c.kind === "PK" && c.columns.length > 1,
  ).length;

  const checkCount = (label: string, actual: number, expected: number): void => {
    if (actual !== expected) errors.push(`${label}: expected ${expected}, found ${actual}`);
  };

  checkCount("SQL Server tables", sqlServer.tables.size, EXPECTED_COUNTS.tables);
  checkCount("PostgreSQL migration tables", postgresSql.tables.size, EXPECTED_COUNTS.tables);
  checkCount("Drizzle tables", drizzleParsed.models.size, EXPECTED_COUNTS.tables);
  checkCount("SQL Server columns", sqlColCount, EXPECTED_COUNTS.columns);
  checkCount("PostgreSQL migration columns", pgColCount, EXPECTED_COUNTS.columns);
  checkCount("SQL Server PKs", countByKind(sqlServer, "PK"), EXPECTED_COUNTS.primaryKeys);
  checkCount("PostgreSQL migration PKs", countByKind(postgresSql, "PK"), EXPECTED_COUNTS.primaryKeys);
  checkCount("Drizzle PKs", drizzleParsed.pkNames.size, EXPECTED_COUNTS.primaryKeys);
  checkCount("SQL Server composite PKs", sqlCompositePks, EXPECTED_COUNTS.compositePrimaryKeys);
  checkCount("PostgreSQL migration composite PKs", pgCompositePks, EXPECTED_COUNTS.compositePrimaryKeys);
  checkCount("SQL Server FKs", countByKind(sqlServer, "FK"), EXPECTED_COUNTS.foreignKeys);
  checkCount("PostgreSQL migration FKs", countByKind(postgresSql, "FK"), EXPECTED_COUNTS.foreignKeys);
  checkCount("Drizzle FKs", drizzleParsed.fkNames.size, EXPECTED_COUNTS.foreignKeys);
  checkCount("SQL Server CHECKs", countByKind(sqlServer, "CK"), EXPECTED_COUNTS.checkConstraints);
  checkCount("PostgreSQL migration CHECKs", countByKind(postgresSql, "CK"), EXPECTED_COUNTS.checkConstraints);
  checkCount("Drizzle CHECKs", drizzleParsed.ckNames.size, EXPECTED_COUNTS.checkConstraints);
  checkCount("SQL Server UNIQUEs", countByKind(sqlServer, "UQ"), EXPECTED_COUNTS.uniqueConstraints);
  checkCount("PostgreSQL migration UNIQUEs", countByKind(postgresSql, "UQ"), EXPECTED_COUNTS.uniqueConstraints);
  checkCount("Drizzle UNIQUEs", drizzleParsed.uqNames.size, EXPECTED_COUNTS.uniqueConstraints);
  checkCount("SQL Server identities", sqlIdentities, EXPECTED_COUNTS.identities);
  checkCount("PostgreSQL migration identities", pgIdentities, EXPECTED_COUNTS.identities);
  checkCount("Drizzle identities", drizzleParsed.identities, EXPECTED_COUNTS.identities);
  checkCount("SQL Server defaults", sqlDefaults, EXPECTED_COUNTS.defaults);
  checkCount("PostgreSQL migration defaults", pgDefaults, EXPECTED_COUNTS.defaults);
  checkCount("Drizzle defaults", drizzleParsed.defaults, EXPECTED_COUNTS.defaults);

  for (const [tableName, srcTable] of sqlServer.tables) {
    const pgTable = postgresSql.tables.get(tableName);
    const drizzleCols = drizzleParsed.models.get(tableName);
    if (!pgTable) {
      errors.push(`Missing PostgreSQL migration table: ${tableName}`);
      continue;
    }
    if (!drizzleCols) {
      errors.push(`Missing Drizzle table for table: ${tableName}`);
      continue;
    }

    if (srcTable.columns.length !== pgTable.columns.length) {
      errors.push(
        `Column count mismatch on ${tableName}: SQL=${srcTable.columns.length} PG=${pgTable.columns.length}`,
      );
      continue;
    }

    srcTable.columns.forEach((srcCol, idx) => {
      const pgCol = pgTable.columns[idx]!;
      if (srcCol.name !== pgCol.name) {
        errors.push(`Column name/order mismatch on ${tableName}[${idx}]: ${srcCol.name} vs ${pgCol.name}`);
      }
      if (srcCol.sqlType !== pgCol.sqlType) {
        errors.push(`Type mismatch on ${tableName}.${srcCol.name}: ${srcCol.sqlType} vs ${pgCol.sqlType}`);
      }
      if (srcCol.nullable !== pgCol.nullable) {
        errors.push(
          `Nullability mismatch on ${tableName}.${srcCol.name}: ${srcCol.nullable} vs ${pgCol.nullable}`,
        );
      }
      if (srcCol.isIdentity !== pgCol.isIdentity) {
        errors.push(
          `Identity mismatch on ${tableName}.${srcCol.name}: ${srcCol.isIdentity} vs ${pgCol.isIdentity}`,
        );
      }
      if (srcCol.hasDefault !== pgCol.hasDefault) {
        errors.push(
          `Default mismatch on ${tableName}.${srcCol.name}: ${srcCol.hasDefault} vs ${pgCol.hasDefault}`,
        );
      }
      if (!drizzleCols.has(srcCol.name)) {
        errors.push(`Missing scalar field in Drizzle table ${tableName}: ${srcCol.name}`);
      }
    });
  }

  for (const [name, srcCon] of sqlServer.constraints) {
    const pgCon = postgresSql.constraints.get(name);
    if (!pgCon) {
      errors.push(`Missing PostgreSQL migration constraint: ${name}`);
      continue;
    }
    if (srcCon.kind !== pgCon.kind || srcCon.table !== pgCon.table) {
      errors.push(`Constraint mismatch on ${name}`);
    }
    if (srcCon.columns.join(",") !== pgCon.columns.join(",")) {
      errors.push(
        `Constraint column order mismatch on ${name}: [${srcCon.columns.join(",")}] vs [${pgCon.columns.join(",")}]`,
      );
    }
    if (
      srcCon.kind === "FK" &&
      (srcCon.refTable !== pgCon.refTable ||
        (srcCon.refColumns ?? []).join(",") !== (pgCon.refColumns ?? []).join(","))
    ) {
      errors.push(`FK target mismatch on ${name}`);
    }
    if (srcCon.kind === "PK" && !drizzleParsed.pkNames.has(name)) {
      errors.push(`Missing PK map in Drizzle schema: ${name}`);
    }
    if (srcCon.kind === "UQ" && !drizzleParsed.uqNames.has(name)) {
      errors.push(`Missing UNIQUE map in Drizzle schema: ${name}`);
    }
    if (srcCon.kind === "FK" && !drizzleParsed.fkNames.has(name)) {
      errors.push(`Missing FK map in Drizzle schema: ${name}`);
    }
    if (srcCon.kind === "CK" && !drizzleParsed.ckNames.has(name)) {
      errors.push(`Missing CHECK in Drizzle schema: ${name}`);
    }
  }

  const runLive = process.argv.includes("--live");
  const liveUrl = process.env.TEST_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();
  let liveSummary = "BLOCKED (not executed — pass --live with an empty PostgreSQL 17 DATABASE_URL/TEST_DATABASE_URL when PostgreSQL 17 is provisioned)";

  if (runLive) {
    if (!liveUrl) {
      errors.push("--live requested but neither TEST_DATABASE_URL nor DATABASE_URL is configured.");
    } else {
      const liveResult = await verifyLivePostgres(sqlServer, liveUrl);
      errors.push(...liveResult.errors);
      liveSummary =
        liveResult.errors.length === 0
          ? `VERIFIED (${liveResult.tableCount} tables, ${liveResult.colCount} columns, all constraints matched in dbo)`
          : `FAILED (${liveResult.errors.length} live catalog mismatches)`;
    }
  }

  console.log("=== WASLA PostgreSQL Schema Conversion Parity Report ===");
  console.log(`schema.txt SHA-256 : ${schemaHash}`);
  console.log(`Tables             : ${sqlServer.tables.size} (SQL) / ${drizzleParsed.models.size} (Drizzle) / ${postgresSql.tables.size} (Migration SQL)`);
  console.log(`Columns            : ${sqlColCount} (SQL) / ${pgColCount} (Migration SQL)`);
  console.log(`Primary Keys       : ${countByKind(sqlServer, "PK")} (${sqlCompositePks} composite)`);
  console.log(`Foreign Keys       : ${countByKind(sqlServer, "FK")} (Drizzle: ${drizzleParsed.fkNames.size}, SQL: ${countByKind(postgresSql, "FK")})`);
  console.log(`CHECK Constraints  : ${countByKind(sqlServer, "CK")} (Migration SQL: ${countByKind(postgresSql, "CK")})`);
  console.log(`UNIQUE Constraints : ${countByKind(sqlServer, "UQ")} (UQ_UserAccount_Email)`);
  console.log(`Identity Columns   : ${sqlIdentities} (Drizzle: ${drizzleParsed.identities}, Migration SQL: ${pgIdentities})`);
  console.log(`Column Defaults    : ${sqlDefaults} (Drizzle: ${drizzleParsed.defaults}, Migration SQL: ${pgDefaults})`);
  console.log(`Static Parity      : ${errors.length === 0 ? "PASS (0 discrepancies)" : `FAIL (${errors.length} discrepancies)`}`);
  console.log(`Live Runtime Check : ${liveSummary}`);
  console.log("\nUnresolved BD-11 Timestamp/Timezone Affected Columns:");
  for (const item of BD_11_AFFECTED_COLUMNS) console.log(`  - ${item}`);
  console.log("\nUnresolved BD-12 Collation/String-Equality Affected Columns:");
  for (const item of BD_12_AFFECTED_COLUMNS) console.log(`  - ${item}`);

  if (errors.length > 0) {
    console.error("\nDiscrepancies:");
    for (const err of errors) console.error(`  * ${err}`);
    process.exit(1);
  }
}

main().catch((err: unknown) => {
  console.error("Schema verification failed:", err);
  process.exit(1);
});
