# WASLA Database Reference

The single reference for the WASLA PostgreSQL database: what exists, how it is created, how the
backend uses it, and every table with its columns and constraints.

> The source of truth is the code: `backend/src/db/schema.ts` (business tables),
> `backend/src/db/auth-schema.ts` (sessions) and the SQL migrations in `backend/drizzle/`.
> The table reference at the end of this file was generated from that Drizzle schema.
> No passwords or `.env` values belong in this file.

---

## 1. Overview

| Item | Value |
|---|---|
| Engine | PostgreSQL (developed against PostgreSQL 19, local server on `127.0.0.1:5432`) |
| ORM / migrations | Drizzle ORM 0.45 + drizzle-kit 0.31, driver `pg` (node-postgres Pool) |
| Databases | `wasla_dev` (development), `wasla_test` (integration tests) |
| Owner role | `wasla_app` (login role that owns both databases; password lives only in `backend/.env`) |
| Connection | `DATABASE_URL` in `backend/.env` (see `backend/.env.example` for the shape) |

### Schemas

| Schema | Contents |
|---|---|
| `dbo` | The 29 WASLA business tables, ported from the original SQL Server design (`schema.txt`). The name `dbo` is kept so table names match the original design. |
| `auth` | `auth."Session"`: server-side sign-in sessions (BD-07). |
| `drizzle` | `drizzle.__drizzle_migrations`: drizzle-kit's migration ledger. It is kept out of `dbo` so `dbo` holds exactly the 29 business tables. |

### `dbo` at a glance

| Metric | Count |
|---|---|
| Tables | 29 |
| Columns | 151 |
| Primary keys | 29 (7 composite) |
| Foreign keys | 46 (all `ON DELETE/UPDATE NO ACTION`) |
| CHECK constraints | 25 |
| UNIQUE constraints | 1 (`UQ_UserAccount_Email`) |
| Identity columns | 13 (`GENERATED ALWAYS AS IDENTITY`, start 1, step 1) |
| Column defaults | 4 |

`npm run verify:schema` checks these counts against the Drizzle schema;
`npm run verify:schema -- --live` checks them against the live database.
See also [PostgreSQL-Schema-Verification.md](PostgreSQL-Schema-Verification.md).

### Naming and type conventions

- Table and column names keep the original mixed case, so they are **double-quoted** in SQL:
  `SELECT "Uemail" FROM dbo."UserAccount";`.
- Every constraint is named explicitly (`PK_*`, `FK_*`, `CK_*`, `UQ_*`, `IX_*`), matching the original design.
- Column prefixes identify the owning entity (`U*` = UserAccount, `P*` = Project, `W*` = Worker, and so on).
- SQL Server types were mapped as: `DATETIME2(0)` → `timestamp(0)`, `DECIMAL` → `numeric`,
  `BIT` → `boolean`, `NVARCHAR` → `varchar`, `IDENTITY` → `GENERATED ALWAYS AS IDENTITY`,
  `SYSDATETIME()` → `clock_timestamp()::timestamp(0)`.
- In TypeScript, `numeric` and `date` columns are read as **strings** (no precision loss) and
  timestamps as `Date`.

### Open decisions that affect the database

- **BD-11, timestamps:** `timestamp(0)` stores no time zone, the same as the original `DATETIME2(0)`.
  The API convention for business dates is still awaiting a decision.
- **BD-12, string comparison:** PostgreSQL compares strings case-sensitively. The original
  database used a case-insensitive collation. The backend lowercases emails before storing and looking
  them up; the wider collation question is still awaiting a decision.

Both are tracked in [BUSINESS-DECISIONS-REGISTER.md](../Backend-Migration-Plan/BUSINESS-DECISIONS-REGISTER.md).

---

## 2. Design sources

| File | Role |
|---|---|
| `schema.txt` | The original SQL Server DDL. It is the authoritative design and was ported table by table. |
| `ER.drawio.svg` | The conceptual ER diagram. |
| `Entities.drawio.svg` | The entity and attribute list. |
| `Schema.drawio.svg` | The relational schema diagram. |

