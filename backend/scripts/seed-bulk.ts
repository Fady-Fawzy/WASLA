import "dotenv/config";
import { randomBytes } from "node:crypto";
import { and, count, eq, like, sql } from "drizzle-orm";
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
 * Tops every table up to at least TARGET rows with synthetic development data (`npm run db:seed:bulk`).
 * Run `npm run db:seed` first for the hand-written sample. Safe to run again: each table only gets
 * the rows it is short of, so a second run adds nothing. Existing rows are never changed, except
 * that idle bulk-seeded workers get a task.
 *
 * Seeded people get a random password nobody knows: they exist to be listed, not to sign in.
 */

const TARGET = 10;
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

const personName = (i: number) => `${pick(FIRST, i)} ${pick(LAST, i * 5 + 3)}`;

type Role = NewSubtype["role"];

/** Subtype details for the `i`th bulk account of a role. */
function subtypeFor(role: Role, i: number): NewSubtype {
  switch (role) {
    case "Administrator":
      // Atitle holds the admin type; seeded admins are General or Material admins, never the Super Admin.
      return { role, title: pick(["General Admin", "Material Admin"], i), department: pick(["Operations", "Procurement", "Finance", "Projects"], i), salary: 28000 + i * 1500 };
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
  if (role === "Client") return `${pick(COMPANIES, i)} ${pick(["Developments", "Holdings", "Real Estate", "Industries"], i)}`;
  if (role === "Supplier") return `${pick(COMPANIES, i + 4)} ${pick(["Building Supplies", "Steel Trading", "Materials Co.", "Cement Distribution"], i)}`;
  return personName(i + ["Administrator", "Engineer", "Worker"].indexOf(role) * 4);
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
    let missing = TARGET - (row?.n ?? 0);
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
    const admins = (await tx.select({ id: administrator.User_ID }).from(administrator).orderBy(administrator.User_ID)).map((r) => r.id);

    // Catalog and warehouses.
    const materialRows = await tx.insert(material).values(MATERIALS.map(([code, name, unit]) => ({ MAT_code: code, MATname: name, MATunit_of_measure: unit }))).onConflictDoNothing().returning();
    note("Material", materialRows.length);
    const codes = (await tx.select({ code: material.MAT_code }).from(material).orderBy(material.MAT_code)).map((r) => r.code);

    const warehousesNeeded = await need(warehouse);
    for (let i = 0; i < warehousesNeeded; i++) {
      await tx.insert(warehouse).values({ WARname: `${pick(CITIES, i)} depot`, WARaddress: `Logistics Zone ${i + 1}, ${pick(CITIES, i)}`, WARcapacity: qty(2000 + i * 500), WARphone: `+20223${String(400000 + i * 37).padStart(6, "0")}` });
    }
    note("Warehouse", warehousesNeeded);
    const warehouses = (await tx.select({ id: warehouse.WAR_ID }).from(warehouse).orderBy(warehouse.WAR_ID)).map((r) => r.id);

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
      const [wr] = await tx.insert(workRequest).values({ WRtitle: name, WRdescription: `Design and build: ${name.toLowerCase()}.`, WRsite_address: `Plot ${20 + i}, ${city}`, WRsubmission_date: at(-120 + i * 6), WRstatus: "Approved", Client_id: pick(clients, i) }).returning({ id: workRequest.WR_ID });
      const [cq] = await tx.insert(clientQuotation).values({ CQissue_date: isoDay(-110 + i * 6), CQvalid_until_date: isoDay(-80 + i * 6), CQproposed_total_amount: money(budget), QCsummary: "Accepted baseline quotation.", QCdecision_status: "Accepted", Admin_id: pick(admins, i), Work_request_id: wr!.id }).returning({ id: clientQuotation.CQ_ID });
      const status = pick(["In progress", "In progress", "On hold", "Completed"], i);
      await tx.insert(project).values({
        Pname: name,
        Plocation: `Plot ${20 + i}, ${city}`,
        Papproved_budget: money(budget),
        Pstatus: status,
        Pcompletion_percent: money(status === "Completed" ? 100 : 10 + ((i * 17) % 80)),
        Pstart_date: isoDay(-100 + i * 6),
        Ptarget_date: isoDay(60 + i * 20),
        Pactual_end_date: status === "Completed" ? isoDay(-5) : null,
        Leader_eng_id: pick(engineers, i),
        Assignment_date: isoDay(-100 + i * 6),
        Client_quotation_id: cq!.id,
      });
      note("WorkRequest", 1);
      note("ClientQuotation", 1);
    }
    note("Project", projectsNeeded);
    const projects = await tx.select({ id: project.P_ID, leader: project.Leader_eng_id, cq: project.Client_quotation_id }).from(project).orderBy(project.P_ID);

    // Requests still waiting for a decision, and quotations still waiting for the client.
    const wrNeeded = await need(workRequest);
    for (let i = 0; i < wrNeeded; i++) {
      const city = pick(CITIES, i + 5);
      await tx.insert(workRequest).values({ WRtitle: `${city} ${pick(["villa", "office fit-out", "warehouse extension", "clinic renovation"], i)}`, WRdescription: "Client request awaiting site inspection and quotation.", WRsite_address: `Block ${i + 3}, ${city}`, WRsubmission_date: at(-20 + i), WRstatus: pick(["Pending", "Pending", "Rejected"], i), Client_id: pick(clients, i + 1) });
    }
    note("WorkRequest", wrNeeded);
    const workRequests = await tx.select({ id: workRequest.WR_ID, status: workRequest.WRstatus }).from(workRequest).orderBy(workRequest.WR_ID);

    const cqNeeded = await need(clientQuotation);
    const openRequests = workRequests.filter((wr) => wr.status === "Pending");
    for (let i = 0; i < cqNeeded; i++) {
      await tx.insert(clientQuotation).values({ CQissue_date: isoDay(-5 + i), CQvalid_until_date: isoDay(25 + i), CQproposed_total_amount: money(450000 + i * 60000), QCsummary: pick(["Option A: standard finish.", "Option B: premium finish."], i), QCdecision_status: "Pending", Admin_id: pick(admins, i), Work_request_id: pick(openRequests.length ? openRequests : workRequests, i).id });
    }
    note("ClientQuotation", cqNeeded);

    // Tasks, and work for idle bulk-seeded workers.
    const tasksNeeded = await need(projectTask);
    for (let i = 0; i < tasksNeeded; i++) {
      const p = pick(projects, i);
      await tx.insert(projectTask).values({ PTname: pick(["Excavation", "Foundation pour", "Column casting", "Slab formwork", "Blockwork", "MEP first fix", "Plastering", "Tiling"], i), PTdescription: "Planned task from the baseline schedule.", PTstart_date: isoDay(-30 + i * 3), PTdeadline_date: isoDay(-10 + i * 5), PTtask_status: pick(TASK_STATUSES, i), Supervisor_eng_id: pick(engineers, i + 1) ?? p.leader, Project_ID: p.id });
    }
    note("ProjectTask", tasksNeeded);
    const tasks = (await tx.select({ id: projectTask.PT_ID }).from(projectTask).orderBy(projectTask.PT_ID)).map((r) => r.id);
    const idleBulkWorkers = await tx
      .select({ id: worker.User_ID })
      .from(worker)
      .innerJoin(userAccount, eq(userAccount.User_ID, worker.User_ID))
      .where(sql`${worker.Task_ID} IS NULL AND ${userAccount.Uemail} LIKE ${`bulk-%@${DOMAIN}`}`)
      .orderBy(worker.User_ID);
    // Two stay available for new assignments.
    for (const [i, w] of idleBulkWorkers.slice(2).entries()) {
      await tx.update(worker).set({ Task_ID: pick(tasks, i), Assignment_date: isoDay(-10 + i), Wavailability: false }).where(eq(worker.User_ID, w.id));
    }

    // Inspections, linked to the work request behind their project.
    const siNeeded = await need(siteInspection);
    for (let i = 0; i < siNeeded; i++) {
      const p = pick(projects, i);
      await tx.insert(siteInspection).values({ SIdate: at(-30 + i * 5, 9 + (i % 4)), SIdescription: pick(["Foundation level check", "Rebar inspection before pour", "Formwork alignment check", "Waterproofing inspection", "Handover snag walk"], i), SInotes: i % 3 === 0 ? "Bring the latest drawings." : null, SIestimated_cost: money(1500 + i * 350), SIstatus: i * 5 < 30 ? "Completed" : "Scheduled", Cond_Engineer_ID: pick(engineers, i + 2), Assignment_date: isoDay(-35 + i * 5), P_ID: p.id });
    }
    note("SiteInspection", siNeeded);
    const inspections = await tx.select({ id: siteInspection.SI_ID, projectId: siteInspection.P_ID }).from(siteInspection).orderBy(siteInspection.SI_ID);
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
    const cmrNeeded = await need(companyMaterialRequest);
    for (let i = 0; i < cmrNeeded; i++) {
      const status = pick(["Open", "Open", "Closed", "Awarded"], i);
      await tx.insert(companyMaterialRequest).values({ CMRissue_date: isoDay(-40 + i * 4), CMRclosing_date: status === "Open" ? isoDay(5 + i * 2) : isoDay(-30 + i * 4), CMR_status: status, Admin_id: pick(admins, i), Warehouse_id: pick(warehouses, i) });
    }
    note("CompanyMaterialRequest", cmrNeeded);
    const requests = (await tx.select({ id: companyMaterialRequest.CMR_ID }).from(companyMaterialRequest).orderBy(companyMaterialRequest.CMR_ID)).map((r) => r.id);
    const lineKeys = new Set((await tx.select().from(companyRequestContainsMaterial)).map((r) => `${r.Company_material_request_id}|${r.Material_code}`));
    await fillPairs("CompanyRequestContainsMaterial", companyRequestContainsMaterial, requests, codes, lineKeys, (cmr, code, i) => ({ Company_material_request_id: cmr, Material_code: code, Target_unit_price: money(150 + i * 95) }));

    const offersNeeded = await need(supplierOffer);
    for (let i = 0; i < offersNeeded; i++) {
      await tx.insert(supplierOffer).values({ SOsubmission_date: at(-25 + i * 2), SOstatus: pick(["Submitted", "Accepted", "Rejected", "Submitted"], i), SOvalidity_days: pick([7, 14, 30], i), Supplier_id: pick(suppliers, i), Company_material_request_id: pick(requests, i) });
    }
    note("SupplierOffer", offersNeeded);
    const offers = (await tx.select({ id: supplierOffer.SO_ID }).from(supplierOffer).orderBy(supplierOffer.SO_ID)).map((r) => r.id);
    const offerLineKeys = new Set((await tx.select().from(offerContainsMaterial)).map((r) => `${r.Supplier_offer_id}|${r.Material_code}`));
    await fillPairs("OfferContainsMaterial", offerContainsMaterial, offers, codes, offerLineKeys, (so, code, i) => ({ Supplier_offer_id: so, Material_code: code, Qty: qty(5 + i * 3), Unit_Price: money(140 + i * 90) }));

    const paymentsNeeded = await need(payment);
    const refs = new Set((await tx.select({ ref: payment.PAY_ref }).from(payment)).map((r) => r.ref));
    for (let i = 0, made = 0; made < paymentsNeeded; i++) {
      const ref = `PAY-SUP-${String(100 + i).padStart(3, "0")}`;
      if (refs.has(ref)) continue;
      const verified = made % 3 !== 0;
      await tx.insert(payment).values({ PAY_ref: ref, PAYamount: money(45000 + made * 23500), PAYdate: at(-30 + made * 3), PAYstatus: verified ? "Verified" : "Pending", PAYvalidation_link: `https://files.wasla.example/receipts/${ref}.pdf`, Supplier_offer_id: pick(offers, made), Admin_id: pick(admins, made), Verification_date: verified ? at(-29 + made * 3) : null });
      refs.add(ref);
      made++;
    }
    note("Payment", paymentsNeeded);
    const linkedRefs = new Set((await tx.select({ ref: paymentProject.PAY_ref }).from(paymentProject)).map((r) => r.ref));
    let paymentLinksNeeded = await need(paymentProject);
    for (const [i, ref] of [...refs].sort().entries()) {
      if (paymentLinksNeeded === 0) break;
      if (linkedRefs.has(ref)) continue;
      await tx.insert(paymentProject).values({ PAY_ref: ref, Project_ID: pick(projects, i).id });
      note("PaymentProject", 1);
      paymentLinksNeeded--;
    }

    // Client payments (migration 0002): no supplier offer, always linked to the project paid for.
    // The client records them; Admin_id is the admin who verified one, NULL while Pending (0003).
    const clientRefs = [...refs].filter((ref) => ref.startsWith("PAY-CLI-"));
    for (let i = 0; clientRefs.length < 5; i++) {
      const ref = `PAY-CLI-${String(100 + i).padStart(3, "0")}`;
      if (refs.has(ref)) continue;
      const n = clientRefs.length;
      const verified = n % 2 === 0;
      await tx.insert(payment).values({ PAY_ref: ref, PAYamount: money(250000 + n * 75000), PAYdate: at(-20 + n * 4), PAYstatus: verified ? "Verified" : "Pending", PAYvalidation_link: `https://files.wasla.example/receipts/${ref}.pdf`, Supplier_offer_id: null, Admin_id: verified ? pick(admins, n) : null, Verification_date: verified ? at(-19 + n * 4) : null });
      await tx.insert(paymentProject).values({ PAY_ref: ref, Project_ID: pick(projects, n).id });
      refs.add(ref);
      clientRefs.push(ref);
      note("Payment (client)", 1);
    }

    // Site material: requests from projects, stock on projects, and transfers.
    const pmrNeeded = await need(projectMaterialRequest);
    for (let i = 0; i < pmrNeeded; i++) {
      await tx.insert(projectMaterialRequest).values({ PMRstatus: pick(["Pending", "Approved", "Fulfilled", "Rejected"], i), PMRpriority: pick(["High", "Normal", "Low"], i), PMRdate: isoDay(-15 + i * 2), PMRnotes: i % 2 === 0 ? "Needed before the next pour." : null, PMRneeded_by_date: isoDay(-5 + i * 3), Project_ID: pick(projects, i).id });
    }
    note("ProjectMaterialRequest", pmrNeeded);
    const pmrs = (await tx.select({ id: projectMaterialRequest.PMR_ID }).from(projectMaterialRequest).orderBy(projectMaterialRequest.PMR_ID)).map((r) => r.id);
    const pmrLineKeys = new Set((await tx.select().from(projectMaterialRequestsMaterial)).map((r) => `${r.Project_material_request_id}|${r.Material_code}`));
    await fillPairs("ProjectMaterialRequestsMaterial", projectMaterialRequestsMaterial, pmrs, codes, pmrLineKeys, (pmr, code, i) => ({ Project_material_request_id: pmr, Material_code: code, Quantity: qty(2 + i * 4) }));

    const stockKeys = new Set((await tx.select().from(projectStock)).map((r) => `${r.Project_ID}|${r.Material_code}`));
    await fillPairs("ProjectStock", projectStock, projects.map((p) => p.id), codes, stockKeys, (p, code, i) => ({ Project_ID: p, Material_code: code, Allocated_Quantity: qty(30 + i * 10), Consumed_Quantity: qty(5 + i * 4) }));

    const transfersNeeded = await need(materialTransfer);
    for (let i = 0; i < transfersNeeded; i++) {
      await tx.insert(materialTransfer).values({ MTdate: at(-20 + i * 2), MTstatus: pick(["Completed", "Pending", "Approved"], i), MTtype: pick(["Warehouse to Project", "Project to Project", "Project to Warehouse"], i), Admin_id: pick(admins, i) });
    }
    note("MaterialTransfer", transfersNeeded);
    const transfers = await tx.select({ id: materialTransfer.MT_ID, type: materialTransfer.MTtype }).from(materialTransfer).orderBy(materialTransfer.MT_ID);
    const detailed = new Set((await tx.select({ id: transferringDetails.Material_transfer_ID }).from(transferringDetails)).map((r) => r.id));
    for (const [i, t] of transfers.entries()) {
      if (detailed.has(t.id)) continue;
      const from = pick(projects, i).id;
      const to = pick(projects, i + 1).id;
      const w = pick(warehouses, i);
      const details =
        t.type === "Warehouse to Project" ? { Source_project: null, Destination_project: to, Involved_warehouse_id: w }
        : t.type === "Project to Warehouse" ? { Source_project: from, Destination_project: null, Involved_warehouse_id: w }
        : { Source_project: from, Destination_project: to, Involved_warehouse_id: null };
      await tx.insert(transferringDetails).values({ Material_transfer_ID: t.id, ...details });
      note("TransferringDetails", 1);
    }
    const movedKeys = new Set((await tx.select().from(transferredMaterials)).map((r) => `${r.Material_transfer_ID}|${r.Material_code}`));
    await fillPairs("TransferredMaterials", transferredMaterials, transfers.map((t) => t.id), codes, movedKeys, (mt, code, i) => ({ Material_transfer_ID: mt, Material_code: code, Quantity: qty(3 + i * 2) }));

    // Communication.
    const complaintsNeeded = await need(complaint);
    const complainers = [...clients, ...suppliers];
    for (let i = 0; i < complaintsNeeded; i++) {
      await tx.insert(complaint).values({ COMsubject: pick(["Delivery arrived late", "Invoice amount mismatch", "Site access blocked", "Progress report missing", "Damaged material on arrival"], i), COMbody: "Please look into this and update us.", COMsent_date: at(-14 + i), COMstatus: pick(["Open", "Resolved"], i), Comp_User_ID: pick(complainers, i) });
    }
    note("Complaint", complaintsNeeded);

    const messagesNeeded = await need(message);
    const contacts = [...engineers, ...clients, ...suppliers];
    for (let i = 0; i < messagesNeeded; i++) {
      const other = pick(contacts, i);
      const fromAdmin = i % 2 === 1;
      await tx.insert(message).values({ Msubject: pick(["Weekly progress", "Delivery schedule", "Quotation follow-up", "Site meeting"], i), Mbody: pick(["Sharing this week's update; details attached in the portal.", "Can we confirm the schedule for Thursday?", "Thanks, noted. We'll follow up tomorrow."], i), Msent_time: at(-7 + i, 9 + (i % 6)), Sender_ID: fromAdmin ? firstAdmin.id : other, Recipient_ID: fromAdmin ? other : firstAdmin.id });
    }
    note("Message", messagesNeeded);
  });

  const summary = Object.entries(added).map(([name, n]) => `${name} +${n}`);
  console.info(summary.length ? `Added rows: ${summary.join(", ")}.` : `Every table already has at least ${TARGET} rows; nothing to do.`);
}

main()
  .catch((error: unknown) => {
    console.error("Bulk seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
