// WASLA Complete PostgreSQL Schema for Drizzle ORM (converted from authoritative schema.txt)
// Source parity: 29 business tables, 151 columns, 29 PKs, 7 composite PKs, 46 FKs,
// 25 CHECKs, 1 non-PK UNIQUE, 13 identities, 4 defaults.
//
// Scope: Schema conversion only (empty target PostgreSQL database). No existing SQL Server record transfer.
// The committed migration (drizzle/0000_initial_wasla.sql) is the DDL source of truth; this file mirrors it
// exactly, including every constraint name, and `npm run verify:schema` proves the three stay in parity.
//
// Unresolved owner decisions documented without invention:
// - BD-11 (timestamp/timezone convention): 9 timestamp(0) columns + Ucreation_date default
//   (clock_timestamp()::timestamp(0) is provisional until session timezone UTC vs Africa/Cairo is approved).
// - BD-12 (collation/string equality): Uemail (UNIQUE), MAT_code (+ 6 Material_code FKs), and PAY_ref
//   (+ PaymentProject.PAY_ref) rely on PostgreSQL equality/collation proof against SQL_Latin1_General_CP1_CI_AS.
//
// Column types: NUMERIC columns map to `string` (exact decimal, no float rounding); DATE columns map to
// `string` (YYYY-MM-DD, no timezone shift); TIMESTAMP(0) columns map to `Date`.

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  integer,
  numeric,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const dbo = pgSchema("dbo");

const identity = { startWith: 1, increment: 1 } as const;

/** Every WASLA FK is ON DELETE NO ACTION ON UPDATE NO ACTION, exactly as in schema.txt. */
function fk(name: string, columns: [AnyPgColumn, ...AnyPgColumn[]], foreignColumns: [AnyPgColumn, ...AnyPgColumn[]]) {
  return foreignKey({ name, columns, foreignColumns }).onDelete("no action").onUpdate("no action");
}

// 1. UserAccount
export const userAccount = dbo.table(
  "UserAccount",
  {
    User_ID: integer("User_ID").notNull().generatedAlwaysAsIdentity(identity),
    Uname: varchar("Uname", { length: 150 }).notNull(),
    Uphone_number: varchar("Uphone_number", { length: 20 }),
    Upassword: varchar("Upassword", { length: 255 }).notNull(),
    Uemail: varchar("Uemail", { length: 254 }).notNull(), // BD-12
    Ucreation_date: timestamp("Ucreation_date", { precision: 0, mode: "date" })
      .notNull()
      .default(sql`(clock_timestamp()::timestamp(0))`), // BD-11
    Uacc_status: varchar("Uacc_status", { length: 30 }).notNull().default("Pending"),
  },
  (t) => [
    primaryKey({ name: "PK_UserAccount", columns: [t.User_ID] }),
    unique("UQ_UserAccount_Email").on(t.Uemail),
  ],
);