Where the diagrams and `schema.txt` disagree, `schema.txt` wins. The diagrams have some spelling
mistakes in attribute names, and they show derived attributes (for example computed totals and ages)
that are deliberately **not stored**; they are computed when read.

---

## 3. Migrations

| File | What it does |
|---|---|
| `backend/drizzle/0000_initial_wasla.sql` | Creates schema `dbo` and all 29 business tables with their keys, checks and defaults. It was curated by hand so constraint names and order match `schema.txt`. |
| `backend/drizzle/0001_auth_sessions.sql` | Creates schema `auth` and the `auth."Session"` table with its indexes. |
| `backend/drizzle/meta/` | drizzle-kit journal and snapshots. Do not edit by hand. |

Run commands from `backend/`:

| Command | Purpose |
|---|---|
| `npm run db:check` | Check the migration folder is consistent. |
| `npm run db:migrate` | Apply pending migrations to `DATABASE_URL`. |
| `npm run db:generate` | Generate a new migration after editing `schema.ts` / `auth-schema.ts`. |
| `npm run db:seed` | Load development seed data. |
| `npm run verify:schema` | Check the Drizzle schema counts (`-- --live` checks the database too). |
| `npm run admin:create` | Create the first Admin account (see section 5). |

---

## 4. Local setup

1. Install PostgreSQL and make sure it listens on `127.0.0.1:5432`.
2. From `backend/`, run the setup script. It asks for the PostgreSQL superuser password, creates
   the `wasla_app` role and both databases, and writes `backend/.env`:

   ```powershell
   ./scripts/setup-local-db.ps1
   ```

3. Apply the migrations and, optionally, the seed:

   ```powershell
   npm run db:migrate
   ```

4. Create the first admin (the password comes from `WASLA_ADMIN_PASSWORD` or an interactive prompt):

   ```powershell
   npm run admin:create -- --name "Admin" --email admin@example.com --title "Administrator" --department "IT" --salary 0
   ```

Integration tests use `wasla_test` and truncate its tables before each test. Never point
`TEST_DATABASE_URL` at a database whose data you need.

---

## 5. Users, roles and authentication

### Roles

Every account is one row in `dbo."UserAccount"` plus **exactly one** row in one of the five subtype
tables. The role comes from which subtype row exists:

| Role | Subtype table | How the account is created |
|---|---|---|
| Admin | `dbo."Admin"` | First admin: `npm run admin:create`. Later admins: by an admin. |
| ProjectManager | `dbo."ProjectManager"` | By an admin (`POST /api/v1/accounts/staff`). |
| Worker | `dbo."Worker"` | By an admin. |
| Client | `dbo."Client"` | Public sign-up (`POST /api/v1/auth/register/client`). |
| Supplier | `dbo."Supplier"` | Public sign-up (`POST /api/v1/auth/register/supplier`). |

An account with zero or more than one subtype row has no role and cannot use the system.

### Account status (`"Uacc_status"`)

| Status | Meaning |
|---|---|
| `Pending` | Default for public sign-ups. The account cannot sign in until an admin activates it (`403 ACCOUNT_PENDING`). |
| `Active` | The account can sign in. Staff created by an admin start Active (BD-10). |
| `Inactive` | Disabled by an admin (`403 ACCOUNT_INACTIVE`). All of the account's sessions are revoked; an inactive Worker's task fields are cleared. |

### Passwords

- Stored in `"Upassword"` as an **scrypt** hash (N = 2^17, r = 8, p = 1, random salt). Plain-text passwords are never stored or logged.
- Emails are stored lowercase, and uniqueness is enforced by `UQ_UserAccount_Email`.
- A sign-in with an unknown email still runs a dummy hash check, so it takes as long as a wrong password.
- Failed sign-ins are limited to 10 per IP and email every 15 minutes.

### Sessions (`auth."Session"`, BD-07)

- Signing in creates a random 256-bit token, which is sent to the browser in the `wasla_session` cookie
  (HttpOnly, SameSite=Lax, Secure in production).
