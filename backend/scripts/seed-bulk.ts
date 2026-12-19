import "dotenv/config";
import { randomBytes } from "node:crypto";
import { and, count, eq, inArray, like, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { disconnectDatabase, getDatabase } from "../src/config/database.js";
import { parseEnv } from "../src/config/env.js";
import {
  administrator,
  client,
  clientQuotation,
  companyMaterialRequest,
  companyRequestContainsMaterial,
  complaint,
  engineer,
  material,
  materialTransfer,
  message,
  offerContainsMaterial,
  payment,
  paymentProject,
  project,
  projectMaterialRequest,
  projectMaterialRequestsMaterial,
  projectStock,
  projectTask,
  siteInspection,
  supplier,
  supplierOffer,
  transferredMaterials,
  transferringDetails,
  userAccount,
  warehouse,
  warehouseMaterial,
  worker,
  workRequest,
  workRequestSiteInspection,
} from "../src/db/index.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { TASK_STATUSES } from "../src/modules/tasks/tasks.repository.js";
import { createAccount, type NewSubtype } from "../src/modules/users/account-repository.js";

/**
 * Tops every table up to at least TARGET rows with synthetic sample data (`npm run db:seed:bulk`;
 * ADMIN_TARGET for administrators). Run `npm run db:seed` first for the hand-written sample. Safe to
 * run again: each table only gets the rows it is short of, so a second run adds nothing.
 *
 * Existing rows are never changed, except that idle bulk-seeded workers get a task. New rows hang only
 * from seeded people, projects and warehouses, so real clients never see sample records. The materials
 * catalogue is fixed by business rule: it is filled on a new database only, or never with
 * `--keep-catalogue` (the live database).
 *
 * Seeded people get a random password nobody knows: they exist to be listed, not to sign in.
 */

const TARGET = 20;
const ADMIN_TARGET = 10;
/** Every role needs a few Active seeded people for the sample records to belong to. */
const MIN_SEEDED = 4;
const KEEP_CATALOGUE = process.argv.includes("--keep-catalogue");
const DOMAIN = "seed.wasla.example";

/** Local time `offsetDays` from today at `hour`:00 (TIMESTAMP columns). */
function at(offsetDays: number, hour = 10): Date {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, 0, 0, 0);
  return d;
}