// 2. Administrator
export const administrator = dbo.table(
  "Administrator",
  {
    User_ID: integer("User_ID").notNull(),
    Atitle: varchar("Atitle", { length: 100 }).notNull(),
    Adepartment: varchar("Adepartment", { length: 100 }).notNull(),
    Asalary: numeric("Asalary", { precision: 18, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_Administrator", columns: [t.User_ID] }),
    fk("FK_Administrator_UserAccount", [t.User_ID], [userAccount.User_ID]),
    check("CK_Administrator_Salary", sql`"Asalary" >= 0`),
  ],
);

// 3. Engineer
export const engineer = dbo.table(
  "Engineer",
  {
    User_ID: integer("User_ID").notNull(),
    ENGspecialization: varchar("ENGspecialization", { length: 150 }).notNull(),
    ENGyear_of_exp: integer("ENGyear_of_exp").notNull(),
    ENGsalary: numeric("ENGsalary", { precision: 18, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_Engineer", columns: [t.User_ID] }),
    fk("FK_Engineer_UserAccount", [t.User_ID], [userAccount.User_ID]),
    check("CK_Engineer_Experience", sql`"ENGyear_of_exp" >= 0`),
    check("CK_Engineer_Salary", sql`"ENGsalary" >= 0`),
  ],
);

// 4. Client
export const client = dbo.table(
  "Client",
  {
    User_ID: integer("User_ID").notNull(),
    Caddress: varchar("Caddress", { length: 500 }).notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_Client", columns: [t.User_ID] }),
    fk("FK_Client_UserAccount", [t.User_ID], [userAccount.User_ID]),
  ],
);

// 5. Supplier
export const supplier = dbo.table(
  "Supplier",
  {
    User_ID: integer("User_ID").notNull(),
    Stax_reg_no: varchar("Stax_reg_no", { length: 50 }).notNull(),
    Srating: numeric("Srating", { precision: 3, scale: 2 }),
    Saddress: varchar("Saddress", { length: 500 }).notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_Supplier", columns: [t.User_ID] }),
    fk("FK_Supplier_UserAccount", [t.User_ID], [userAccount.User_ID]),
    check("CK_Supplier_Rating", sql`"Srating" IS NULL OR "Srating" BETWEEN 0 AND 5`),
  ],
);

// 6. Worker (FK_Worker_ProjectTask is added after ProjectTask creation in the migration, matching schema.txt)
export const worker = dbo.table(
  "Worker",
  {
    User_ID: integer("User_ID").notNull(),
    Wsalary: numeric("Wsalary", { precision: 18, scale: 2 }).notNull(),
    Wskills: text("Wskills"),
    Wavailability: boolean("Wavailability").notNull().default(true),
    Task_ID: integer("Task_ID"),
    Assignment_date: date("Assignment_date", { mode: "string" }),
  },
  (t) => [
    primaryKey({ name: "PK_Worker", columns: [t.User_ID] }),
    fk("FK_Worker_UserAccount", [t.User_ID], [userAccount.User_ID]),
    fk("FK_Worker_ProjectTask", [t.Task_ID], [projectTask.PT_ID]),
    check("CK_Worker_Salary", sql`"Wsalary" >= 0`),
  ],
);

// 7. Warehouse
export const warehouse = dbo.table(
  "Warehouse",
  {
    WAR_ID: integer("WAR_ID").notNull().generatedAlwaysAsIdentity(identity),
    WARname: varchar("WARname", { length: 150 }).notNull(),
    WARaddress: varchar("WARaddress", { length: 500 }).notNull(),
    WARcapacity: numeric("WARcapacity", { precision: 18, scale: 3 }).notNull(),
    WARphone: varchar("WARphone", { length: 20 }),
  },
  (t) => [
    primaryKey({ name: "PK_Warehouse", columns: [t.WAR_ID] }),
    check("CK_Warehouse_Capacity", sql`"WARcapacity" >= 0`),
  ],
);

// 8. Material
export const material = dbo.table(
  "Material",
  {
    MAT_code: varchar("MAT_code", { length: 50 }).notNull(), // BD-12
    MATname: varchar("MATname", { length: 200 }).notNull(),
    MATunit_of_measure: varchar("MATunit_of_measure", { length: 50 }).notNull(),
  },
  (t) => [primaryKey({ name: "PK_Material", columns: [t.MAT_code] })],
);

// 9. WorkRequest
export const workRequest = dbo.table(
  "WorkRequest",
  {
    WR_ID: integer("WR_ID").notNull().generatedAlwaysAsIdentity(identity),
    WRtitle: varchar("WRtitle", { length: 200 }).notNull(),
    WRdescription: text("WRdescription").notNull(),
    WRsite_address: varchar("WRsite_address", { length: 500 }).notNull(),
    WRsubmission_date: timestamp("WRsubmission_date", { precision: 0, mode: "date" }).notNull(), // BD-11
    WRstatus: varchar("WRstatus", { length: 50 }).notNull(),
    Client_id: integer("Client_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_WorkRequest", columns: [t.WR_ID] }),
    fk("FK_WorkRequest_Client", [t.Client_id], [client.User_ID]),
  ],
);

// 10. ClientQuotation
export const clientQuotation = dbo.table(
  "ClientQuotation",
  {
    CQ_ID: integer("CQ_ID").notNull().generatedAlwaysAsIdentity(identity),
    CQissue_date: date("CQissue_date", { mode: "string" }).notNull(),
    CQvalid_until_date: date("CQvalid_until_date", { mode: "string" }).notNull(),
    CQproposed_total_amount: numeric("CQproposed_total_amount", { precision: 18, scale: 2 }).notNull(),
    QCsummary: text("QCsummary"),
    QCdecision_status: varchar("QCdecision_status", { length: 50 }).notNull(),
    Admin_id: integer("Admin_id").notNull(),
    Work_request_id: integer("Work_request_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_ClientQuotation", columns: [t.CQ_ID] }),
    fk("FK_ClientQuotation_Administrator", [t.Admin_id], [administrator.User_ID]),
    fk("FK_ClientQuotation_WorkRequest", [t.Work_request_id], [workRequest.WR_ID]),
    check("CK_ClientQuotation_Amount", sql`"CQproposed_total_amount" >= 0`),
    check("CK_ClientQuotation_Validity", sql`"CQvalid_until_date" >= "CQissue_date"`),
  ],
);

// 11. CompanyMaterialRequest
export const companyMaterialRequest = dbo.table(
  "CompanyMaterialRequest",
  {
    CMR_ID: integer("CMR_ID").notNull().generatedAlwaysAsIdentity(identity),
    CMRclosing_date: date("CMRclosing_date", { mode: "string" }),
    CMRissue_date: date("CMRissue_date", { mode: "string" }).notNull(),
    CMR_status: varchar("CMR_status", { length: 50 }).notNull(),
    Admin_id: integer("Admin_id").notNull(),
    Warehouse_id: integer("Warehouse_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_CompanyMaterialRequest", columns: [t.CMR_ID] }),
    fk("FK_CMR_Administrator", [t.Admin_id], [administrator.User_ID]),
    fk("FK_CMR_Warehouse", [t.Warehouse_id], [warehouse.WAR_ID]),
    check("CK_CMR_Dates", sql`"CMRclosing_date" IS NULL OR "CMRclosing_date" >= "CMRissue_date"`),
  ],
);

// 12. Project
export const project = dbo.table(
  "Project",
  {
    P_ID: integer("P_ID").notNull().generatedAlwaysAsIdentity(identity),
    Pname: varchar("Pname", { length: 200 }).notNull(),
    Plocation: varchar("Plocation", { length: 500 }).notNull(),
    Papproved_budget: numeric("Papproved_budget", { precision: 18, scale: 2 }).notNull(),
    Pstatus: varchar("Pstatus", { length: 50 }).notNull(),
    Pcompletion_percent: numeric("Pcompletion_percent", { precision: 5, scale: 2 }).notNull().default("0"),
    Pactual_end_date: date("Pactual_end_date", { mode: "string" }),
    Ptarget_date: date("Ptarget_date", { mode: "string" }).notNull(),
    Pstart_date: date("Pstart_date", { mode: "string" }).notNull(),
    Leader_eng_id: integer("Leader_eng_id").notNull(),
    Assignment_date: date("Assignment_date", { mode: "string" }).notNull(),
    Client_quotation_id: integer("Client_quotation_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_Project", columns: [t.P_ID] }),
    fk("FK_Project_Engineer", [t.Leader_eng_id], [engineer.User_ID]),
    fk("FK_Project_ClientQuotation", [t.Client_quotation_id], [clientQuotation.CQ_ID]),
    check("CK_Project_Budget", sql`"Papproved_budget" >= 0`),
    check("CK_Project_Completion", sql`"Pcompletion_percent" BETWEEN 0 AND 100`),
    check(
      "CK_Project_Dates",
      sql`"Ptarget_date" >= "Pstart_date" AND ("Pactual_end_date" IS NULL OR "Pactual_end_date" >= "Pstart_date")`,
    ),
  ],
);

