// Shared setup for the admin integration suites: a clean test database with one row family per
// admin list, and a helper that signs in through the real auth endpoint.
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import pino from "pino";
import request from "supertest";
import { expect } from "vitest";
import { createApp } from "../../src/app.js";
import { createDatabase, type Database } from "../../src/config/database.js";
import { parseEnv } from "../../src/config/env.js";
import {
  clientQuotation,
  companyMaterialRequest,
  companyRequestContainsMaterial,
  complaint,
  material,
  message,
  payment,
  paymentProject,
  project,
  siteInspection,
  supplierOffer,
  warehouse,
  workRequest,
  workRequestSiteInspection,
} from "../../src/db/index.js";
import { randomBytes, scryptSync } from "node:crypto";
import { createAccount } from "../../src/modules/users/account-repository.js";

export const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
export const ORIGIN = "http://localhost:5173";
const PASSWORD = "Password1234";

export type TestApp = ReturnType<typeof createApp>;
export type Fixtures = Awaited<ReturnType<typeof seedFixtures>>;

/** Opens the test database, refusing anything whose name doesn't say it is a test database. */
export function openTestDatabase(): Database {
  // Safety: these suites delete rows; never let them touch anything but a *test* database.
  if (!new URL(testDatabaseUrl!).pathname.includes("test")) {
    throw new Error("TEST_DATABASE_URL must point at a database whose name contains 'test'.");
  }
  return createDatabase(testDatabaseUrl!);
}

const PROCEDURES = readFileSync(new URL("../../../database/stored-procedures.sql", import.meta.url), "utf8");

/** Empties every table, builds a fresh app and seeds the fixtures. */
export async function resetDatabase(db: Database): Promise<{ app: TestApp; ids: Fixtures }> {
  // CASCADE from these roots empties every dbo table.
  await db.execute(sql`TRUNCATE auth."Session", dbo."UserAccount", dbo."Material", dbo."Warehouse"
    RESTART IDENTITY CASCADE`);
  await db.execute(sql.raw(PROCEDURES));
  const env = parseEnv({ NODE_ENV: "test", ALLOWED_ORIGINS: ORIGIN, SESSION_ABSOLUTE_SECONDS: "3600" });
  const app = createApp({ env, logger: pino({ level: "silent" }), getDb: () => db });
  return { app, ids: await seedFixtures(db) };
}

/** A supertest agent signed in as `email` (every fixture account shares one password). */
export async function signIn(app: TestApp, email: string) {
  const agent = request.agent(app);
  const res = await agent.post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return agent;
}

/**
 * The fixture password, hashed once per test process at a low scrypt cost (N=2^10). The stored hash carries
 * its own parameters and verifyPassword reads them, so sign-in still runs the real verification, only fast.
 * Each reset seeds about ten accounts and the production cost (N=2^17) takes about a second per hash, which made
 * every test spend most of its time hashing. The app itself still hashes new passwords at full strength.
 */
let fixtureHash: string | null = null;
function fixturePasswordHash() {
  if (!fixtureHash) {
    const [n, r, p] = [1024, 8, 1];
    const salt = randomBytes(16);
    const key = scryptSync(PASSWORD.normalize("NFKC"), salt, 32, { N: n, r, p });
    fixtureHash = ["scrypt", n, r, p, salt.toString("base64"), key.toString("base64")].join("$");
  }
  return fixtureHash;
}

/** An Active account whose password is the shared fixture password, so `signIn` works for it. */
export async function account(db: Database, email: string, subtype: Parameters<typeof createAccount>[2]) {
  return createAccount(
    db,
    { name: email.split("@")[0]!, email, phone: null, passwordHash: fixturePasswordHash(), status: "Active" },
    subtype,
  );
}

