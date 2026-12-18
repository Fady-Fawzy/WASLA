import "dotenv/config";
import { randomBytes } from "node:crypto";
import { inArray } from "drizzle-orm";
import { disconnectDatabase, getDatabase } from "../src/config/database.js";
import { parseEnv } from "../src/config/env.js";
import {
  administrator,
  clientQuotation,
  companyMaterialRequest,
  companyRequestContainsMaterial,
  complaint,
  material,
  message,
  offerContainsMaterial,
  payment,
  project,
  siteInspection,
  supplierOffer,
  userAccount,
  warehouse,
  warehouseMaterial,
  workRequest,
  workRequestSiteInspection,
} from "../src/db/index.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { createAccount, type NewSubtype } from "../src/modules/users/account-repository.js";

/**
 * Synthetic development data so the Admin dashboard has something to show.
 * Never connects to SQL Server WASLA_DB or copies legacy records.
 *
 * Seeded people get a random password nobody knows: they exist to be listed, not to sign in.
 * Business rows reference the first existing Administrator (create one with `npm run admin:create`).
 * Running it twice is safe: it stops if the seed accounts already exist.
 */

const SEED_DOMAIN = "seed.wasla.example";

/** Local time `offsetDays` from today at `hour`:00 (for TIMESTAMP columns). */
function at(offsetDays: number, hour = 10): Date {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, 0, 0, 0);
  return d;
}