// 13. ProjectTask
export const projectTask = dbo.table(
  "ProjectTask",
  {
    PT_ID: integer("PT_ID").notNull().generatedAlwaysAsIdentity(identity),
    PTname: varchar("PTname", { length: 200 }).notNull(),
    PTdescription: text("PTdescription"),
    PTstart_date: date("PTstart_date", { mode: "string" }).notNull(),
    PTdeadline_date: date("PTdeadline_date", { mode: "string" }).notNull(),
    PTtask_status: varchar("PTtask_status", { length: 50 }).notNull(),
    Supervisor_eng_id: integer("Supervisor_eng_id").notNull(),
    Project_ID: integer("Project_ID").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_ProjectTask", columns: [t.PT_ID] }),
    fk("FK_ProjectTask_Engineer", [t.Supervisor_eng_id], [engineer.User_ID]),
    fk("FK_ProjectTask_Project", [t.Project_ID], [project.P_ID]),
    check("CK_ProjectTask_Dates", sql`"PTdeadline_date" >= "PTstart_date"`),
  ],
);

// 14. SiteInspection
export const siteInspection = dbo.table(
  "SiteInspection",
  {
    SI_ID: integer("SI_ID").notNull().generatedAlwaysAsIdentity(identity),
    SIdate: timestamp("SIdate", { precision: 0, mode: "date" }).notNull(), // BD-11
    SIdescription: text("SIdescription").notNull(),
    SInotes: text("SInotes"),
    SIestimated_cost: numeric("SIestimated_cost", { precision: 18, scale: 2 }), // NULL until an administrator confirms a booking (migration 0005)
    SIstatus: varchar("SIstatus", { length: 50 }).notNull(),
    // A client-booked inspection has no engineer, assignment date or project until an administrator
    // confirms it (migration 0005_client_inspection_booking).
    Cond_Engineer_ID: integer("Cond_Engineer_ID"),
    Assignment_date: date("Assignment_date", { mode: "string" }),
    P_ID: integer("P_ID"),
  },
  (t) => [
    primaryKey({ name: "PK_SiteInspection", columns: [t.SI_ID] }),
    fk("FK_SiteInspection_Engineer", [t.Cond_Engineer_ID], [engineer.User_ID]),
    fk("FK_SiteInspection_Project", [t.P_ID], [project.P_ID]),
    check("CK_SiteInspection_Cost", sql`"SIestimated_cost" >= 0`),
  ],
);