- The database stores only the **SHA-256 digest** of the token (`"Session_ID"`), so a copy of the
  table cannot be used to sign in.
- `"Credential_fp"` is a fingerprint of the password hash at sign-in. Changing the password makes all older sessions invalid.
- Sessions last 12 hours by default, or 30 days with "Remember me"
  (`SESSION_ABSOLUTE_SECONDS`, `REMEMBER_ME_SECONDS`). A user's expired rows are removed the next time that user signs in.
- Signing out deletes the session row.

---

## 6. Table reference

Generated from the Drizzle schema. Columns are listed in table order. "Key" marks primary-key
columns; foreign keys, checks and indexes are listed under each table.

### 1. `dbo."Administrator"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `User_ID` | INTEGER | NO | PK, FK → UserAccount.User_ID |  |
| `Atitle` | VARCHAR(100) | NO |  |  |
| `Adepartment` | VARCHAR(100) | NO |  |  |
| `Asalary` | NUMERIC(18, 2) | NO |  |  |

Constraints:
- `PK_Administrator` PRIMARY KEY (User_ID)
- `FK_Administrator_UserAccount` FOREIGN KEY (User_ID) → UserAccount(User_ID)
- `CK_Administrator_Salary` CHECK ("Asalary" >= 0)

### 2. `dbo."Client"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `User_ID` | INTEGER | NO | PK, FK → UserAccount.User_ID |  |
| `Caddress` | VARCHAR(500) | NO |  |  |

Constraints:
- `PK_Client` PRIMARY KEY (User_ID)
- `FK_Client_UserAccount` FOREIGN KEY (User_ID) → UserAccount(User_ID)

### 3. `dbo."ClientQuotation"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `CQ_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `CQissue_date` | DATE | NO |  |  |
| `CQvalid_until_date` | DATE | NO |  |  |
| `CQproposed_total_amount` | NUMERIC(18, 2) | NO |  |  |
| `QCsummary` | TEXT | yes |  |  |
| `QCdecision_status` | VARCHAR(50) | NO |  |  |
| `Admin_id` | INTEGER | NO | FK → Administrator.User_ID |  |
| `Work_request_id` | INTEGER | NO | FK → WorkRequest.WR_ID |  |

Constraints:
- `PK_ClientQuotation` PRIMARY KEY (CQ_ID)
- `FK_ClientQuotation_Administrator` FOREIGN KEY (Admin_id) → Administrator(User_ID)
- `FK_ClientQuotation_WorkRequest` FOREIGN KEY (Work_request_id) → WorkRequest(WR_ID)
- `CK_ClientQuotation_Amount` CHECK ("CQproposed_total_amount" >= 0)
- `CK_ClientQuotation_Validity` CHECK ("CQvalid_until_date" >= "CQissue_date")

### 4. `dbo."CompanyMaterialRequest"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `CMR_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `CMRclosing_date` | DATE | yes |  |  |
| `CMRissue_date` | DATE | NO |  |  |
| `CMR_status` | VARCHAR(50) | NO |  |  |
| `Admin_id` | INTEGER | NO | FK → Administrator.User_ID |  |
| `Warehouse_id` | INTEGER | NO | FK → Warehouse.WAR_ID |  |

Constraints:
- `PK_CompanyMaterialRequest` PRIMARY KEY (CMR_ID)
- `FK_CMR_Administrator` FOREIGN KEY (Admin_id) → Administrator(User_ID)
- `FK_CMR_Warehouse` FOREIGN KEY (Warehouse_id) → Warehouse(WAR_ID)
- `CK_CMR_Dates` CHECK ("CMRclosing_date" IS NULL OR "CMRclosing_date" >= "CMRissue_date")

### 5. `dbo."CompanyRequestContainsMaterial"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `Company_material_request_id` | INTEGER | NO | PK, FK → CompanyMaterialRequest.CMR_ID |  |
| `Material_code` | VARCHAR(50) | NO | PK, FK → Material.MAT_code |  |
| `Target_unit_price` | NUMERIC(18, 2) | NO |  |  |

