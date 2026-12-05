-- =============================================================================
-- WASLA PostgreSQL 17 Initial Schema Migration (Drizzle migration 0000; snapshot in meta/)
-- Converted strictly from authoritative SQL Server DDL: schema.txt
-- Scope: Empty-database schema creation ONLY (no ETL or SQL Server record transfer).
--
-- Parity totals:
--   29 business tables (in dbo schema)
--   151 columns
--   29 primary keys (including 7 ordered composite primary keys)
--   1 additional UNIQUE constraint (UQ_UserAccount_Email)
--   46 foreign keys (ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE)
--   25 named CHECK constraints
--   13 identity columns (GENERATED ALWAYS AS IDENTITY START WITH 1 INCREMENT BY 1)
--   4 column defaults
--
-- Provisional items awaiting owner confirmation before production freeze:
--   - BD-11 (Timestamp/timezone convention): TIMESTAMP(0) WITHOUT TIME ZONE on
--     UserAccount.Ucreation_date (provisional default clock_timestamp()::timestamp(0)),
--     WorkRequest.WRsubmission_date, SiteInspection.SIdate, Message.Msent_time,
--     Complaint.COMsent_date, MaterialTransfer.MTdate, SupplierOffer.SOsubmission_date,
--     Payment.PAYdate, Payment.Verification_date.
--   - BD-12 (Collation / string equality): UserAccount.Uemail (UQ_UserAccount_Email),
--     Material.MAT_code (+ 6 Material_code FKs), and Payment.PAY_ref (+ PaymentProject.PAY_ref).
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS "dbo";

-- 1. UserAccount
CREATE TABLE "dbo"."UserAccount" (
    "User_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "Uname" VARCHAR(150) NOT NULL,
    "Uphone_number" VARCHAR(20),
    "Upassword" VARCHAR(255) NOT NULL,
    "Uemail" VARCHAR(254) NOT NULL, -- BD-12: verify equality/collation semantics vs SQL_Latin1_General_CP1_CI_AS
    "Ucreation_date" TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL DEFAULT (clock_timestamp()::timestamp(0)), -- BD-11: session timezone pending confirmation
    "Uacc_status" VARCHAR(30) NOT NULL DEFAULT 'Pending',

    CONSTRAINT "PK_UserAccount" PRIMARY KEY ("User_ID"),
    CONSTRAINT "UQ_UserAccount_Email" UNIQUE ("Uemail")
);

-- 2. Administrator
CREATE TABLE "dbo"."Administrator" (
    "User_ID" INTEGER NOT NULL,
    "Atitle" VARCHAR(100) NOT NULL,
    "Adepartment" VARCHAR(100) NOT NULL,
    "Asalary" NUMERIC(18, 2) NOT NULL,

    CONSTRAINT "PK_Administrator" PRIMARY KEY ("User_ID"),
    CONSTRAINT "FK_Administrator_UserAccount" FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_Administrator_Salary" CHECK ("Asalary" >= 0)
);

-- 3. Engineer
CREATE TABLE "dbo"."Engineer" (
    "User_ID" INTEGER NOT NULL,
    "ENGspecialization" VARCHAR(150) NOT NULL,
    "ENGyear_of_exp" INTEGER NOT NULL,
    "ENGsalary" NUMERIC(18, 2) NOT NULL,

    CONSTRAINT "PK_Engineer" PRIMARY KEY ("User_ID"),
    CONSTRAINT "FK_Engineer_UserAccount" FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_Engineer_Experience" CHECK ("ENGyear_of_exp" >= 0),
    CONSTRAINT "CK_Engineer_Salary" CHECK ("ENGsalary" >= 0)
);

-- 4. Client
CREATE TABLE "dbo"."Client" (
    "User_ID" INTEGER NOT NULL,
    "Caddress" VARCHAR(500) NOT NULL,

    CONSTRAINT "PK_Client" PRIMARY KEY ("User_ID"),
    CONSTRAINT "FK_Client_UserAccount" FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
);