// 15. Message
export const message = dbo.table(
  "Message",
  {
    M_ID: integer("M_ID").notNull().generatedAlwaysAsIdentity(identity),
    Mbody: text("Mbody").notNull(),
    Msubject: varchar("Msubject", { length: 255 }).notNull(),
    Msent_time: timestamp("Msent_time", { precision: 0, mode: "date" }).notNull(), // BD-11
    Sender_ID: integer("Sender_ID").notNull(),
    Recipient_ID: integer("Recipient_ID").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_Message", columns: [t.M_ID] }),
    fk("FK_Message_Sender", [t.Sender_ID], [userAccount.User_ID]),
    fk("FK_Message_Recipient", [t.Recipient_ID], [userAccount.User_ID]),
  ],
);

// 16. Complaint
export const complaint = dbo.table(
  "Complaint",
  {
    COM_ID: integer("COM_ID").notNull().generatedAlwaysAsIdentity(identity),
    COMbody: text("COMbody").notNull(),
    COMsubject: varchar("COMsubject", { length: 255 }).notNull(),
    COMsent_date: timestamp("COMsent_date", { precision: 0, mode: "date" }).notNull(), // BD-11
    COMstatus: varchar("COMstatus", { length: 50 }).notNull(),
    Comp_User_ID: integer("Comp_User_ID").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_Complaint", columns: [t.COM_ID] }),
    fk("FK_Complaint_UserAccount", [t.Comp_User_ID], [userAccount.User_ID]),
  ],
);