Constraints:
- `PK_CompanyRequestContainsMaterial` PRIMARY KEY (Company_material_request_id, Material_code)
- `FK_CRCM_CMR` FOREIGN KEY (Company_material_request_id) → CompanyMaterialRequest(CMR_ID)
- `FK_CRCM_Material` FOREIGN KEY (Material_code) → Material(MAT_code)
- `CK_CRCM_TargetPrice` CHECK ("Target_unit_price" >= 0)

### 6. `dbo."Complaint"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `COM_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `COMbody` | TEXT | NO |  |  |
| `COMsubject` | VARCHAR(255) | NO |  |  |
| `COMsent_date` | TIMESTAMP (0) | NO |  |  |
| `COMstatus` | VARCHAR(50) | NO |  |  |
| `Comp_User_ID` | INTEGER | NO | FK → UserAccount.User_ID |  |

Constraints:
- `PK_Complaint` PRIMARY KEY (COM_ID)
- `FK_Complaint_UserAccount` FOREIGN KEY (Comp_User_ID) → UserAccount(User_ID)

### 7. `dbo."Engineer"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `User_ID` | INTEGER | NO | PK, FK → UserAccount.User_ID |  |
| `ENGspecialization` | VARCHAR(150) | NO |  |  |
| `ENGyear_of_exp` | INTEGER | NO |  |  |
| `ENGsalary` | NUMERIC(18, 2) | NO |  |  |

Constraints:
- `PK_Engineer` PRIMARY KEY (User_ID)
- `FK_Engineer_UserAccount` FOREIGN KEY (User_ID) → UserAccount(User_ID)
- `CK_Engineer_Experience` CHECK ("ENGyear_of_exp" >= 0)
- `CK_Engineer_Salary` CHECK ("ENGsalary" >= 0)

### 8. `dbo."Material"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `MAT_code` | VARCHAR(50) | NO | PK |  |
| `MATname` | VARCHAR(200) | NO |  |  |
| `MATunit_of_measure` | VARCHAR(50) | NO |  |  |

Constraints:
- `PK_Material` PRIMARY KEY (MAT_code)

### 9. `dbo."MaterialTransfer"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `MT_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `MTdate` | TIMESTAMP (0) | NO |  |  |
| `MTstatus` | VARCHAR(50) | NO |  |  |
| `MTtype` | VARCHAR(50) | NO |  |  |
| `Admin_id` | INTEGER | NO | FK → Administrator.User_ID |  |

Constraints:
- `PK_MaterialTransfer` PRIMARY KEY (MT_ID)
- `FK_MaterialTransfer_Administrator` FOREIGN KEY (Admin_id) → Administrator(User_ID)

### 10. `dbo."Message"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `M_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `Mbody` | TEXT | NO |  |  |
| `Msubject` | VARCHAR(255) | NO |  |  |
| `Msent_time` | TIMESTAMP (0) | NO |  |  |
| `Sender_ID` | INTEGER | NO | FK → UserAccount.User_ID |  |
| `Recipient_ID` | INTEGER | NO | FK → UserAccount.User_ID |  |

Constraints:
- `PK_Message` PRIMARY KEY (M_ID)
- `FK_Message_Sender` FOREIGN KEY (Sender_ID) → UserAccount(User_ID)
- `FK_Message_Recipient` FOREIGN KEY (Recipient_ID) → UserAccount(User_ID)

### 11. `dbo."OfferContainsMaterial"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `Supplier_offer_id` | INTEGER | NO | PK, FK → SupplierOffer.SO_ID |  |
| `Material_code` | VARCHAR(50) | NO | PK, FK → Material.MAT_code |  |
| `Qty` | NUMERIC(18, 3) | NO |  |  |
| `Unit_Price` | NUMERIC(18, 2) | NO |  |  |