/** Local calendar date `offsetDays` from today as YYYY-MM-DD (DATE columns). */
function isoDay(offsetDays = 0): string {
  const d = at(offsetDays);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

/** Days before today for the `i`th of `n` events spread evenly over the last `days`, oldest first (never in the future). */
const daysAgo = (i: number, n: number, days: number) => -Math.max(1, Math.round(days - (i * days) / Math.max(1, n)));

/** The `i`th item, wrapping around. */
const pick = <T>(items: readonly T[], i: number): T => items[i % items.length]!;
const money = (n: number) => n.toFixed(2);
const qty = (n: number) => n.toFixed(3);

const MATERIALS = [
  ["ST-016", "Reinforcing steel · 16 mm", "t"],
  ["CM-042", "Portland cement", "bags"],
  ["ST-012", "Reinforcing steel · 12 mm", "t"],
  ["AG-010", "Crushed aggregate 10 mm", "m3"],
  ["SD-001", "Washed sand", "m3"],
  ["BR-200", "Red clay brick", "pcs"],
  ["BL-150", "Concrete block 15 cm", "pcs"],
  ["TL-060", "Porcelain floor tile 60×60", "m2"],
  ["PP-110", "uPVC drain pipe 110 mm", "m"],
  ["WP-004", "Bitumen waterproofing membrane", "rolls"],
  ["CB-025", "Copper cable 2.5 mm²", "m"],
  ["GL-006", "Tempered glass 6 mm", "m2"],
] as const;

const FIRST = ["Mona", "Karim", "Hany", "Salma", "Youssef", "Nour", "Ahmed", "Dina", "Mostafa", "Rana", "Sherif", "Heba"];
const LAST = ["Farouk", "Nabil", "Hassan", "Mahmoud", "Adel", "Saeed", "Fathy", "Kamal", "Ezzat", "Gamal", "Lotfy", "Ramzy"];
const CITIES = ["New Cairo", "6th of October", "Sheikh Zayed", "Alexandria", "Giza", "Nasr City", "Maadi", "Heliopolis", "Obour", "Ain Sokhna"];
const COMPANIES = ["Nile", "Pyramid", "Horizon", "Sahara", "Lotus", "Crescent", "Oasis", "Granite", "Falcon", "Cedar", "Meridian", "Summit"];

/** A different name for every i below 144. */
const personName = (i: number) => `${pick(FIRST, i)} ${pick(LAST, i * 5 + 3 + Math.floor(i / 12))}`;

type Role = NewSubtype["role"];

/** Subtype details for the `i`th bulk account of a role. */
function subtypeFor(role: Role, i: number): NewSubtype {
  switch (role) {
    case "Administrator":
      // Atitle holds the admin type; seeded admins are General or Material admins, never the Super Admin.
      return { role, title: pick(["General Admin", "Material Admin"], i), salary: 28000 + i * 1500 };
    case "Engineer":
      return { role, specialization: pick(["Structural", "Civil", "MEP", "Architecture", "Geotechnical"], i), yearsOfExp: 3 + (i % 12), salary: 22000 + i * 1200 };
    case "Worker":
      return { role, salary: 7500 + i * 400, skills: pick(["Masonry", "Formwork", "Steel fixing", "Tiling", "Plumbing", "Electrical"], i), availability: true };
    case "Client":
      return { role, address: `${10 + i} ${pick(["Teseen St", "Corniche Rd", "Gamal Abdel Nasser Ax", "90th St"], i)}, ${pick(CITIES, i)}` };
    case "Supplier":
      return { role, taxRegNo: `TAX-${300 + i}-${510 + i * 7}-${String(i % 10).padStart(2, "0")}`, address: `Industrial Zone ${1 + (i % 6)}, ${pick(CITIES, i + 3)}` };
  }
}

function displayName(role: Role, i: number): string {
  if (role === "Client") return `${pick(COMPANIES, i)} ${pick(["Developments", "Holdings", "Real Estate", "Industries"], i + Math.floor(i / 12))}`;
  if (role === "Supplier") return `${pick(COMPANIES, i + 4)} ${pick(["Building Supplies", "Steel Trading", "Materials Co.", "Cement Distribution"], i + Math.floor(i / 12))}`;
  return personName(i + ["Administrator", "Engineer", "Worker"].indexOf(role) * 40);
}

const ROLE_TABLES = { Administrator: administrator, Engineer: engineer, Worker: worker, Client: client, Supplier: supplier } as const;

async function main(): Promise<void> {
  const env = parseEnv();
  if (env.NODE_ENV === "production") throw new Error("Refusing to run development seed in NODE_ENV=production.");
  const db = getDatabase(env);
  type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

  const [firstAdmin] = await db.select({ id: administrator.User_ID }).from(administrator).orderBy(administrator.User_ID).limit(1);
  if (!firstAdmin) throw new Error("No Administrator exists yet. Run `npm run admin:create` first, then seed.");

  // Accounts first, outside the transaction: password hashing is slow and shouldn't hold locks.
  const accountsToAdd: { role: Role; index: number; email: string }[] = [];
  const takenEmails = new Set(
    (await db.select({ email: userAccount.Uemail }).from(userAccount).where(like(userAccount.Uemail, `bulk-%@${DOMAIN}`))).map((r) => r.email),
  );
  for (const role of Object.keys(ROLE_TABLES) as Role[]) {
    const [row] = await db.select({ n: count() }).from(ROLE_TABLES[role]);
    const [seeded] = await db
      .select({ n: count() })
      .from(ROLE_TABLES[role])
      .innerJoin(userAccount, eq(userAccount.User_ID, ROLE_TABLES[role].User_ID))
      .where(and(eq(userAccount.Uacc_status, "Active"), like(userAccount.Uemail, `%@${DOMAIN}`)));
    let missing = Math.max((role === "Administrator" ? ADMIN_TARGET : TARGET) - (row?.n ?? 0), role === "Administrator" ? 0 : MIN_SEEDED - (seeded?.n ?? 0));
    for (let index = 1; missing > 0; index++) {
      const email = `bulk-${role.toLowerCase()}-${String(index).padStart(2, "0")}@${DOMAIN}`;
      if (takenEmails.has(email)) continue;
      accountsToAdd.push({ role, index, email });
      missing--;
    }
  }
  const hashes = await Promise.all(accountsToAdd.map(() => hashPassword(randomBytes(24).toString("base64url"))));

  const added: Record<string, number> = {};
  await db.transaction(async (tx: Tx) => {
    const need = async (table: PgTable) => {
      const [row] = await tx.select({ n: count() }).from(table);
      return Math.max(0, TARGET - (row?.n ?? 0));
    };
    const note = (name: string, n: number) => {
      if (n > 0) added[name] = (added[name] ?? 0) + n;
    };

    // People. A few clients and suppliers stay Pending so the activation queue has work.
    for (const [i, account] of accountsToAdd.entries()) {
      const pending = (account.role === "Client" || account.role === "Supplier") && account.index % 4 === 0;
      await createAccount(
        tx,
        {
          name: displayName(account.role, account.index),
          email: account.email,
          phone: `+2010${String(10000000 + account.index * 7919 + i).slice(0, 8)}`,
          passwordHash: hashes[i]!,
          status: pending ? "Pending" : "Active",
        },
        subtypeFor(account.role, account.index),
      );
      note(account.role, 1);
    }

    // Only seed people (never real sign-ups) are given requests, offers, complaints and messages.
    const active = async (table: typeof engineer | typeof client | typeof supplier) =>
      (
        await tx
          .select({ id: table.User_ID })
          .from(table)
          .innerJoin(userAccount, eq(userAccount.User_ID, table.User_ID))
          .where(and(eq(userAccount.Uacc_status, "Active"), like(userAccount.Uemail, `%@${DOMAIN}`)))
          .orderBy(table.User_ID)
      ).map((r) => r.id);
    const engineers = await active(engineer);
    const clients = await active(client);
    const suppliers = await active(supplier);
    // Sample records are handled by the seeded administrators where there are any.
    const allAdmins = await tx
      .select({ id: administrator.User_ID, email: userAccount.Uemail })
      .from(administrator)
      .innerJoin(userAccount, eq(userAccount.User_ID, administrator.User_ID))
      .orderBy(administrator.User_ID);
    const seededAdmins = allAdmins.filter((a) => a.email.endsWith(`@${DOMAIN}`));
    const admins = (seededAdmins.length ? seededAdmins : allAdmins).map((a) => a.id);

    // Catalog and warehouses.
    const materialRows = KEEP_CATALOGUE ? [] : await tx.insert(material).values(MATERIALS.map(([code, name, unit]) => ({ MAT_code: code, MATname: name, MATunit_of_measure: unit }))).onConflictDoNothing().returning();
    note("Material", materialRows.length);
    const codes = (await tx.select({ code: material.MAT_code }).from(material).orderBy(material.MAT_code)).map((r) => r.code);

    if (!codes.length) throw new Error("The materials catalogue is empty, so there is nothing to stock, request or offer.");

    const warehousesNeeded = await need(warehouse);
    const depotName = (i: number) => `${pick(CITIES, i)} ${pick(["depot", "storage yard"], Math.floor(i / CITIES.length))}`;
    for (let i = 0; i < warehousesNeeded; i++) {
      await tx.insert(warehouse).values({ WARname: depotName(i), WARaddress: `Logistics Zone ${i + 1}, ${pick(CITIES, i)}`, WARcapacity: qty(2000 + i * 500), WARphone: `+20223${String(400000 + i * 37).padStart(6, "0")}` });
    }
    note("Warehouse", warehousesNeeded);
    const seededNames = ["Central warehouse", ...Array.from({ length: CITIES.length * 2 }, (_, i) => depotName(i))];
    const warehouses = (await tx.select({ id: warehouse.WAR_ID }).from(warehouse).where(inArray(warehouse.WARname, seededNames)).orderBy(warehouse.WAR_ID)).map((r) => r.id);
    if (!warehouses.length) throw new Error("There is no seeded warehouse to stock. Run `npm run db:seed` first.");

    /** Inserts rows for unused (a, b) pairs until the table has TARGET rows. */
    async function fillPairs<A, B>(name: string, table: PgTable, as: A[], bs: B[], existing: Set<string>, make: (a: A, b: B, i: number) => Record<string, unknown>) {
      let missing = await need(table);
      let made = 0;
      for (let i = 0; missing > 0 && i < as.length * bs.length; i++) {
        // Walk the grid diagonally so the rows spread over every parent.
        const a = as[i % as.length]!;
        const b = bs[(i + Math.floor(i / as.length)) % bs.length]!;
        const key = `${String(a)}|${String(b)}`;
        if (existing.has(key)) continue;
        existing.add(key);
        await tx.insert(table).values(make(a, b, made) as never);
        made++;
        missing--;
      }
      note(name, made);
    }

    const wmKeys = new Set((await tx.select().from(warehouseMaterial)).map((r) => `${r.Warehouse_id}|${r.Material_code}`));
    await fillPairs("WarehouseMaterial", warehouseMaterial, warehouses, codes, wmKeys, (w, code, i) => ({ Warehouse_id: w, Material_code: code, Available_Quantity: qty(40 + i * 15) }));

    // Projects: each one gets its own Approved work request and Accepted quotation.
    const projectsNeeded = await need(project);
    for (let i = 0; i < projectsNeeded; i++) {
      const budget = 900000 + i * 175000;
      const city = pick(CITIES, i + 2);
      const name = `${city} ${pick(["Residences", "Business Park", "Medical Center", "Logistics Hub", "School Campus", "Mall Extension"], i)}`;
      const [wr] = await tx.insert(workRequest).values({ WRtitle: name, WRdescription: `Design and build: ${name.toLowerCase()}.`, WRsite_address: `Plot ${20 + i}, ${city}`, WRsubmission_date: at(-220 + i * 9), WRstatus: "Approved", Client_id: pick(clients, i) }).returning({ id: workRequest.WR_ID });
      const [cq] = await tx.insert(clientQuotation).values({ CQissue_date: isoDay(-210 + i * 9), CQvalid_until_date: isoDay(-180 + i * 9), CQproposed_total_amount: money(budget), QCsummary: "Accepted baseline quotation.", QCdecision_status: "Accepted", Admin_id: pick(admins, i), Work_request_id: wr!.id }).returning({ id: clientQuotation.CQ_ID });
      const status = pick(["In progress", "In progress", "On hold", "Completed"], i);
      await tx.insert(project).values({
        Pname: name,
        Plocation: `Plot ${20 + i}, ${city}`,
        Papproved_budget: money(budget),
        Pstatus: status,
        Pcompletion_percent: money(status === "Completed" ? 100 : 10 + ((i * 17) % 80)),
        Pstart_date: isoDay(-200 + i * 9),
        Ptarget_date: isoDay(60 + i * 20),
        Pactual_end_date: status === "Completed" ? isoDay(-5) : null,
        Leader_eng_id: pick(engineers, i),
        Assignment_date: isoDay(-200 + i * 9),
        Client_quotation_id: cq!.id,
      });
      note("WorkRequest", 1);
      note("ClientQuotation", 1);
    }
    note("Project", projectsNeeded);
    // Only projects of seeded clients: nothing below is ever attached to a real client's project.
    const projects = await tx
      .select({ id: project.P_ID, leader: project.Leader_eng_id, cq: project.Client_quotation_id, status: project.Pstatus })
      .from(project)
      .innerJoin(clientQuotation, eq(clientQuotation.CQ_ID, project.Client_quotation_id))
      .innerJoin(workRequest, eq(workRequest.WR_ID, clientQuotation.Work_request_id))
      .innerJoin(userAccount, eq(userAccount.User_ID, workRequest.Client_id))
      .where(like(userAccount.Uemail, `%@${DOMAIN}`))
      .orderBy(project.P_ID);
    if (!projects.length) throw new Error("There is no seeded project to attach sample records to. Run `npm run db:seed` first.");
    const running = projects.filter((p) => p.status === "In progress");
    const activeProjects = running.length ? running : projects;

    // Requests still waiting for a decision, and quotations still waiting for the client.
    const [waiting] = await tx.select({ n: count() }).from(workRequest).where(eq(workRequest.WRstatus, "Pending"));
    const wrNeeded = Math.max(await need(workRequest), MIN_SEEDED - (waiting?.n ?? 0));
    for (let i = 0; i < wrNeeded; i++) {
      const city = pick(CITIES, i + 5);
      await tx.insert(workRequest).values({ WRtitle: `${city} ${pick(["villa", "office fit-out", "warehouse extension", "clinic renovation"], i)}`, WRdescription: "Client request awaiting site inspection and quotation.", WRsite_address: `Block ${i + 3}, ${city}`, WRsubmission_date: at(daysAgo(i, wrNeeded, 20)), WRstatus: i < MIN_SEEDED ? "Pending" : pick(["Pending", "Pending", "Rejected"], i), Client_id: pick(clients, i + 1) });
    }
    note("WorkRequest", wrNeeded);
    const workRequests = await tx
      .select({ id: workRequest.WR_ID, status: workRequest.WRstatus })
      .from(workRequest)
      .innerJoin(userAccount, eq(userAccount.User_ID, workRequest.Client_id))
      .where(like(userAccount.Uemail, `%@${DOMAIN}`))
      .orderBy(workRequest.WR_ID);

    const cqNeeded = await need(clientQuotation);
    const openRequests = workRequests.filter((wr) => wr.status === "Pending");
    for (let i = 0; i < cqNeeded; i++) {
      await tx.insert(clientQuotation).values({ CQissue_date: isoDay(daysAgo(i, cqNeeded, 10)), CQvalid_until_date: isoDay(25 + i), CQproposed_total_amount: money(450000 + i * 60000), QCsummary: pick(["Option A: standard finish.", "Option B: premium finish."], i), QCdecision_status: "Pending", Admin_id: pick(admins, i), Work_request_id: pick(openRequests.length ? openRequests : workRequests, i).id });
    }
    note("ClientQuotation", cqNeeded);

    // Tasks, and work for idle bulk-seeded workers.
    const tasksNeeded = await need(projectTask);
    for (let i = 0; i < tasksNeeded; i++) {
      const p = pick(projects, i);
      await tx.insert(projectTask).values({ PTname: pick(["Excavation", "Foundation pour", "Column casting", "Slab formwork", "Blockwork", "MEP first fix", "Plastering", "Tiling"], i), PTdescription: pick(["Planned task from the baseline schedule.", "Coordinate with the site supervisor before starting.", "Check levels and dimensions against the latest drawings.", "Needs the material delivery confirmed first."], i), PTstart_date: isoDay(-40 + i * 3), PTdeadline_date: isoDay(-25 + i * 4), PTtask_status: p.status === "Completed" ? "Completed" : pick(TASK_STATUSES, i), Supervisor_eng_id: pick(engineers, i + 1) ?? p.leader, Project_ID: p.id });
    }
    note("ProjectTask", tasksNeeded);
    const openTasks = await tx
      .select({ id: projectTask.PT_ID })
      .from(projectTask)
      .where(and(inArray(projectTask.Project_ID, activeProjects.map((p) => p.id)), sql`${projectTask.PTtask_status} <> 'Completed'`))
      .orderBy(projectTask.PT_ID);
    const tasks = openTasks.map((r) => r.id);
    const idleBulkWorkers = await tx
      .select({ id: worker.User_ID })
      .from(worker)
      .innerJoin(userAccount, eq(userAccount.User_ID, worker.User_ID))
      .where(sql`${worker.Task_ID} IS NULL AND ${userAccount.Uemail} LIKE ${`bulk-%@${DOMAIN}`}`)
      .orderBy(worker.User_ID);
    // Two stay available for new assignments.
    for (const [i, w] of (tasks.length ? idleBulkWorkers.slice(2) : []).entries()) {
      await tx.update(worker).set({ Task_ID: pick(tasks, i), Assignment_date: isoDay(daysAgo(i, idleBulkWorkers.length, 15)), Wavailability: false }).where(eq(worker.User_ID, w.id));
    }

    // Inspections, linked to the work request behind their project.
    const siNeeded = await need(siteInspection);
    for (let i = 0; i < siNeeded; i++) {
      const p = pick(projects, i);
      await tx.insert(siteInspection).values({ SIdate: at(-30 + i * 5, 9 + (i % 4)), SIdescription: pick(["Foundation level check", "Rebar inspection before pour", "Formwork alignment check", "Waterproofing inspection", "Handover snag walk"], i), SInotes: i % 3 === 0 ? "Bring the latest drawings." : null, SIestimated_cost: money(1500 + i * 350), SIstatus: i * 5 < 30 ? "Completed" : "Scheduled", Cond_Engineer_ID: pick(engineers, i + 2), Assignment_date: isoDay(-35 + i * 5), P_ID: p.id });
    }
    note("SiteInspection", siNeeded);
    const inspections = await tx
      .select({ id: siteInspection.SI_ID, projectId: siteInspection.P_ID })
      .from(siteInspection)
      .where(inArray(siteInspection.P_ID, projects.map((p) => p.id)))
      .orderBy(siteInspection.SI_ID);
    const quotations = await tx.select({ id: clientQuotation.CQ_ID, wr: clientQuotation.Work_request_id }).from(clientQuotation);
    const wrOfProject = new Map(projects.map((p) => [p.id, quotations.find((q) => q.id === p.cq)?.wr]));
    const linkKeys = new Set((await tx.select().from(workRequestSiteInspection)).map((r) => `${r.SI_ID}|${r.WR_ID}`));
    let linksNeeded = await need(workRequestSiteInspection);
    for (const si of inspections) {
      const wr = si.projectId === null ? undefined : wrOfProject.get(si.projectId);
      if (linksNeeded === 0 || !wr || linkKeys.has(`${si.id}|${wr}`)) continue;
      await tx.insert(workRequestSiteInspection).values({ SI_ID: si.id, WR_ID: wr });
      linkKeys.add(`${si.id}|${wr}`);
      note("WorkRequestSiteInspection", 1);
      linksNeeded--;
    }
    await fillPairs("WorkRequestSiteInspection", workRequestSiteInspection, inspections.map((s) => s.id), workRequests.map((w) => w.id), linkKeys, (si, wr) => ({ SI_ID: si, WR_ID: wr }));

    // Procurement: requests, their lines, offers, offer lines and payments.
    // Each request asks for a few materials; each offer bids on its own request's materials. An Open
    // request has undecided offers, an Awarded one exactly one winner, a Closed one only rejected offers.
    const linesOf = (i: number) => Array.from({ length: Math.min(2 + (i % 2), codes.length) }, (_, k) => pick(codes, i * 3 + k));
    const cmrNeeded = await need(companyMaterialRequest);
    const newRequests: { id: number; status: string; codes: string[] }[] = [];
    for (let i = 0; i < cmrNeeded; i++) {
      const status = pick(["Open", "Awarded", "Awarded", "Closed"], i);
      const issued = daysAgo(i, cmrNeeded, 60) - (status === "Open" ? 0 : 15);
      const [cmr] = await tx.insert(companyMaterialRequest).values({ CMRissue_date: isoDay(issued), CMRclosing_date: status === "Open" ? isoDay(5 + i * 2) : isoDay(issued + 10), CMR_status: status, Admin_id: pick(admins, i), Warehouse_id: pick(warehouses, i) }).returning({ id: companyMaterialRequest.CMR_ID });
      const lines = linesOf(i);
      await tx.insert(companyRequestContainsMaterial).values(lines.map((code, k) => ({ Company_material_request_id: cmr!.id, Material_code: code, Target_unit_price: money(150 + i * 95 + k * 60) })));
      newRequests.push({ id: cmr!.id, status, codes: lines });
      note("CompanyRequestContainsMaterial", lines.length);
    }
    note("CompanyMaterialRequest", cmrNeeded);

    // Two offers per new request, from different suppliers.
    const awarded: { id: number; total: number }[] = [];
    for (let i = 0; i < newRequests.length * 2; i++) {
      const round = Math.floor(i / newRequests.length);
      const n = i % newRequests.length;
      const request = newRequests[n]!;
      const wins = request.status === "Awarded" && round === 0;
      const status = request.status === "Open" ? "Submitted" : wins ? pick(["Accepted", "Confirmed", "Shipped", "Delivered"], n) : "Rejected";
      const submitted = request.status === "Open" ? daysAgo(n, newRequests.length, 12) : daysAgo(n, newRequests.length, 60) - 10;
      const [offer] = await tx.insert(supplierOffer).values({ SOsubmission_date: at(submitted, 10 + round), SOstatus: status, SOvalidity_days: pick([7, 14, 30], i), Supplier_id: pick(suppliers, n + round), Company_material_request_id: request.id }).returning({ id: supplierOffer.SO_ID });
      const lines = request.codes.map((code, k) => ({ Supplier_offer_id: offer!.id, Material_code: code, Qty: qty(10 + n * 4 + k * 5), Unit_Price: money(140 + n * 95 + k * 55 + round * 12) }));
      await tx.insert(offerContainsMaterial).values(lines);
      if (wins) awarded.push({ id: offer!.id, total: lines.reduce((sum, line) => sum + Number(line.Qty) * Number(line.Unit_Price), 0) });
      note("SupplierOffer", 1);
      note("OfferContainsMaterial", lines.length);
    }

    // Supplier payments: for won offers only, and never linked to a project (ADM-014).
    const paymentsNeeded = await need(payment);
    const refs = new Set((await tx.select({ ref: payment.PAY_ref }).from(payment)).map((r) => r.ref));
    const freeRef = (prefix: string) => {
      for (let i = 100; ; i++) {
        const ref = `${prefix}-${i}`;
        if (refs.has(ref)) continue;
        refs.add(ref);
        return ref;
      }
    };
    const supplierPayments = awarded.length ? Math.ceil(paymentsNeeded / 2) : 0;
    for (let i = 0; i < supplierPayments; i++) {
      const ref = freeRef("PAY-SUP");
      const offer = pick(awarded, i);
      const status = pick(["Verified", "Verified", "Pending", "Rejected"], i);
      const paidOn = daysAgo(i, supplierPayments, 28) - 1;
      await tx.insert(payment).values({ PAY_ref: ref, PAYamount: money(offer.total / 2), PAYdate: at(paidOn), PAYstatus: status, PAYvalidation_link: `https://files.wasla.example/receipts/${ref}.pdf`, Supplier_offer_id: offer.id, Admin_id: pick(admins, i), Verification_date: status === "Pending" ? null : at(paidOn + 1) });
    }
    note("Payment (supplier)", supplierPayments);

    // Client payments: no supplier offer, always linked to the project paid for. The client records
    // them; Admin_id is the admin who decided one, NULL while Pending (migration 0003).
    const clientPayments = await need(paymentProject);
    for (let i = 0; i < clientPayments; i++) {
      const ref = freeRef("PAY-CLI");
      const status = pick(["Verified", "Verified", "Pending", "Verified", "Rejected"], i);
      const paidOn = daysAgo(i, clientPayments, 45) - 1;
      await tx.insert(payment).values({ PAY_ref: ref, PAYamount: money(90000 + (i % 7) * 35000), PAYdate: at(paidOn), PAYstatus: status, PAYvalidation_link: `https://files.wasla.example/receipts/${ref}.pdf`, Supplier_offer_id: null, Admin_id: status === "Pending" ? null : pick(admins, i), Verification_date: status === "Pending" ? null : at(paidOn + 1) });
      await tx.insert(paymentProject).values({ PAY_ref: ref, Project_ID: pick(projects, i).id });
    }
    note("Payment (client)", clientPayments);
    note("PaymentProject", clientPayments);

    // Site material: requests from projects, stock on projects, and transfers.
    const pmrNeeded = await need(projectMaterialRequest);
    for (let i = 0; i < pmrNeeded; i++) {
      const asked = daysAgo(i, pmrNeeded, 25);
      const [pmr] = await tx.insert(projectMaterialRequest).values({ PMRstatus: pick(["Pending", "Approved", "Fulfilled", "Rejected"], i), PMRpriority: pick(["High", "Normal", "Low"], i), PMRdate: isoDay(asked), PMRnotes: i % 2 === 0 ? pick(["Needed before the next pour.", "Deliver to the north gate.", "Top up for the second floor."], i / 2) : null, PMRneeded_by_date: isoDay(asked + 10), Project_ID: pick(activeProjects, i).id }).returning({ id: projectMaterialRequest.PMR_ID });
      const lines = linesOf(i + 1).slice(0, 2);
      await tx.insert(projectMaterialRequestsMaterial).values(lines.map((code, k) => ({ Project_material_request_id: pmr!.id, Material_code: code, Quantity: qty(2 + (i % 9) * 4 + k) })));
      note("ProjectMaterialRequestsMaterial", lines.length);
    }
    note("ProjectMaterialRequest", pmrNeeded);

    const stockKeys = new Set((await tx.select().from(projectStock)).map((r) => `${r.Project_ID}|${r.Material_code}`));
    await fillPairs("ProjectStock", projectStock, projects.map((p) => p.id), codes, stockKeys, (p, code, i) => ({ Project_ID: p, Material_code: code, Allocated_Quantity: qty(30 + i * 10), Consumed_Quantity: qty(5 + i * 4) }));

    const transfersNeeded = await need(materialTransfer);
    for (let i = 0; i < transfersNeeded; i++) {
      const type = pick(["Warehouse to Project", "Project to Project", "Project to Warehouse"], i);
      // Waiting transfers stay small, so completing one never runs out of stock by itself.
      const [transfer] = await tx.insert(materialTransfer).values({ MTdate: at(daysAgo(i, transfersNeeded, 30)), MTstatus: pick(["Completed", "Completed", "Pending", "Completed", "Rejected"], i), MTtype: type, Admin_id: pick(admins, i) }).returning({ id: materialTransfer.MT_ID });
      const from = pick(projects, i).id;
      const to = projects.length > 1 ? (pick(activeProjects, i + 1).id === from ? pick(activeProjects, i + 2).id : pick(activeProjects, i + 1).id) : from;
      const w = pick(warehouses, i);
      const details =
        type === "Warehouse to Project" ? { Source_project: null, Destination_project: to, Involved_warehouse_id: w }
        : type === "Project to Warehouse" ? { Source_project: from, Destination_project: null, Involved_warehouse_id: w }
        : { Source_project: from, Destination_project: to, Involved_warehouse_id: null };
      await tx.insert(transferringDetails).values({ Material_transfer_ID: transfer!.id, ...details });
      const lines = linesOf(i).slice(0, 2);
      await tx.insert(transferredMaterials).values(lines.map((code, k) => ({ Material_transfer_ID: transfer!.id, Material_code: code, Quantity: qty(2 + (i % 6) + k) })));
      note("TransferringDetails", 1);
      note("TransferredMaterials", lines.length);
    }
    note("MaterialTransfer", transfersNeeded);

    // Communication.
    const complaintsNeeded = await need(complaint);
    const complainers = [...clients, ...suppliers];
    for (let i = 0; i < complaintsNeeded; i++) {
      await tx.insert(complaint).values({ COMsubject: pick(["Delivery arrived late", "Invoice amount mismatch", "Site access blocked", "Progress report missing", "Damaged material on arrival"], i), COMbody: pick(["The truck reached the gate three hours after the agreed time and the crew had to wait.", "The invoice total does not match the amount in the accepted quotation.", "Our team could not enter the site on Sunday; the guard had no list of names.", "We have not received last week's progress report for our project.", "Two pallets arrived broken. Photos are ready to share."], i), COMsent_date: at(daysAgo(i, complaintsNeeded, 30)), COMstatus: pick(["Open", "Resolved"], i), Comp_User_ID: pick(complainers, i) });
    }
    note("Complaint", complaintsNeeded);

    const messagesNeeded = await need(message);
    const office = admins[0] ?? firstAdmin.id;
    const contacts = [...engineers, ...clients, ...suppliers];
    for (let i = 0; i < messagesNeeded; i++) {
      const other = pick(contacts, i);
      const fromAdmin = i % 2 === 1;
      await tx.insert(message).values({ Msubject: pick(["Weekly progress", "Delivery schedule", "Quotation follow-up", "Site meeting"], i), Mbody: pick(["Sharing this week's update; details attached in the portal.", "Can we confirm the schedule for Thursday?", "Thanks, noted. We'll follow up tomorrow.", "The revised quotation is ready for your review.", "Please bring the approved drawings to the meeting."], i), Msent_time: at(daysAgo(i, messagesNeeded, 14), 9 + (i % 6)), Sender_ID: fromAdmin ? office : other, Recipient_ID: fromAdmin ? other : office });
    }
    note("Message", messagesNeeded);
  });

  const summary = Object.entries(added).map(([name, n]) => `${name} +${n}`);
  console.info(summary.length ? `Added rows: ${summary.join(", ")}.` : `Every table already has enough rows; nothing to do.`);
}

main()
  .catch((error: unknown) => {
    console.error("Bulk seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