// 17. MaterialTransfer
export const materialTransfer = dbo.table(
  "MaterialTransfer",
  {
    MT_ID: integer("MT_ID").notNull().generatedAlwaysAsIdentity(identity),
    MTdate: timestamp("MTdate", { precision: 0, mode: "date" }).notNull(), // BD-11
    MTstatus: varchar("MTstatus", { length: 50 }).notNull(),
    MTtype: varchar("MTtype", { length: 50 }).notNull(),
    Admin_id: integer("Admin_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_MaterialTransfer", columns: [t.MT_ID] }),
    fk("FK_MaterialTransfer_Administrator", [t.Admin_id], [administrator.User_ID]),
  ],
);

// 18. SupplierOffer
export const supplierOffer = dbo.table(
  "SupplierOffer",
  {
    SO_ID: integer("SO_ID").notNull().generatedAlwaysAsIdentity(identity),
    SOsubmission_date: timestamp("SOsubmission_date", { precision: 0, mode: "date" }).notNull(), // BD-11
    SOstatus: varchar("SOstatus", { length: 50 }).notNull(),
    SOvalidity_days: integer("SOvalidity_days").notNull(),
    Supplier_id: integer("Supplier_id").notNull(),
    Company_material_request_id: integer("Company_material_request_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_SupplierOffer", columns: [t.SO_ID] }),
    fk("FK_SupplierOffer_Supplier", [t.Supplier_id], [supplier.User_ID]),
    fk("FK_SupplierOffer_CMR", [t.Company_material_request_id], [companyMaterialRequest.CMR_ID]),
    check("CK_SupplierOffer_Validity", sql`"SOvalidity_days" >= 0`),
  ],
);

// 19. Payment (Admin_id strictly means Verified By Admin; BD-01 applies to pre-verification creation)
export const payment = dbo.table(
  "Payment",
  {
    PAY_ref: varchar("PAY_ref", { length: 100 }).notNull(), // BD-12
    PAYamount: numeric("PAYamount", { precision: 18, scale: 2 }).notNull(),
    PAYdate: timestamp("PAYdate", { precision: 0, mode: "date" }).notNull(), // BD-11
    PAYstatus: varchar("PAYstatus", { length: 50 }).notNull(),
    PAYvalidation_link: varchar("PAYvalidation_link", { length: 2048 }),
    // NULL for a client payment, which is tied to its project through PaymentProject (migration 0002).
    Supplier_offer_id: integer("Supplier_offer_id"),
    // Supplier payment: the administrator who recorded it. Client payment: NULL until an
    // administrator verifies or rejects it, then that administrator (migration 0003).
    Admin_id: integer("Admin_id"),
    Verification_date: timestamp("Verification_date", { precision: 0, mode: "date" }), // BD-11
  },
  (t) => [
    primaryKey({ name: "PK_Payment", columns: [t.PAY_ref] }),
    fk("FK_Payment_SupplierOffer", [t.Supplier_offer_id], [supplierOffer.SO_ID]),
    fk("FK_Payment_Administrator", [t.Admin_id], [administrator.User_ID]),
    check("CK_Payment_Amount", sql`"PAYamount" >= 0`),
  ],
);