-- 5. Supplier
CREATE TABLE "dbo"."Supplier" (
    "User_ID" INTEGER NOT NULL,
    "Stax_reg_no" VARCHAR(50) NOT NULL,
    "Srating" NUMERIC(3, 2),
    "Saddress" VARCHAR(500) NOT NULL,

    CONSTRAINT "PK_Supplier" PRIMARY KEY ("User_ID"),
    CONSTRAINT "FK_Supplier_UserAccount" FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_Supplier_Rating" CHECK ("Srating" IS NULL OR "Srating" BETWEEN 0 AND 5)
);

-- 6. Worker (FK_Worker_ProjectTask added after ProjectTask creation to match schema.txt)
CREATE TABLE "dbo"."Worker" (
    "User_ID" INTEGER NOT NULL,
    "Wsalary" NUMERIC(18, 2) NOT NULL,
    "Wskills" TEXT,
    "Wavailability" BOOLEAN NOT NULL DEFAULT TRUE,
    "Task_ID" INTEGER,
    "Assignment_date" DATE,

    CONSTRAINT "PK_Worker" PRIMARY KEY ("User_ID"),
    CONSTRAINT "FK_Worker_UserAccount" FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_Worker_Salary" CHECK ("Wsalary" >= 0)
);

-- 7. Warehouse
CREATE TABLE "dbo"."Warehouse" (
    "WAR_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "WARname" VARCHAR(150) NOT NULL,
    "WARaddress" VARCHAR(500) NOT NULL,
    "WARcapacity" NUMERIC(18, 3) NOT NULL,
    "WARphone" VARCHAR(20),

    CONSTRAINT "PK_Warehouse" PRIMARY KEY ("WAR_ID"),
    CONSTRAINT "CK_Warehouse_Capacity" CHECK ("WARcapacity" >= 0)
);

-- 8. Material
CREATE TABLE "dbo"."Material" (
    "MAT_code" VARCHAR(50) NOT NULL, -- BD-12: verify equality/collation semantics across Material_code FKs
    "MATname" VARCHAR(200) NOT NULL,
    "MATunit_of_measure" VARCHAR(50) NOT NULL,

    CONSTRAINT "PK_Material" PRIMARY KEY ("MAT_code")
);

-- 9. WorkRequest
CREATE TABLE "dbo"."WorkRequest" (
    "WR_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "WRtitle" VARCHAR(200) NOT NULL,
    "WRdescription" TEXT NOT NULL,
    "WRsite_address" VARCHAR(500) NOT NULL,
    "WRsubmission_date" TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, -- BD-11
    "WRstatus" VARCHAR(50) NOT NULL,
    "Client_id" INTEGER NOT NULL,

    CONSTRAINT "PK_WorkRequest" PRIMARY KEY ("WR_ID"),
    CONSTRAINT "FK_WorkRequest_Client" FOREIGN KEY ("Client_id") REFERENCES "dbo"."Client"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
);

-- 10. ClientQuotation
CREATE TABLE "dbo"."ClientQuotation" (
    "CQ_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "CQissue_date" DATE NOT NULL,
    "CQvalid_until_date" DATE NOT NULL,
    "CQproposed_total_amount" NUMERIC(18, 2) NOT NULL,
    "QCsummary" TEXT,
    "QCdecision_status" VARCHAR(50) NOT NULL,
    "Admin_id" INTEGER NOT NULL,
    "Work_request_id" INTEGER NOT NULL,

    CONSTRAINT "PK_ClientQuotation" PRIMARY KEY ("CQ_ID"),
    CONSTRAINT "FK_ClientQuotation_Administrator" FOREIGN KEY ("Admin_id") REFERENCES "dbo"."Administrator"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_ClientQuotation_WorkRequest" FOREIGN KEY ("Work_request_id") REFERENCES "dbo"."WorkRequest"("WR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_ClientQuotation_Amount" CHECK ("CQproposed_total_amount" >= 0),
    CONSTRAINT "CK_ClientQuotation_Validity" CHECK ("CQvalid_until_date" >= "CQissue_date")
);