Constraints:
- `PK_OfferContainsMaterial` PRIMARY KEY (Supplier_offer_id, Material_code)
- `FK_OCM_SupplierOffer` FOREIGN KEY (Supplier_offer_id) → SupplierOffer(SO_ID)
- `FK_OCM_Material` FOREIGN KEY (Material_code) → Material(MAT_code)
- `CK_OCM_Qty` CHECK ("Qty" > 0)
- `CK_OCM_UnitPrice` CHECK ("Unit_Price" >= 0)

### 12. `dbo."Payment"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `PAY_ref` | VARCHAR(100) | NO | PK |  |
| `PAYamount` | NUMERIC(18, 2) | NO |  |  |
| `PAYdate` | TIMESTAMP (0) | NO |  |  |
| `PAYstatus` | VARCHAR(50) | NO |  |  |
| `PAYvalidation_link` | VARCHAR(2048) | yes |  |  |
| `Supplier_offer_id` | INTEGER | NO | FK → SupplierOffer.SO_ID |  |
| `Admin_id` | INTEGER | NO | FK → Administrator.User_ID |  |
| `Verification_date` | TIMESTAMP (0) | yes |  |  |

Constraints:
- `PK_Payment` PRIMARY KEY (PAY_ref)
- `FK_Payment_SupplierOffer` FOREIGN KEY (Supplier_offer_id) → SupplierOffer(SO_ID)
- `FK_Payment_Administrator` FOREIGN KEY (Admin_id) → Administrator(User_ID)
- `CK_Payment_Amount` CHECK ("PAYamount" >= 0)

### 13. `dbo."PaymentProject"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `PAY_ref` | VARCHAR(100) | NO | PK, FK → Payment.PAY_ref |  |
| `Project_ID` | INTEGER | NO | FK → Project.P_ID |  |

Constraints:
- `PK_PaymentProject` PRIMARY KEY (PAY_ref)
- `FK_PaymentProject_Payment` FOREIGN KEY (PAY_ref) → Payment(PAY_ref)
- `FK_PaymentProject_Project` FOREIGN KEY (Project_ID) → Project(P_ID)

### 14. `dbo."Project"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `P_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `Pname` | VARCHAR(200) | NO |  |  |
| `Plocation` | VARCHAR(500) | NO |  |  |
| `Papproved_budget` | NUMERIC(18, 2) | NO |  |  |
| `Pstatus` | VARCHAR(50) | NO |  |  |
| `Pcompletion_percent` | NUMERIC(5, 2) | NO |  | "0" |
| `Pactual_end_date` | DATE | yes |  |  |
| `Ptarget_date` | DATE | NO |  |  |
| `Pstart_date` | DATE | NO |  |  |
| `Leader_eng_id` | INTEGER | NO | FK → Engineer.User_ID |  |
| `Assignment_date` | DATE | NO |  |  |
| `Client_quotation_id` | INTEGER | NO | FK → ClientQuotation.CQ_ID |  |

Constraints:
- `PK_Project` PRIMARY KEY (P_ID)
- `FK_Project_Engineer` FOREIGN KEY (Leader_eng_id) → Engineer(User_ID)
- `FK_Project_ClientQuotation` FOREIGN KEY (Client_quotation_id) → ClientQuotation(CQ_ID)
- `CK_Project_Budget` CHECK ("Papproved_budget" >= 0)
- `CK_Project_Completion` CHECK ("Pcompletion_percent" BETWEEN 0 AND 100)
- `CK_Project_Dates` CHECK ("Ptarget_date" >= "Pstart_date" AND ("Pactual_end_date" IS NULL OR "Pactual_end_date" >= "Pstart_date"))

### 15. `dbo."ProjectMaterialRequest"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `PMR_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `PMRstatus` | VARCHAR(50) | NO |  |  |
| `PMRpriority` | VARCHAR(30) | NO |  |  |
| `PMRdate` | DATE | NO |  |  |
| `PMRnotes` | TEXT | yes |  |  |
| `PMRneeded_by_date` | DATE | NO |  |  |
| `Project_ID` | INTEGER | NO | FK → Project.P_ID |  |