// 20. ProjectMaterialRequest (strictly independent of MaterialTransfer)
export const projectMaterialRequest = dbo.table(
  "ProjectMaterialRequest",
  {
    PMR_ID: integer("PMR_ID").notNull().generatedAlwaysAsIdentity(identity),
    PMRstatus: varchar("PMRstatus", { length: 50 }).notNull(),
    PMRpriority: varchar("PMRpriority", { length: 30 }).notNull(),
    PMRdate: date("PMRdate", { mode: "string" }).notNull(),
    PMRnotes: text("PMRnotes"),
    PMRneeded_by_date: date("PMRneeded_by_date", { mode: "string" }).notNull(),
    Project_ID: integer("Project_ID").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_ProjectMaterialRequest", columns: [t.PMR_ID] }),
    fk("FK_PMR_Project", [t.Project_ID], [project.P_ID]),
    check("CK_PMR_Dates", sql`"PMRneeded_by_date" >= "PMRdate"`),
  ],
);

// 21. WorkRequestSiteInspection
export const workRequestSiteInspection = dbo.table(
  "WorkRequestSiteInspection",
  {
    SI_ID: integer("SI_ID").notNull(),
    WR_ID: integer("WR_ID").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_WorkRequestSiteInspection", columns: [t.SI_ID, t.WR_ID] }),
    fk("FK_WRSI_SiteInspection", [t.SI_ID], [siteInspection.SI_ID]),
    fk("FK_WRSI_WorkRequest", [t.WR_ID], [workRequest.WR_ID]),
  ],
);