-- 11. CompanyMaterialRequest
CREATE TABLE "dbo"."CompanyMaterialRequest" (
    "CMR_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "CMRclosing_date" DATE,
    "CMRissue_date" DATE NOT NULL,
    "CMR_status" VARCHAR(50) NOT NULL,
    "Admin_id" INTEGER NOT NULL,
    "Warehouse_id" INTEGER NOT NULL,

    CONSTRAINT "PK_CompanyMaterialRequest" PRIMARY KEY ("CMR_ID"),
    CONSTRAINT "FK_CMR_Administrator" FOREIGN KEY ("Admin_id") REFERENCES "dbo"."Administrator"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_CMR_Warehouse" FOREIGN KEY ("Warehouse_id") REFERENCES "dbo"."Warehouse"("WAR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_CMR_Dates" CHECK ("CMRclosing_date" IS NULL OR "CMRclosing_date" >= "CMRissue_date")
);

-- 12. Project
CREATE TABLE "dbo"."Project" (
    "P_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "Pname" VARCHAR(200) NOT NULL,
    "Plocation" VARCHAR(500) NOT NULL,
    "Papproved_budget" NUMERIC(18, 2) NOT NULL,
    "Pstatus" VARCHAR(50) NOT NULL,
    "Pcompletion_percent" NUMERIC(5, 2) NOT NULL DEFAULT 0,
    "Pactual_end_date" DATE,
    "Ptarget_date" DATE NOT NULL,
    "Pstart_date" DATE NOT NULL,
    "Leader_eng_id" INTEGER NOT NULL,
    "Assignment_date" DATE NOT NULL,
    "Client_quotation_id" INTEGER NOT NULL,

    CONSTRAINT "PK_Project" PRIMARY KEY ("P_ID"),
    CONSTRAINT "FK_Project_Engineer" FOREIGN KEY ("Leader_eng_id") REFERENCES "dbo"."Engineer"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_Project_ClientQuotation" FOREIGN KEY ("Client_quotation_id") REFERENCES "dbo"."ClientQuotation"("CQ_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_Project_Budget" CHECK ("Papproved_budget" >= 0),
    CONSTRAINT "CK_Project_Completion" CHECK ("Pcompletion_percent" BETWEEN 0 AND 100),
    CONSTRAINT "CK_Project_Dates" CHECK (
        "Ptarget_date" >= "Pstart_date"
        AND ("Pactual_end_date" IS NULL OR "Pactual_end_date" >= "Pstart_date")
    )
);

-- 13. ProjectTask
CREATE TABLE "dbo"."ProjectTask" (
    "PT_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "PTname" VARCHAR(200) NOT NULL,
    "PTdescription" TEXT,
    "PTstart_date" DATE NOT NULL,
    "PTdeadline_date" DATE NOT NULL,
    "PTtask_status" VARCHAR(50) NOT NULL,
    "Supervisor_eng_id" INTEGER NOT NULL,
    "Project_ID" INTEGER NOT NULL,

    CONSTRAINT "PK_ProjectTask" PRIMARY KEY ("PT_ID"),
    CONSTRAINT "FK_ProjectTask_Engineer" FOREIGN KEY ("Supervisor_eng_id") REFERENCES "dbo"."Engineer"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_ProjectTask_Project" FOREIGN KEY ("Project_ID") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_ProjectTask_Dates" CHECK ("PTdeadline_date" >= "PTstart_date")
);

-- Deferred Worker task FK matching schema.txt:291
ALTER TABLE "dbo"."Worker"
ADD CONSTRAINT "FK_Worker_ProjectTask"
    FOREIGN KEY ("Task_ID") REFERENCES "dbo"."ProjectTask"("PT_ID")
    ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE;