Constraints:
- `PK_ProjectMaterialRequest` PRIMARY KEY (PMR_ID)
- `FK_PMR_Project` FOREIGN KEY (Project_ID) → Project(P_ID)
- `CK_PMR_Dates` CHECK ("PMRneeded_by_date" >= "PMRdate")

### 16. `dbo."ProjectMaterialRequestsMaterial"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `Project_material_request_id` | INTEGER | NO | PK, FK → ProjectMaterialRequest.PMR_ID |  |
| `Material_code` | VARCHAR(50) | NO | PK, FK → Material.MAT_code |  |
| `Quantity` | NUMERIC(18, 3) | NO |  |  |

Constraints:
- `PK_ProjectMaterialRequestsMaterial` PRIMARY KEY (Project_material_request_id, Material_code)
- `FK_PMRM_ProjectMaterialRequest` FOREIGN KEY (Project_material_request_id) → ProjectMaterialRequest(PMR_ID)
- `FK_PMRM_Material` FOREIGN KEY (Material_code) → Material(MAT_code)
- `CK_PMRM_Quantity` CHECK ("Quantity" > 0)

### 17. `dbo."ProjectStock"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `Project_ID` | INTEGER | NO | PK, FK → Project.P_ID |  |
| `Material_code` | VARCHAR(50) | NO | PK, FK → Material.MAT_code |  |
| `Allocated_Quantity` | NUMERIC(18, 3) | NO |  |  |
| `Consumed_Quantity` | NUMERIC(18, 3) | NO |  |  |

Constraints:
- `PK_ProjectStock` PRIMARY KEY (Project_ID, Material_code)
- `FK_PS_Project` FOREIGN KEY (Project_ID) → Project(P_ID)
- `FK_PS_Material` FOREIGN KEY (Material_code) → Material(MAT_code)
- `CK_PS_AllocatedQuantity` CHECK ("Allocated_Quantity" >= 0)
- `CK_PS_ConsumedQuantity` CHECK ("Consumed_Quantity" >= 0)

### 18. `dbo."ProjectTask"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `PT_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `PTname` | VARCHAR(200) | NO |  |  |
| `PTdescription` | TEXT | yes |  |  |
| `PTstart_date` | DATE | NO |  |  |
| `PTdeadline_date` | DATE | NO |  |  |
| `PTtask_status` | VARCHAR(50) | NO |  |  |
| `Supervisor_eng_id` | INTEGER | NO | FK → Engineer.User_ID |  |
| `Project_ID` | INTEGER | NO | FK → Project.P_ID |  |

Constraints:
- `PK_ProjectTask` PRIMARY KEY (PT_ID)
- `FK_ProjectTask_Engineer` FOREIGN KEY (Supervisor_eng_id) → Engineer(User_ID)
- `FK_ProjectTask_Project` FOREIGN KEY (Project_ID) → Project(P_ID)
- `CK_ProjectTask_Dates` CHECK ("PTdeadline_date" >= "PTstart_date")

### 19. `dbo."SiteInspection"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `SI_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `SIdate` | TIMESTAMP (0) | NO |  |  |
| `SIdescription` | TEXT | NO |  |  |
| `SInotes` | TEXT | yes |  |  |
| `SIestimated_cost` | NUMERIC(18, 2) | NO |  |  |
| `SIstatus` | VARCHAR(50) | NO |  |  |
| `Cond_Engineer_ID` | INTEGER | NO | FK → Engineer.User_ID |  |
| `Assignment_date` | DATE | NO |  |  |
| `P_ID` | INTEGER | NO | FK → Project.P_ID |  |

Constraints:
- `PK_SiteInspection` PRIMARY KEY (SI_ID)
- `FK_SiteInspection_Engineer` FOREIGN KEY (Cond_Engineer_ID) → Engineer(User_ID)
- `FK_SiteInspection_Project` FOREIGN KEY (P_ID) → Project(P_ID)
- `CK_SiteInspection_Cost` CHECK ("SIestimated_cost" >= 0)

### 20. `dbo."Supplier"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `User_ID` | INTEGER | NO | PK, FK → UserAccount.User_ID |  |
| `Stax_reg_no` | VARCHAR(50) | NO |  |  |
| `Srating` | NUMERIC(3, 2) | yes |  |  |
| `Saddress` | VARCHAR(500) | NO |  |  |