// 22. OfferContainsMaterial
export const offerContainsMaterial = dbo.table(
  "OfferContainsMaterial",
  {
    Supplier_offer_id: integer("Supplier_offer_id").notNull(),
    Material_code: varchar("Material_code", { length: 50 }).notNull(), // BD-12
    Qty: numeric("Qty", { precision: 18, scale: 3 }).notNull(),
    Unit_Price: numeric("Unit_Price", { precision: 18, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_OfferContainsMaterial", columns: [t.Supplier_offer_id, t.Material_code] }),
    fk("FK_OCM_SupplierOffer", [t.Supplier_offer_id], [supplierOffer.SO_ID]),
    fk("FK_OCM_Material", [t.Material_code], [material.MAT_code]),
    check("CK_OCM_Qty", sql`"Qty" > 0`),
    check("CK_OCM_UnitPrice", sql`"Unit_Price" >= 0`),
  ],
);

// 23. CompanyRequestContainsMaterial
export const companyRequestContainsMaterial = dbo.table(
  "CompanyRequestContainsMaterial",
  {
    Company_material_request_id: integer("Company_material_request_id").notNull(),
    Material_code: varchar("Material_code", { length: 50 }).notNull(), // BD-12
    Target_unit_price: numeric("Target_unit_price", { precision: 18, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({
      name: "PK_CompanyRequestContainsMaterial",
      columns: [t.Company_material_request_id, t.Material_code],
    }),
    fk("FK_CRCM_CMR", [t.Company_material_request_id], [companyMaterialRequest.CMR_ID]),
    fk("FK_CRCM_Material", [t.Material_code], [material.MAT_code]),
    check("CK_CRCM_TargetPrice", sql`"Target_unit_price" >= 0`),
  ],
);

// 24. PaymentProject
export const paymentProject = dbo.table(
  "PaymentProject",
  {
    PAY_ref: varchar("PAY_ref", { length: 100 }).notNull(), // BD-12
    Project_ID: integer("Project_ID").notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_PaymentProject", columns: [t.PAY_ref] }),
    fk("FK_PaymentProject_Payment", [t.PAY_ref], [payment.PAY_ref]),
    fk("FK_PaymentProject_Project", [t.Project_ID], [project.P_ID]),
  ],
);

// 25. ProjectMaterialRequestsMaterial
export const projectMaterialRequestsMaterial = dbo.table(
  "ProjectMaterialRequestsMaterial",
  {
    Project_material_request_id: integer("Project_material_request_id").notNull(),
    Material_code: varchar("Material_code", { length: 50 }).notNull(), // BD-12
    Quantity: numeric("Quantity", { precision: 18, scale: 3 }).notNull(),
  },
  (t) => [
    primaryKey({
      name: "PK_ProjectMaterialRequestsMaterial",
      columns: [t.Project_material_request_id, t.Material_code],
    }),
    fk("FK_PMRM_ProjectMaterialRequest", [t.Project_material_request_id], [projectMaterialRequest.PMR_ID]),
    fk("FK_PMRM_Material", [t.Material_code], [material.MAT_code]),
    check("CK_PMRM_Quantity", sql`"Quantity" > 0`),
  ],
);

// 26. WarehouseMaterial
export const warehouseMaterial = dbo.table(
  "WarehouseMaterial",
  {
    Warehouse_id: integer("Warehouse_id").notNull(),
    Material_code: varchar("Material_code", { length: 50 }).notNull(), // BD-12
    Available_Quantity: numeric("Available_Quantity", { precision: 18, scale: 3 }).notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_WarehouseMaterial", columns: [t.Warehouse_id, t.Material_code] }),
    fk("FK_WM_Warehouse", [t.Warehouse_id], [warehouse.WAR_ID]),
    fk("FK_WM_Material", [t.Material_code], [material.MAT_code]),
    check("CK_WM_Quantity", sql`"Available_Quantity" >= 0`),
  ],
);

// 27. TransferringDetails
export const transferringDetails = dbo.table(
  "TransferringDetails",
  {
    Material_transfer_ID: integer("Material_transfer_ID").notNull(),
    Source_project: integer("Source_project"),
    Destination_project: integer("Destination_project"),
    Involved_warehouse_id: integer("Involved_warehouse_id"),
  },
  (t) => [
    primaryKey({ name: "PK_TransferringDetails", columns: [t.Material_transfer_ID] }),
    fk("FK_TD_MaterialTransfer", [t.Material_transfer_ID], [materialTransfer.MT_ID]),
    fk("FK_TD_SourceProject", [t.Source_project], [project.P_ID]),
    fk("FK_TD_DestinationProject", [t.Destination_project], [project.P_ID]),
    fk("FK_TD_Warehouse", [t.Involved_warehouse_id], [warehouse.WAR_ID]),
  ],
);

// 28. TransferredMaterials
export const transferredMaterials = dbo.table(
  "TransferredMaterials",
  {
    Material_transfer_ID: integer("Material_transfer_ID").notNull(),
    Material_code: varchar("Material_code", { length: 50 }).notNull(), // BD-12
    Quantity: numeric("Quantity", { precision: 18, scale: 3 }).notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_TransferredMaterials", columns: [t.Material_transfer_ID, t.Material_code] }),
    fk("FK_TM_MaterialTransfer", [t.Material_transfer_ID], [materialTransfer.MT_ID]),
    fk("FK_TM_Material", [t.Material_code], [material.MAT_code]),
    check("CK_TM_Quantity", sql`"Quantity" > 0`),
  ],
);

// 29. ProjectStock
export const projectStock = dbo.table(
  "ProjectStock",
  {
    Project_ID: integer("Project_ID").notNull(),
    Material_code: varchar("Material_code", { length: 50 }).notNull(), // BD-12
    Allocated_Quantity: numeric("Allocated_Quantity", { precision: 18, scale: 3 }).notNull(),
    Consumed_Quantity: numeric("Consumed_Quantity", { precision: 18, scale: 3 }).notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_ProjectStock", columns: [t.Project_ID, t.Material_code] }),
    fk("FK_PS_Project", [t.Project_ID], [project.P_ID]),
    fk("FK_PS_Material", [t.Material_code], [material.MAT_code]),
    check("CK_PS_AllocatedQuantity", sql`"Allocated_Quantity" >= 0`),
    check("CK_PS_ConsumedQuantity", sql`"Consumed_Quantity" >= 0`),
  ],
);