async function seedFixtures(db: Database) {
  // Atitle holds the admin type: admin@ is the Super Admin, finance@ a General Admin, material@ a Material Admin.
  const admin = await account(db, "admin@wasla.test", { role: "Administrator", title: "Super Admin", salary: 1000 });
  const finance = await account(db, "finance@wasla.test", { role: "Administrator", title: "General Admin", salary: 800 });
  const materialAdmin = await account(db, "material@wasla.test", { role: "Administrator", title: "Material Admin", salary: 800 });
  const engineer = await account(db, "eng@wasla.test", { role: "Engineer", specialization: "Structural", yearsOfExp: 5, salary: 900 });
  const clientId = await account(db, "client@wasla.test", { role: "Client", address: "Cairo" });
  const supplierId = await account(db, "supplier@wasla.test", { role: "Supplier", taxRegNo: "TAX-1", address: "Giza" });

  const [wr] = await db
    .insert(workRequest)
    .values({ WRtitle: "Tower", WRdescription: "d", WRsite_address: "a", WRsubmission_date: new Date("2026-01-01T10:00:00Z"), WRstatus: "Approved", Client_id: clientId })
    .returning({ id: workRequest.WR_ID });
  const quotes = await db
    .insert(clientQuotation)
    .values([1, 2].map(() => ({ CQissue_date: "2026-01-02", CQvalid_until_date: "2026-02-02", CQproposed_total_amount: "100.00", QCdecision_status: "Accepted", Admin_id: admin, Work_request_id: wr!.id })))
    .returning({ id: clientQuotation.CQ_ID });
  const projects = await db
    .insert(project)
    .values([
      { Pname: "Alpha", Plocation: "Cairo", Papproved_budget: "1500.50", Pstatus: "In progress", Pcompletion_percent: "12.50", Pstart_date: "2026-01-10", Ptarget_date: "2026-06-10", Leader_eng_id: engineer, Assignment_date: "2026-01-10", Client_quotation_id: quotes[0]!.id },
      { Pname: "Beta", Plocation: "Giza", Papproved_budget: "900.00", Pstatus: "On hold", Pstart_date: "2026-01-12", Ptarget_date: "2026-07-01", Leader_eng_id: engineer, Assignment_date: "2026-01-12", Client_quotation_id: quotes[1]!.id },
    ])
    .returning({ id: project.P_ID });
  const [si] = await db
    .insert(siteInspection)
    .values([
      { SIdate: new Date("2026-02-01T09:00:00Z"), SIdescription: "Slab check", SIestimated_cost: "450.00", SIstatus: "Scheduled", Cond_Engineer_ID: engineer, Assignment_date: "2026-01-20", P_ID: projects[0]!.id },
      { SIdate: new Date("2026-02-05T09:00:00Z"), SIdescription: "Bay audit", SIestimated_cost: "300.00", SIstatus: "Completed", Cond_Engineer_ID: engineer, Assignment_date: "2026-01-21", P_ID: projects[1]!.id },
    ])
    .returning({ id: siteInspection.SI_ID });
  await db.insert(workRequestSiteInspection).values({ SI_ID: si!.id, WR_ID: wr!.id });

  await db.insert(material).values([
    { MAT_code: "ST-016", MATname: "Steel", MATunit_of_measure: "t" },
    { MAT_code: "CM-042", MATname: "Cement", MATunit_of_measure: "bags" },
  ]);
  const [war] = await db
    .insert(warehouse)
    .values({ WARname: "Central", WARaddress: "East Cairo", WARcapacity: "5000.500", WARphone: null })
    .returning({ id: warehouse.WAR_ID });
  const [cmr] = await db
    .insert(companyMaterialRequest)
    .values({ CMRissue_date: "2026-01-15", CMR_status: "Open", Admin_id: admin, Warehouse_id: war!.id })
    .returning({ id: companyMaterialRequest.CMR_ID });
  await db.insert(companyRequestContainsMaterial).values([
    { Company_material_request_id: cmr!.id, Material_code: "ST-016", Target_unit_price: "415.25" },
    { Company_material_request_id: cmr!.id, Material_code: "CM-042", Target_unit_price: "12.00" },
  ]);
  const [offer] = await db
    .insert(supplierOffer)
    .values({ SOsubmission_date: new Date("2026-01-16T10:00:00Z"), SOstatus: "Submitted", SOvalidity_days: 7, Supplier_id: supplierId, Company_material_request_id: cmr!.id })
    .returning({ id: supplierOffer.SO_ID });
  await db.insert(payment).values([
    { PAY_ref: "PAY-1", PAYamount: "800.10", PAYdate: new Date("2026-01-20T10:00:00Z"), PAYstatus: "Pending", Supplier_offer_id: offer!.id, Admin_id: admin },
    { PAY_ref: "PAY-2", PAYamount: "300.00", PAYdate: new Date("2026-01-25T10:00:00Z"), PAYstatus: "Verified", Supplier_offer_id: offer!.id, Admin_id: admin, Verification_date: new Date("2026-01-26T10:00:00Z") },
  ]);
  await db.insert(paymentProject).values({ PAY_ref: "PAY-1", Project_ID: projects[0]!.id });

  await db.insert(complaint).values([
    { COMsubject: "Older", COMbody: "b", COMsent_date: new Date("2026-01-01T10:00:00Z"), COMstatus: "Resolved", Comp_User_ID: clientId },
    { COMsubject: "Newer", COMbody: "b", COMsent_date: new Date("2026-01-05T10:00:00Z"), COMstatus: "Open", Comp_User_ID: supplierId },
  ]);
  await db.insert(message).values([
    { Msubject: "To admin", Mbody: "b", Msent_time: new Date("2026-01-01T10:00:00Z"), Sender_ID: engineer, Recipient_ID: admin },
    { Msubject: "From admin", Mbody: "b", Msent_time: new Date("2026-01-02T10:00:00Z"), Sender_ID: admin, Recipient_ID: supplierId },
    { Msubject: "Not admin's", Mbody: "b", Msent_time: new Date("2026-01-03T10:00:00Z"), Sender_ID: engineer, Recipient_ID: clientId },
  ]);

  return {
    admin,
    finance,
    materialAdmin,
    engineer,
    client: clientId,
    supplier: supplierId,
    projects: [projects[0]!.id, projects[1]!.id] as [number, number],
    workRequest: wr!.id,
    inspection: si!.id,
    warehouse: war!.id,
    cmr: cmr!.id,
    offer: offer!.id,
  };
}