Constraints:
- `PK_Supplier` PRIMARY KEY (User_ID)
- `FK_Supplier_UserAccount` FOREIGN KEY (User_ID) → UserAccount(User_ID)
- `CK_Supplier_Rating` CHECK ("Srating" IS NULL OR "Srating" BETWEEN 0 AND 5)

### 21. `dbo."SupplierOffer"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `SO_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `SOsubmission_date` | TIMESTAMP (0) | NO |  |  |
| `SOstatus` | VARCHAR(50) | NO |  |  |
| `SOvalidity_days` | INTEGER | NO |  |  |
| `Supplier_id` | INTEGER | NO | FK → Supplier.User_ID |  |
| `Company_material_request_id` | INTEGER | NO | FK → CompanyMaterialRequest.CMR_ID |  |

Constraints:
- `PK_SupplierOffer` PRIMARY KEY (SO_ID)
- `FK_SupplierOffer_Supplier` FOREIGN KEY (Supplier_id) → Supplier(User_ID)
- `FK_SupplierOffer_CMR` FOREIGN KEY (Company_material_request_id) → CompanyMaterialRequest(CMR_ID)
- `CK_SupplierOffer_Validity` CHECK ("SOvalidity_days" >= 0)

### 22. `dbo."TransferredMaterials"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `Material_transfer_ID` | INTEGER | NO | PK, FK → MaterialTransfer.MT_ID |  |
| `Material_code` | VARCHAR(50) | NO | PK, FK → Material.MAT_code |  |
| `Quantity` | NUMERIC(18, 3) | NO |  |  |

Constraints:
- `PK_TransferredMaterials` PRIMARY KEY (Material_transfer_ID, Material_code)
- `FK_TM_MaterialTransfer` FOREIGN KEY (Material_transfer_ID) → MaterialTransfer(MT_ID)
- `FK_TM_Material` FOREIGN KEY (Material_code) → Material(MAT_code)
- `CK_TM_Quantity` CHECK ("Quantity" > 0)

### 23. `dbo."TransferringDetails"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `Material_transfer_ID` | INTEGER | NO | PK, FK → MaterialTransfer.MT_ID |  |
| `Source_project` | INTEGER | yes | FK → Project.P_ID |  |
| `Destination_project` | INTEGER | yes | FK → Project.P_ID |  |
| `Involved_warehouse_id` | INTEGER | yes | FK → Warehouse.WAR_ID |  |

Constraints:
- `PK_TransferringDetails` PRIMARY KEY (Material_transfer_ID)
- `FK_TD_MaterialTransfer` FOREIGN KEY (Material_transfer_ID) → MaterialTransfer(MT_ID)
- `FK_TD_SourceProject` FOREIGN KEY (Source_project) → Project(P_ID)
- `FK_TD_DestinationProject` FOREIGN KEY (Destination_project) → Project(P_ID)
- `FK_TD_Warehouse` FOREIGN KEY (Involved_warehouse_id) → Warehouse(WAR_ID)

### 24. `dbo."UserAccount"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `User_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `Uname` | VARCHAR(150) | NO |  |  |
| `Uphone_number` | VARCHAR(20) | yes |  |  |
| `Upassword` | VARCHAR(255) | NO |  |  |
| `Uemail` | VARCHAR(254) | NO |  |  |
| `Ucreation_date` | TIMESTAMP (0) | NO |  | (clock_timestamp()::timestamp(0)) |
| `Uacc_status` | VARCHAR(30) | NO |  | "Pending" |

Constraints:
- `PK_UserAccount` PRIMARY KEY (User_ID)
- `UQ_UserAccount_Email` UNIQUE (Uemail)

### 25. `dbo."Warehouse"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `WAR_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `WARname` | VARCHAR(150) | NO |  |  |
| `WARaddress` | VARCHAR(500) | NO |  |  |
| `WARcapacity` | NUMERIC(18, 3) | NO |  |  |
| `WARphone` | VARCHAR(20) | yes |  |  |