-- 14. SiteInspection
CREATE TABLE "dbo"."SiteInspection" (
    "SI_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "SIdate" TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, -- BD-11
    "SIdescription" TEXT NOT NULL,
    "SInotes" TEXT,
    "SIestimated_cost" NUMERIC(18, 2) NOT NULL,
    "SIstatus" VARCHAR(50) NOT NULL,
    "Cond_Engineer_ID" INTEGER NOT NULL,
    "Assignment_date" DATE NOT NULL,
    "P_ID" INTEGER NOT NULL,

    CONSTRAINT "PK_SiteInspection" PRIMARY KEY ("SI_ID"),
    CONSTRAINT "FK_SiteInspection_Engineer" FOREIGN KEY ("Cond_Engineer_ID") REFERENCES "dbo"."Engineer"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_SiteInspection_Project" FOREIGN KEY ("P_ID") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_SiteInspection_Cost" CHECK ("SIestimated_cost" >= 0)
);

-- 15. Message
CREATE TABLE "dbo"."Message" (
    "M_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "Mbody" TEXT NOT NULL,
    "Msubject" VARCHAR(255) NOT NULL,
    "Msent_time" TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, -- BD-11
    "Sender_ID" INTEGER NOT NULL,
    "Recipient_ID" INTEGER NOT NULL,

    CONSTRAINT "PK_Message" PRIMARY KEY ("M_ID"),
    CONSTRAINT "FK_Message_Sender" FOREIGN KEY ("Sender_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_Message_Recipient" FOREIGN KEY ("Recipient_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
);

-- 16. Complaint
CREATE TABLE "dbo"."Complaint" (
    "COM_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "COMbody" TEXT NOT NULL,
    "COMsubject" VARCHAR(255) NOT NULL,
    "COMsent_date" TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, -- BD-11
    "COMstatus" VARCHAR(50) NOT NULL,
    "Comp_User_ID" INTEGER NOT NULL,

    CONSTRAINT "PK_Complaint" PRIMARY KEY ("COM_ID"),
    CONSTRAINT "FK_Complaint_UserAccount" FOREIGN KEY ("Comp_User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
);

-- 17. MaterialTransfer
CREATE TABLE "dbo"."MaterialTransfer" (
    "MT_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "MTdate" TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, -- BD-11
    "MTstatus" VARCHAR(50) NOT NULL,
    "MTtype" VARCHAR(50) NOT NULL,
    "Admin_id" INTEGER NOT NULL,

    CONSTRAINT "PK_MaterialTransfer" PRIMARY KEY ("MT_ID"),
    CONSTRAINT "FK_MaterialTransfer_Administrator" FOREIGN KEY ("Admin_id") REFERENCES "dbo"."Administrator"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
);

-- 18. SupplierOffer
CREATE TABLE "dbo"."SupplierOffer" (
    "SO_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "SOsubmission_date" TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, -- BD-11
    "SOstatus" VARCHAR(50) NOT NULL,
    "SOvalidity_days" INTEGER NOT NULL,
    "Supplier_id" INTEGER NOT NULL,
    "Company_material_request_id" INTEGER NOT NULL,

    CONSTRAINT "PK_SupplierOffer" PRIMARY KEY ("SO_ID"),
    CONSTRAINT "FK_SupplierOffer_Supplier" FOREIGN KEY ("Supplier_id") REFERENCES "dbo"."Supplier"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_SupplierOffer_CMR" FOREIGN KEY ("Company_material_request_id") REFERENCES "dbo"."CompanyMaterialRequest"("CMR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_SupplierOffer_Validity" CHECK ("SOvalidity_days" >= 0)
);

-- 19. Payment (Admin_id strictly means Verified By Admin; BD-01 applies to pre-verification creation)
CREATE TABLE "dbo"."Payment" (
    "PAY_ref" VARCHAR(100) NOT NULL, -- BD-12: verify equality/collation semantics
    "PAYamount" NUMERIC(18, 2) NOT NULL,
    "PAYdate" TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, -- BD-11
    "PAYstatus" VARCHAR(50) NOT NULL,
    "PAYvalidation_link" VARCHAR(2048),
    "Supplier_offer_id" INTEGER NOT NULL,
    "Admin_id" INTEGER NOT NULL,
    "Verification_date" TIMESTAMP(0) WITHOUT TIME ZONE, -- BD-11

    CONSTRAINT "PK_Payment" PRIMARY KEY ("PAY_ref"),
    CONSTRAINT "FK_Payment_SupplierOffer" FOREIGN KEY ("Supplier_offer_id") REFERENCES "dbo"."SupplierOffer"("SO_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_Payment_Administrator" FOREIGN KEY ("Admin_id") REFERENCES "dbo"."Administrator"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_Payment_Amount" CHECK ("PAYamount" >= 0)
);

-- 20. ProjectMaterialRequest (strictly independent of MaterialTransfer)
CREATE TABLE "dbo"."ProjectMaterialRequest" (
    "PMR_ID" INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) NOT NULL,
    "PMRstatus" VARCHAR(50) NOT NULL,
    "PMRpriority" VARCHAR(30) NOT NULL,
    "PMRdate" DATE NOT NULL,
    "PMRnotes" TEXT,
    "PMRneeded_by_date" DATE NOT NULL,
    "Project_ID" INTEGER NOT NULL,

    CONSTRAINT "PK_ProjectMaterialRequest" PRIMARY KEY ("PMR_ID"),
    CONSTRAINT "FK_PMR_Project" FOREIGN KEY ("Project_ID") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_PMR_Dates" CHECK ("PMRneeded_by_date" >= "PMRdate")
);

-- 21. WorkRequestSiteInspection
CREATE TABLE "dbo"."WorkRequestSiteInspection" (
    "SI_ID" INTEGER NOT NULL,
    "WR_ID" INTEGER NOT NULL,

    CONSTRAINT "PK_WorkRequestSiteInspection" PRIMARY KEY ("SI_ID", "WR_ID"),
    CONSTRAINT "FK_WRSI_SiteInspection" FOREIGN KEY ("SI_ID") REFERENCES "dbo"."SiteInspection"("SI_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_WRSI_WorkRequest" FOREIGN KEY ("WR_ID") REFERENCES "dbo"."WorkRequest"("WR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
);

-- 22. OfferContainsMaterial
CREATE TABLE "dbo"."OfferContainsMaterial" (
    "Supplier_offer_id" INTEGER NOT NULL,
    "Material_code" VARCHAR(50) NOT NULL, -- BD-12
    "Qty" NUMERIC(18, 3) NOT NULL,
    "Unit_Price" NUMERIC(18, 2) NOT NULL,

    CONSTRAINT "PK_OfferContainsMaterial" PRIMARY KEY ("Supplier_offer_id", "Material_code"),
    CONSTRAINT "FK_OCM_SupplierOffer" FOREIGN KEY ("Supplier_offer_id") REFERENCES "dbo"."SupplierOffer"("SO_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_OCM_Material" FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_OCM_Qty" CHECK ("Qty" > 0),
    CONSTRAINT "CK_OCM_UnitPrice" CHECK ("Unit_Price" >= 0)
);

-- 23. CompanyRequestContainsMaterial
CREATE TABLE "dbo"."CompanyRequestContainsMaterial" (
    "Company_material_request_id" INTEGER NOT NULL,
    "Material_code" VARCHAR(50) NOT NULL, -- BD-12
    "Target_unit_price" NUMERIC(18, 2) NOT NULL,

    CONSTRAINT "PK_CompanyRequestContainsMaterial" PRIMARY KEY ("Company_material_request_id", "Material_code"),
    CONSTRAINT "FK_CRCM_CMR" FOREIGN KEY ("Company_material_request_id") REFERENCES "dbo"."CompanyMaterialRequest"("CMR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_CRCM_Material" FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_CRCM_TargetPrice" CHECK ("Target_unit_price" >= 0)
);

-- 24. PaymentProject
CREATE TABLE "dbo"."PaymentProject" (
    "PAY_ref" VARCHAR(100) NOT NULL, -- BD-12
    "Project_ID" INTEGER NOT NULL,

    CONSTRAINT "PK_PaymentProject" PRIMARY KEY ("PAY_ref"),
    CONSTRAINT "FK_PaymentProject_Payment" FOREIGN KEY ("PAY_ref") REFERENCES "dbo"."Payment"("PAY_ref") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_PaymentProject_Project" FOREIGN KEY ("Project_ID") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
);

-- 25. ProjectMaterialRequestsMaterial
CREATE TABLE "dbo"."ProjectMaterialRequestsMaterial" (
    "Project_material_request_id" INTEGER NOT NULL,
    "Material_code" VARCHAR(50) NOT NULL, -- BD-12
    "Quantity" NUMERIC(18, 3) NOT NULL,

    CONSTRAINT "PK_ProjectMaterialRequestsMaterial" PRIMARY KEY ("Project_material_request_id", "Material_code"),
    CONSTRAINT "FK_PMRM_ProjectMaterialRequest" FOREIGN KEY ("Project_material_request_id") REFERENCES "dbo"."ProjectMaterialRequest"("PMR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_PMRM_Material" FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_PMRM_Quantity" CHECK ("Quantity" > 0)
);

-- 26. WarehouseMaterial
CREATE TABLE "dbo"."WarehouseMaterial" (
    "Warehouse_id" INTEGER NOT NULL,
    "Material_code" VARCHAR(50) NOT NULL, -- BD-12
    "Available_Quantity" NUMERIC(18, 3) NOT NULL,

    CONSTRAINT "PK_WarehouseMaterial" PRIMARY KEY ("Warehouse_id", "Material_code"),
    CONSTRAINT "FK_WM_Warehouse" FOREIGN KEY ("Warehouse_id") REFERENCES "dbo"."Warehouse"("WAR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_WM_Material" FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_WM_Quantity" CHECK ("Available_Quantity" >= 0)
);

-- 27. TransferringDetails
CREATE TABLE "dbo"."TransferringDetails" (
    "Material_transfer_ID" INTEGER NOT NULL,
    "Source_project" INTEGER,
    "Destination_project" INTEGER,
    "Involved_warehouse_id" INTEGER,

    CONSTRAINT "PK_TransferringDetails" PRIMARY KEY ("Material_transfer_ID"),
    CONSTRAINT "FK_TD_MaterialTransfer" FOREIGN KEY ("Material_transfer_ID") REFERENCES "dbo"."MaterialTransfer"("MT_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_TD_SourceProject" FOREIGN KEY ("Source_project") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_TD_DestinationProject" FOREIGN KEY ("Destination_project") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_TD_Warehouse" FOREIGN KEY ("Involved_warehouse_id") REFERENCES "dbo"."Warehouse"("WAR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE
);

-- 28. TransferredMaterials
CREATE TABLE "dbo"."TransferredMaterials" (
    "Material_transfer_ID" INTEGER NOT NULL,
    "Material_code" VARCHAR(50) NOT NULL, -- BD-12
    "Quantity" NUMERIC(18, 3) NOT NULL,

    CONSTRAINT "PK_TransferredMaterials" PRIMARY KEY ("Material_transfer_ID", "Material_code"),
    CONSTRAINT "FK_TM_MaterialTransfer" FOREIGN KEY ("Material_transfer_ID") REFERENCES "dbo"."MaterialTransfer"("MT_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_TM_Material" FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_TM_Quantity" CHECK ("Quantity" > 0)
);

-- 29. ProjectStock
CREATE TABLE "dbo"."ProjectStock" (
    "Project_ID" INTEGER NOT NULL,
    "Material_code" VARCHAR(50) NOT NULL, -- BD-12
    "Allocated_Quantity" NUMERIC(18, 3) NOT NULL,
    "Consumed_Quantity" NUMERIC(18, 3) NOT NULL,

    CONSTRAINT "PK_ProjectStock" PRIMARY KEY ("Project_ID", "Material_code"),
    CONSTRAINT "FK_PS_Project" FOREIGN KEY ("Project_ID") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "FK_PS_Material" FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE,
    CONSTRAINT "CK_PS_AllocatedQuantity" CHECK ("Allocated_Quantity" >= 0),
    CONSTRAINT "CK_PS_ConsumedQuantity" CHECK ("Consumed_Quantity" >= 0)
);