/** Local calendar date `offsetDays` from today as YYYY-MM-DD (for DATE columns), same day as `at()`. */
function isoDay(offsetDays = 0): string {
  const d = at(offsetDays);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

const people: { key: string; name: string; status: "Active" | "Pending"; subtype: NewSubtype }[] = [
  { key: "omar", name: "Omar Sami", status: "Active", subtype: { role: "Engineer", specialization: "Structural", yearsOfExp: 9, salary: 32000 } },
  { key: "lina", name: "Lina Ali", status: "Active", subtype: { role: "Engineer", specialization: "Architecture", yearsOfExp: 6, salary: 26000 } },
  { key: "tarek", name: "Tarek Zaki", status: "Active", subtype: { role: "Worker", salary: 9500, skills: "Formwork, Reinforcement ties", availability: true } },
  { key: "northline", name: "Northline Developments", status: "Active", subtype: { role: "Client", address: "Plot 14, East Cairo Business Park, Cairo" } },
  { key: "delta", name: "Delta Industrial", status: "Active", subtype: { role: "Client", address: "Zone B4, 10th of Ramadan Industrial City" } },
  { key: "atlas", name: "Atlas Steel", status: "Active", subtype: { role: "Supplier", taxRegNo: "TAX-204-881-01", address: "Industrial Zone 3, Helwan, Cairo" } },
  { key: "stoneworks", name: "Cairo Stoneworks", status: "Pending", subtype: { role: "Supplier", taxRegNo: "TAX-415-770-09", address: "Shaq El-Thoaban, Tora, Cairo" } },
];

async function main(): Promise<void> {
  const env = parseEnv();
  if (env.NODE_ENV === "production") {
    throw new Error("Refusing to run development seed in NODE_ENV=production.");
  }
  const db = getDatabase(env);

  const [admin] = await db.select({ id: administrator.User_ID }).from(administrator).orderBy(administrator.User_ID).limit(1);
  if (!admin) {
    throw new Error("No Administrator exists yet. Run `npm run admin:create` first, then seed.");
  }

  const emailOf = (key: string) => `${key}@${SEED_DOMAIN}`;
  const existing = await db
    .select({ id: userAccount.User_ID })
    .from(userAccount)
    .where(inArray(userAccount.Uemail, people.map((p) => emailOf(p.key))))
    .limit(1);
  if (existing.length > 0) {
    console.info("Seed data is already present; nothing to do.");
    return;
  }

  // Hash first: scrypt is slow, and the transaction below shouldn't hold locks while it runs.
  const passwordHashes = await Promise.all(people.map(() => hashPassword(randomBytes(24).toString("base64url"))));

  // One transaction: a failure leaves nothing behind, so the "already present" check above stays truthful.
  await db.transaction(async (tx) => {
    const ids: Record<string, number> = {};
    for (const [index, person] of people.entries()) {
      ids[person.key] = await createAccount(
        tx,
        { name: person.name, email: emailOf(person.key), phone: null, passwordHash: passwordHashes[index]!, status: person.status },
        person.subtype,
      );
    }
    const id = (key: string) => ids[key]!;

    const [wrEast, wrDelta] = await tx
      .insert(workRequest)
      .values([
        { WRtitle: "East Cairo Residences", WRdescription: "Six-storey residential block with podium parking.", WRsite_address: "East Cairo, Plot 14", WRsubmission_date: at(-70), WRstatus: "Approved", Client_id: id("northline") },
        { WRtitle: "Delta Logistics Hub", WRdescription: "Warehouse hub with four loading bays.", WRsite_address: "10th of Ramadan, Zone B4", WRsubmission_date: at(-55), WRstatus: "Approved", Client_id: id("delta") },
      ])
      .returning({ id: workRequest.WR_ID });

    const [cqEast, cqDelta] = await tx
      .insert(clientQuotation)
      .values([
        { CQissue_date: isoDay(-60), CQvalid_until_date: isoDay(-30), CQproposed_total_amount: "1850000.00", QCsummary: "Approved baseline quotation.", QCdecision_status: "Accepted", Admin_id: admin.id, Work_request_id: wrEast!.id },
        { CQissue_date: isoDay(-45), CQvalid_until_date: isoDay(-15), CQproposed_total_amount: "1240000.00", QCsummary: "Approved baseline quotation.", QCdecision_status: "Accepted", Admin_id: admin.id, Work_request_id: wrDelta!.id },
      ])
      .returning({ id: clientQuotation.CQ_ID });

    const [pEast, pDelta] = await tx
      .insert(project)
      .values([
        { Pname: "East Cairo Residences", Plocation: "East Cairo, Plot 14", Papproved_budget: "1850000.00", Pstatus: "In progress", Pcompletion_percent: "64.00", Pstart_date: isoDay(-50), Ptarget_date: isoDay(45), Leader_eng_id: id("omar"), Assignment_date: isoDay(-50), Client_quotation_id: cqEast!.id },
        { Pname: "Delta Logistics Hub", Plocation: "10th of Ramadan, Zone B4", Papproved_budget: "1240000.00", Pstatus: "On hold", Pcompletion_percent: "38.00", Pstart_date: isoDay(-35), Ptarget_date: isoDay(60), Leader_eng_id: id("lina"), Assignment_date: isoDay(-35), Client_quotation_id: cqDelta!.id },
      ])
      .returning({ id: project.P_ID });

    const [siEast] = await tx
      .insert(siteInspection)
      .values([
        { SIdate: at(3), SIdescription: "East Cairo podium structural check", SInotes: "Confirm slab tie clearance before pour.", SIestimated_cost: "4500.00", SIstatus: "Scheduled", Cond_Engineer_ID: id("omar"), Assignment_date: isoDay(-3), P_ID: pEast!.id },
        { SIdate: at(-20), SIdescription: "Delta loading bay audit", SInotes: null, SIestimated_cost: "3800.00", SIstatus: "Completed", Cond_Engineer_ID: id("lina"), Assignment_date: isoDay(-25), P_ID: pDelta!.id },
      ])
      .returning({ id: siteInspection.SI_ID });
    await tx.insert(workRequestSiteInspection).values({ SI_ID: siEast!.id, WR_ID: wrEast!.id });

    await tx.insert(material).values([
      { MAT_code: "ST-016", MATname: "Reinforcing steel · 16 mm", MATunit_of_measure: "t" },
      { MAT_code: "CM-042", MATname: "Portland cement", MATunit_of_measure: "bags" },
    ]).onConflictDoNothing();

    const [central] = await tx
      .insert(warehouse)
      .values({ WARname: "Central warehouse", WARaddress: "Logistics Park Gate 2, East Cairo", WARcapacity: "5000.000", WARphone: "+20227001100" })
      .returning({ id: warehouse.WAR_ID });
    await tx.insert(warehouseMaterial).values([
      { Warehouse_id: central!.id, Material_code: "ST-016", Available_Quantity: "45.000" },
      { Warehouse_id: central!.id, Material_code: "CM-042", Available_Quantity: "120.000" },
    ]);

    // An earlier steel request that was awarded and delivered: supplier payments may only be
    // recorded against an awarded offer (ADM-014), and every offer carries at least one line.
    const [awardedCmr] = await tx
      .insert(companyMaterialRequest)
      .values({ CMRissue_date: isoDay(-30), CMRclosing_date: isoDay(-20), CMR_status: "Awarded", Admin_id: admin.id, Warehouse_id: central!.id })
      .returning({ id: companyMaterialRequest.CMR_ID });
    await tx.insert(companyRequestContainsMaterial).values({ Company_material_request_id: awardedCmr!.id, Material_code: "ST-016", Target_unit_price: "41000.00" });
    const [awardedOffer] = await tx
      .insert(supplierOffer)
      .values({ SOsubmission_date: at(-25), SOstatus: "Delivered", SOvalidity_days: 7, Supplier_id: id("atlas"), Company_material_request_id: awardedCmr!.id })
      .returning({ id: supplierOffer.SO_ID });
    await tx.insert(offerContainsMaterial).values({ Supplier_offer_id: awardedOffer!.id, Material_code: "ST-016", Qty: "28.000", Unit_Price: "40500.00" });

    const [cmr] = await tx
      .insert(companyMaterialRequest)
      .values({ CMRissue_date: isoDay(-3), CMRclosing_date: isoDay(10), CMR_status: "Open", Admin_id: admin.id, Warehouse_id: central!.id })
      .returning({ id: companyMaterialRequest.CMR_ID });
    await tx.insert(companyRequestContainsMaterial).values({ Company_material_request_id: cmr!.id, Material_code: "ST-016", Target_unit_price: "41500.00" });

    const [offer] = await tx
      .insert(supplierOffer)
      .values({ SOsubmission_date: at(-2), SOstatus: "Submitted", SOvalidity_days: 7, Supplier_id: id("atlas"), Company_material_request_id: cmr!.id })
      .returning({ id: supplierOffer.SO_ID });
    await tx.insert(offerContainsMaterial).values({ Supplier_offer_id: offer!.id, Material_code: "ST-016", Qty: "20.000", Unit_Price: "41200.00" });

    // Supplier payments: Admin_id is the administrator who recorded them; the supplier verifies them.
    // They belong to the awarded offer and, like ADM-014, are never linked to a project.
    await tx.insert(payment).values([
      { PAY_ref: "PAY-SUP-084", PAYamount: "822000.00", PAYdate: at(-1), PAYstatus: "Pending", PAYvalidation_link: "https://files.wasla.example/receipts/PAY-SUP-084.pdf", Supplier_offer_id: awardedOffer!.id, Admin_id: admin.id, Verification_date: null },
      { PAY_ref: "PAY-SUP-073", PAYamount: "310000.00", PAYdate: at(-15), PAYstatus: "Verified", PAYvalidation_link: null, Supplier_offer_id: awardedOffer!.id, Admin_id: admin.id, Verification_date: at(-14) },
    ]);

    await tx.insert(complaint).values([
      { COMsubject: "Loading dock access delay", COMbody: "Deliveries waited 45 minutes at the Zone B4 gate.", COMsent_date: at(-2), COMstatus: "Open", Comp_User_ID: id("delta") },
      { COMsubject: "Quotation tax invoice formatting", COMbody: "Tax registration display needed correcting.", COMsent_date: at(-10), COMstatus: "Resolved", Comp_User_ID: id("atlas") },
    ]);

    await tx.insert(message).values([
      { Msubject: "Podium pour sequence", Mbody: "Please confirm the steel transfer before we book the podium concrete pour.", Msent_time: at(0, 9), Sender_ID: id("omar"), Recipient_ID: admin.id },
      { Msubject: "Podium pour sequence", Mbody: "Confirmed — the transfer leaves the central warehouse tomorrow.", Msent_time: at(0, 11), Sender_ID: admin.id, Recipient_ID: id("omar") },
      { Msubject: "Steel offer submitted", Mbody: "Our offer for the open steel request is submitted, valid for 7 days.", Msent_time: at(-1), Sender_ID: id("atlas"), Recipient_ID: admin.id },
    ]);
  });

  console.info(`Seeded ${people.length} accounts and sample projects, inspections, inventory, requests, payments, complaints and messages.`);
}

main()
  .catch((error: unknown) => {
    console.error("Seed execution failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