Constraints:
- `PK_Warehouse` PRIMARY KEY (WAR_ID)
- `CK_Warehouse_Capacity` CHECK ("WARcapacity" >= 0)

### 26. `dbo."WarehouseMaterial"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `Warehouse_id` | INTEGER | NO | PK, FK → Warehouse.WAR_ID |  |
| `Material_code` | VARCHAR(50) | NO | PK, FK → Material.MAT_code |  |
| `Available_Quantity` | NUMERIC(18, 3) | NO |  |  |

Constraints:
- `PK_WarehouseMaterial` PRIMARY KEY (Warehouse_id, Material_code)
- `FK_WM_Warehouse` FOREIGN KEY (Warehouse_id) → Warehouse(WAR_ID)
- `FK_WM_Material` FOREIGN KEY (Material_code) → Material(MAT_code)
- `CK_WM_Quantity` CHECK ("Available_Quantity" >= 0)

### 27. `dbo."WorkRequest"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `WR_ID` | INTEGER | NO | PK | IDENTITY (always) |
| `WRtitle` | VARCHAR(200) | NO |  |  |
| `WRdescription` | TEXT | NO |  |  |
| `WRsite_address` | VARCHAR(500) | NO |  |  |
| `WRsubmission_date` | TIMESTAMP (0) | NO |  |  |
| `WRstatus` | VARCHAR(50) | NO |  |  |
| `Client_id` | INTEGER | NO | FK → Client.User_ID |  |

Constraints:
- `PK_WorkRequest` PRIMARY KEY (WR_ID)
- `FK_WorkRequest_Client` FOREIGN KEY (Client_id) → Client(User_ID)

### 28. `dbo."WorkRequestSiteInspection"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `SI_ID` | INTEGER | NO | PK, FK → SiteInspection.SI_ID |  |
| `WR_ID` | INTEGER | NO | PK, FK → WorkRequest.WR_ID |  |

Constraints:
- `PK_WorkRequestSiteInspection` PRIMARY KEY (SI_ID, WR_ID)
- `FK_WRSI_SiteInspection` FOREIGN KEY (SI_ID) → SiteInspection(SI_ID)
- `FK_WRSI_WorkRequest` FOREIGN KEY (WR_ID) → WorkRequest(WR_ID)

### 29. `dbo."Worker"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `User_ID` | INTEGER | NO | PK, FK → UserAccount.User_ID |  |
| `Wsalary` | NUMERIC(18, 2) | NO |  |  |
| `Wskills` | TEXT | yes |  |  |
| `Wavailability` | BOOLEAN | NO |  | true |
| `Task_ID` | INTEGER | yes | FK → ProjectTask.PT_ID |  |
| `Assignment_date` | DATE | yes |  |  |

Constraints:
- `PK_Worker` PRIMARY KEY (User_ID)
- `FK_Worker_UserAccount` FOREIGN KEY (User_ID) → UserAccount(User_ID)
- `FK_Worker_ProjectTask` FOREIGN KEY (Task_ID) → ProjectTask(PT_ID)
- `CK_Worker_Salary` CHECK ("Wsalary" >= 0)

### 30. `auth."Session"`

| Column | Type | Null | Key | Default / identity |
|---|---|---|---|---|
| `Session_ID` | VARCHAR(64) | NO | PK |  |
| `User_ID` | INTEGER | NO | FK → UserAccount.User_ID |  |
| `Created_at` | TIMESTAMP WITH TIME ZONE | NO |  | now() |
| `Expires_at` | TIMESTAMP WITH TIME ZONE | NO |  |  |
| `Credential_fp` | VARCHAR(64) | NO |  |  |

Constraints:
- `PK_Session` PRIMARY KEY (Session_ID)
- `FK_Session_UserAccount` FOREIGN KEY (User_ID) → UserAccount(User_ID)
- `IX_Session_User_ID` INDEX (User_ID)
- `IX_Session_Expires_at` INDEX (Expires_at)

