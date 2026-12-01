# SQL Server to PostgreSQL schema mapping and verification plan

Status: Prisma schema (`backend/prisma/schema.prisma`), initial SQL migration (`backend/prisma/migrations/20261201000000_initial_wasla/migration.sql`), and static parity verifier (`backend/scripts/verify-schema.ts`) implemented and statically validated (0 discrepancies); **live PostgreSQL 17 runtime execution remains BLOCKED** (no local PostgreSQL 17 or Docker runtime installed). Date: 2026-12-01 (Africa/Cairo).

## Evidence and revalidation

Authoritative source: `schema.txt`, SHA-256 `7914ff5e0a699fc5bc8514e0e70c2429ae59fc10222e9d8fa1a885642c11662a`. All 703 source lines were read and all CREATE TABLE bodies plus the separate Worker ALTER TABLE were parsed. Counts: **29 business tables; 151 columns; 29 PKs; seven composite PKs; 46 FKs; one non-PK UNIQUE; 25 CHECKs; 13 identity columns; four defaults**.

Read-only SQL Server metadata on 2026-12-01 matched all 151 column names, SQL types, lengths/precision/scale, nullability and identity flags, all PK/UNIQUE key names and column order, and all 46 FK names/endpoints with update/delete NO_ACTION. The 25 CHECK names and four default expressions were present. The CHECK predicates below are rederived from authoritative DDL; live name matching is not a semantic-equivalence proof. A future automated predicate/boundary suite is still required. The local schema includes sysdiagrams in addition to these business tables; it is excluded. No record migration or database mutation occurred.

An earlier displaced text splice in `Discovery.md` was repaired during final documentation synchronization; all counts and constraints here are independently derived from `schema.txt`. The approved Frontend policy authorizes bounded API-only Frontend wiring during future implementation while prohibiting all visual changes.

## Confirmed schema-only scope

The owner has confirmed complete conversion of all 29 business tables and 151 columns, including every key, constraint, default, identity behavior and relationship. Build the PostgreSQL schema and Prisma migration history from an empty database. Existing SQL Server records are not migration inputs. ETL, source-record export/import, record transfer, transferred-row reconciliation and reseeding to match existing records are outside this task. schema.txt remains unchanged and authoritative. Fresh synthetic fixtures may be created only for approved development/testing; they must not come from SQL Server record exports. This is a closed scope decision, not an owner-clarification item.

## Global mapping decisions

- Physical target namespace: `dbo`; target table spelling is unchanged and quoted. Each Prisma model uses `@@schema("dbo")` and `@@map("OriginalTable")`. Initial Prisma scalar identifiers retain the exact column spelling, so no scalar `@map` is necessary. Any later idiomatic renaming must add an explicit `@map` and a mapping-table update. Public DTOs stay camelCase in explicit mappers.
- Use real PostgreSQL FKs (`relationMode = "foreignKeys"`), with explicit Prisma `onDelete: NoAction` and `onUpdate: NoAction`, and named constraint mappings. Migrations create non-deferrable NO ACTION constraints. Do not inherit Prisma Cascade/SetNull defaults.
- Each of the 13 identity fields also uses `@default(autoincrement())`; keep the reviewed SQL generation policy described below. The four scalar defaults map to a reviewed `dbgenerated` wall-clock expression, `@default("Pending")`, `@default(true)` and `@default(0)` respectively. Single PK uses `@id(map: "PK_Name")`; composite PK uses `@@id([original columns in order], map: "PK_Name")`. Uemail uses `@unique(map: "UQ_UserAccount_Email")`. Do not turn any other relationship into UNIQUE.
- Model all explicit junction tables as models. Give repeated references named Prisma relations: Message sender/recipient; transfer source/destination projects; Engineer leader/supervisor/inspection roles. Reverse sides reflect actual PK/FK uniqueness, not assumed business cardinality.
- Generate a real create-only Prisma migration during the approved implementation phase, then edit its SQL before application to include source CHECKs, collation decisions and identity details unsupported by schema syntax. Validate SQL and client generation against the same pinned Prisma version. No db push replacement and no migration commands in this phase.

[Prisma multi-schema](https://docs.prisma.io/docs/orm/v7/prisma-schema/data-model/multi-schema), [referential action defaults](https://docs.prisma.io/docs/orm/v7/prisma-schema/data-model/relations/referential-actions), and [custom SQL features](https://docs.prisma.io/docs/orm/v7/prisma-migrate/workflows/unsupported-database-features) support this strategy. These are technical recommendations pending plan approval.

## Type, default and identity semantics

| SQL Server source | Proposed PostgreSQL | Prisma scalar/native type | Required compatibility probe |
| --- | --- | --- | --- |
| INT | INTEGER | Int @db.Integer | Signed 32-bit min/max; JSON IDs stay numbers |
| BIT | BOOLEAN | Boolean | false/true correspond to 0/1; never Number-coerce strings |
| NVARCHAR(n) | VARCHAR(n) | String @db.VarChar(n) | Arabic, accents, astral Unicode, UTF-16 length vs character length, case/trailing-space equality |
| NVARCHAR(MAX) | TEXT | String @db.Text | Unicode and configured request-body limits; no arbitrary SQL truncation |
| DECIMAL(p,s) | NUMERIC(p,s) | Decimal @db.Decimal(p,s) | Boundary precision/scale; exact strings/Decimal arithmetic; BD-13 |
| DATETIME2(0) | TIMESTAMP(0) WITHOUT TIME ZONE | DateTime @db.Timestamp(0) | Whole-second rounding and no implied timezone; BD-11 |
| DATE | DATE | DateTime @db.Date | YYYY-MM-DD roundtrip without local-midnight shifts; SQL year range 0001–9999 |

All 13 identity columns are source IDENTITY(1,1). Recommend SQL GENERATED ALWAYS AS IDENTITY with start/increment 1, keeping Prisma autoincrement metadata. A generated SERIAL/sequence migration is not by itself proof of this insert policy: customize SQL and prove Prisma drift/introspection and explicit-ID override behavior before acceptance. Identity override and restart behavior are verified with newly created synthetic fixtures only; no existing IDs or sequence positions are transferred from SQL Server. No reseeding is performed now. [PostgreSQL identity semantics](https://www.postgresql.org/docs/17/ddl-identity-columns.html).

Source defaults are exactly: Ucreation_date = SYSDATETIME(); Uacc_status = N'Pending'; Wavailability = 1; Pcompletion_percent = 0. The clock default is mapped to wall-clock timestamp(0), using the approved session timezone; transaction-start NOW is not an unquestioned equivalent. No other column receives a new database default merely because an API service initializes a value.

String lengths retain n, but SQL Server NVARCHAR measures UTF-16 units while PostgreSQL varchar bounds characters. Equality also differs from local SQL_Latin1_General_CP1_CI_AS. BD-12 must approve a compatibility result before final DDL: test case/accent/trailing spaces, email UNIQUE and all Material_code/PAY_ref string FK families. An ICU collation is only a candidate, not claimed equivalent; test search operators on the selected PostgreSQL major. Preserve the approved identifier-comparison semantics and do not add normalized business columns. [Character types](https://www.postgresql.org/docs/17/datatype-character.html), [collations](https://www.postgresql.org/docs/17/collation.html), [date/time](https://www.postgresql.org/docs/17/datatype-datetime.html).

## Full per-table mapping

In each column table, the target column and initial Prisma field have the same exact identifier as the source. NOT NULL/NULL remains unchanged. Proposed SQL declarations below are documentation only; no executable migration has been created.

| Original table | Proposed target | Prisma model | Columns | Composite PK |
| --- | --- | --- | ---: | --- |
| dbo.UserAccount | dbo."UserAccount" | UserAccount | 7 | No |
| dbo.Administrator | dbo."Administrator" | Administrator | 4 | No |
| dbo.Engineer | dbo."Engineer" | Engineer | 4 | No |
| dbo.Client | dbo."Client" | Client | 2 | No |
| dbo.Supplier | dbo."Supplier" | Supplier | 4 | No |
| dbo.Worker | dbo."Worker" | Worker | 6 | No |
| dbo.Warehouse | dbo."Warehouse" | Warehouse | 5 | No |
| dbo.Material | dbo."Material" | Material | 3 | No |
| dbo.WorkRequest | dbo."WorkRequest" | WorkRequest | 7 | No |
| dbo.ClientQuotation | dbo."ClientQuotation" | ClientQuotation | 8 | No |
| dbo.CompanyMaterialRequest | dbo."CompanyMaterialRequest" | CompanyMaterialRequest | 6 | No |
| dbo.Project | dbo."Project" | Project | 12 | No |
| dbo.ProjectTask | dbo."ProjectTask" | ProjectTask | 8 | No |
| dbo.SiteInspection | dbo."SiteInspection" | SiteInspection | 9 | No |
| dbo.Message | dbo."Message" | Message | 6 | No |
| dbo.Complaint | dbo."Complaint" | Complaint | 6 | No |
| dbo.MaterialTransfer | dbo."MaterialTransfer" | MaterialTransfer | 5 | No |
| dbo.SupplierOffer | dbo."SupplierOffer" | SupplierOffer | 6 | No |
| dbo.Payment | dbo."Payment" | Payment | 8 | No |
| dbo.ProjectMaterialRequest | dbo."ProjectMaterialRequest" | ProjectMaterialRequest | 7 | No |
| dbo.WorkRequestSiteInspection | dbo."WorkRequestSiteInspection" | WorkRequestSiteInspection | 2 | Yes |
| dbo.OfferContainsMaterial | dbo."OfferContainsMaterial" | OfferContainsMaterial | 4 | Yes |
| dbo.CompanyRequestContainsMaterial | dbo."CompanyRequestContainsMaterial" | CompanyRequestContainsMaterial | 3 | Yes |
| dbo.PaymentProject | dbo."PaymentProject" | PaymentProject | 2 | No |
| dbo.ProjectMaterialRequestsMaterial | dbo."ProjectMaterialRequestsMaterial" | ProjectMaterialRequestsMaterial | 3 | Yes |
| dbo.WarehouseMaterial | dbo."WarehouseMaterial" | WarehouseMaterial | 3 | Yes |
| dbo.TransferringDetails | dbo."TransferringDetails" | TransferringDetails | 4 | No |
| dbo.TransferredMaterials | dbo."TransferredMaterials" | TransferredMaterials | 3 | Yes |
| dbo.ProjectStock | dbo."ProjectStock" | ProjectStock | 4 | Yes |

### UserAccount

Source: `schema.txt:21`. Proposed model `UserAccount` maps to `dbo."UserAccount"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `User_ID` (:23) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `Uname` (:24) | NVARCHAR(150) | NOT NULL | VARCHAR(150) | `String @db.VarChar(150)` | None | None |
| `Uphone_number` (:25) | NVARCHAR(20) | NULL | VARCHAR(20) | `String? @db.VarChar(20)` | None | None |
| `Upassword` (:26) | NVARCHAR(255) | NOT NULL | VARCHAR(255) | `String @db.VarChar(255)` | None | None |
| `Uemail` (:27) | NVARCHAR(254) | NOT NULL | VARCHAR(254) | `String @db.VarChar(254)` | None | None |
| `Ucreation_date` (:28) | DATETIME2(0) | NOT NULL | TIMESTAMP(0) WITHOUT TIME ZONE | `DateTime @db.Timestamp(0)` | SYSDATETIME() | clock_timestamp()::timestamp(0); session zone approved under BD-11 |
| `Uacc_status` (:30) | NVARCHAR(30) | NOT NULL | VARCHAR(30) | `String @db.VarChar(30)` | N'Pending' | 'Pending' |

Constraints (all retain their original names):

- `PK_UserAccount` (`schema.txt:33`): source `PRIMARY KEY (User_ID)`; proposed target `PRIMARY KEY ("User_ID")`.
- `UQ_UserAccount_Email` (`schema.txt:34`): source `UNIQUE (Uemail)`; proposed target `UNIQUE ("Uemail")`.

Migration consideration: Uacc_status has no SQL status CHECK. Uemail equality and uniqueness need BD-12; role exclusivity remains a service invariant. Password hashes are never DTO fields.

### Administrator

Source: `schema.txt:38`. Proposed model `Administrator` maps to `dbo."Administrator"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `User_ID` (:40) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Atitle` (:41) | NVARCHAR(100) | NOT NULL | VARCHAR(100) | `String @db.VarChar(100)` | None | None |
| `Adepartment` (:42) | NVARCHAR(100) | NOT NULL | VARCHAR(100) | `String @db.VarChar(100)` | None | None |
| `Asalary` (:43) | DECIMAL(18,2) | NOT NULL | NUMERIC(18,2) | `Decimal @db.Decimal(18,2)` | None | None |

Constraints (all retain their original names):

- `PK_Administrator` (`schema.txt:45`): source `PRIMARY KEY (User_ID)`; proposed target `PRIMARY KEY ("User_ID")`.
- `FK_Administrator_UserAccount` (`schema.txt:46`): source `FOREIGN KEY (User_ID) REFERENCES dbo.UserAccount(User_ID)`; proposed target `FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_Administrator_Salary` (`schema.txt:49`): source `CHECK (Asalary >= 0)`; proposed target `CHECK ("Asalary" >= 0)`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### Engineer

Source: `schema.txt:54`. Proposed model `Engineer` maps to `dbo."Engineer"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `User_ID` (:56) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `ENGspecialization` (:57) | NVARCHAR(150) | NOT NULL | VARCHAR(150) | `String @db.VarChar(150)` | None | None |
| `ENGyear_of_exp` (:58) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `ENGsalary` (:59) | DECIMAL(18,2) | NOT NULL | NUMERIC(18,2) | `Decimal @db.Decimal(18,2)` | None | None |

Constraints (all retain their original names):

- `PK_Engineer` (`schema.txt:61`): source `PRIMARY KEY (User_ID)`; proposed target `PRIMARY KEY ("User_ID")`.
- `FK_Engineer_UserAccount` (`schema.txt:62`): source `FOREIGN KEY (User_ID) REFERENCES dbo.UserAccount(User_ID)`; proposed target `FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_Engineer_Experience` (`schema.txt:65`): source `CHECK (ENGyear_of_exp >= 0)`; proposed target `CHECK ("ENGyear_of_exp" >= 0)`.
- `CK_Engineer_Salary` (`schema.txt:67`): source `CHECK (ENGsalary >= 0)`; proposed target `CHECK ("ENGsalary" >= 0)`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### Client

Source: `schema.txt:72`. Proposed model `Client` maps to `dbo."Client"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `User_ID` (:74) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Caddress` (:75) | NVARCHAR(500) | NOT NULL | VARCHAR(500) | `String @db.VarChar(500)` | None | None |

Constraints (all retain their original names):

- `PK_Client` (`schema.txt:77`): source `PRIMARY KEY (User_ID)`; proposed target `PRIMARY KEY ("User_ID")`.
- `FK_Client_UserAccount` (`schema.txt:78`): source `FOREIGN KEY (User_ID) REFERENCES dbo.UserAccount(User_ID)`; proposed target `FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### Supplier

Source: `schema.txt:84`. Proposed model `Supplier` maps to `dbo."Supplier"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `User_ID` (:86) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Stax_reg_no` (:87) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Srating` (:88) | DECIMAL(3,2) | NULL | NUMERIC(3,2) | `Decimal? @db.Decimal(3,2)` | None | None |
| `Saddress` (:89) | NVARCHAR(500) | NOT NULL | VARCHAR(500) | `String @db.VarChar(500)` | None | None |

Constraints (all retain their original names):

- `PK_Supplier` (`schema.txt:91`): source `PRIMARY KEY (User_ID)`; proposed target `PRIMARY KEY ("User_ID")`.
- `FK_Supplier_UserAccount` (`schema.txt:92`): source `FOREIGN KEY (User_ID) REFERENCES dbo.UserAccount(User_ID)`; proposed target `FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_Supplier_Rating` (`schema.txt:95`): source `CHECK (Srating IS NULL OR Srating BETWEEN 0 AND 5)`; proposed target `CHECK ("Srating" IS NULL OR "Srating" BETWEEN 0 AND 5)`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### Worker

Source: `schema.txt:100`. Proposed model `Worker` maps to `dbo."Worker"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `User_ID` (:102) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Wsalary` (:103) | DECIMAL(18,2) | NOT NULL | NUMERIC(18,2) | `Decimal @db.Decimal(18,2)` | None | None |
| `Wskills` (:104) | NVARCHAR(MAX) | NULL | TEXT | `String? @db.Text` | None | None |
| `Wavailability` (:105) | BIT | NOT NULL | BOOLEAN | `Boolean` | 1 | TRUE |
| `Task_ID` (:106) | INT | NULL | INTEGER | `Int? @db.Integer` | None | None |
| `Assignment_date` (:107) | DATE | NULL | DATE | `DateTime? @db.Date` | None | None |

Constraints (all retain their original names):

- `PK_Worker` (`schema.txt:109`): source `PRIMARY KEY (User_ID)`; proposed target `PRIMARY KEY ("User_ID")`.
- `FK_Worker_UserAccount` (`schema.txt:110`): source `FOREIGN KEY (User_ID) REFERENCES dbo.UserAccount(User_ID)`; proposed target `FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_Worker_Salary` (`schema.txt:113`): source `CHECK (Wsalary >= 0)`; proposed target `CHECK ("Wsalary" >= 0)`.
- `FK_Worker_ProjectTask` (`schema.txt:291`): source `FOREIGN KEY (Task_ID) REFERENCES dbo.ProjectTask(PT_ID)`; proposed target `FOREIGN KEY ("Task_ID") REFERENCES "dbo"."ProjectTask"("PT_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.

Migration consideration: Include the separately declared FK_Worker_ProjectTask. Task_ID and Assignment_date stay nullable; no assignment-history table. Availability maps BIT to Boolean.

### Warehouse

Source: `schema.txt:123`. Proposed model `Warehouse` maps to `dbo."Warehouse"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `WAR_ID` (:125) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `WARname` (:126) | NVARCHAR(150) | NOT NULL | VARCHAR(150) | `String @db.VarChar(150)` | None | None |
| `WARaddress` (:127) | NVARCHAR(500) | NOT NULL | VARCHAR(500) | `String @db.VarChar(500)` | None | None |
| `WARcapacity` (:128) | DECIMAL(18,3) | NOT NULL | NUMERIC(18,3) | `Decimal @db.Decimal(18,3)` | None | None |
| `WARphone` (:129) | NVARCHAR(20) | NULL | VARCHAR(20) | `String? @db.VarChar(20)` | None | None |

Constraints (all retain their original names):

- `PK_Warehouse` (`schema.txt:131`): source `PRIMARY KEY (WAR_ID)`; proposed target `PRIMARY KEY ("WAR_ID")`.
- `CK_Warehouse_Capacity` (`schema.txt:132`): source `CHECK (WARcapacity >= 0)`; proposed target `CHECK ("WARcapacity" >= 0)`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### Material

Source: `schema.txt:137`. Proposed model `Material` maps to `dbo."Material"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `MAT_code` (:139) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `MATname` (:140) | NVARCHAR(200) | NOT NULL | VARCHAR(200) | `String @db.VarChar(200)` | None | None |
| `MATunit_of_measure` (:141) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |

Constraints (all retain their original names):

- `PK_Material` (`schema.txt:143`): source `PRIMARY KEY (MAT_code)`; proposed target `PRIMARY KEY ("MAT_code")`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### WorkRequest

Source: `schema.txt:152`. Proposed model `WorkRequest` maps to `dbo."WorkRequest"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `WR_ID` (:154) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `WRtitle` (:155) | NVARCHAR(200) | NOT NULL | VARCHAR(200) | `String @db.VarChar(200)` | None | None |
| `WRdescription` (:156) | NVARCHAR(MAX) | NOT NULL | TEXT | `String @db.Text` | None | None |
| `WRsite_address` (:157) | NVARCHAR(500) | NOT NULL | VARCHAR(500) | `String @db.VarChar(500)` | None | None |
| `WRsubmission_date` (:158) | DATETIME2(0) | NOT NULL | TIMESTAMP(0) WITHOUT TIME ZONE | `DateTime @db.Timestamp(0)` | None | None |
| `WRstatus` (:159) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Client_id` (:160) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_WorkRequest` (`schema.txt:162`): source `PRIMARY KEY (WR_ID)`; proposed target `PRIMARY KEY ("WR_ID")`.
- `FK_WorkRequest_Client` (`schema.txt:163`): source `FOREIGN KEY (Client_id) REFERENCES dbo.Client(User_ID)`; proposed target `FOREIGN KEY ("Client_id") REFERENCES "dbo"."Client"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### ClientQuotation

Source: `schema.txt:169`. Proposed model `ClientQuotation` maps to `dbo."ClientQuotation"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `CQ_ID` (:171) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `CQissue_date` (:172) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `CQvalid_until_date` (:173) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `CQproposed_total_amount` (:174) | DECIMAL(18,2) | NOT NULL | NUMERIC(18,2) | `Decimal @db.Decimal(18,2)` | None | None |
| `QCsummary` (:175) | NVARCHAR(MAX) | NULL | TEXT | `String? @db.Text` | None | None |
| `QCdecision_status` (:176) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Admin_id` (:177) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Work_request_id` (:178) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_ClientQuotation` (`schema.txt:180`): source `PRIMARY KEY (CQ_ID)`; proposed target `PRIMARY KEY ("CQ_ID")`.
- `FK_ClientQuotation_Administrator` (`schema.txt:181`): source `FOREIGN KEY (Admin_id) REFERENCES dbo.Administrator(User_ID)`; proposed target `FOREIGN KEY ("Admin_id") REFERENCES "dbo"."Administrator"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_ClientQuotation_WorkRequest` (`schema.txt:184`): source `FOREIGN KEY (Work_request_id) REFERENCES dbo.WorkRequest(WR_ID)`; proposed target `FOREIGN KEY ("Work_request_id") REFERENCES "dbo"."WorkRequest"("WR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_ClientQuotation_Amount` (`schema.txt:187`): source `CHECK (CQproposed_total_amount >= 0)`; proposed target `CHECK ("CQproposed_total_amount" >= 0)`.
- `CK_ClientQuotation_Validity` (`schema.txt:189`): source `CHECK (CQvalid_until_date >= CQissue_date)`; proposed target `CHECK ("CQvalid_until_date" >= "CQissue_date")`.

Migration consideration: Preserve the QCsummary/QCdecision_status spelling. Work_request_id is not unique; accepted-sibling checks are transactional service rules.

### CompanyMaterialRequest

Source: `schema.txt:198`. Proposed model `CompanyMaterialRequest` maps to `dbo."CompanyMaterialRequest"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `CMR_ID` (:200) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `CMRclosing_date` (:201) | DATE | NULL | DATE | `DateTime? @db.Date` | None | None |
| `CMRissue_date` (:202) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `CMR_status` (:203) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Admin_id` (:204) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Warehouse_id` (:205) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_CompanyMaterialRequest` (`schema.txt:207`): source `PRIMARY KEY (CMR_ID)`; proposed target `PRIMARY KEY ("CMR_ID")`.
- `FK_CMR_Administrator` (`schema.txt:208`): source `FOREIGN KEY (Admin_id) REFERENCES dbo.Administrator(User_ID)`; proposed target `FOREIGN KEY ("Admin_id") REFERENCES "dbo"."Administrator"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_CMR_Warehouse` (`schema.txt:211`): source `FOREIGN KEY (Warehouse_id) REFERENCES dbo.Warehouse(WAR_ID)`; proposed target `FOREIGN KEY ("Warehouse_id") REFERENCES "dbo"."Warehouse"("WAR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_CMR_Dates` (`schema.txt:214`): source `CHECK ( CMRclosing_date IS NULL OR CMRclosing_date >= CMRissue_date )`; proposed target `CHECK ( "CMRclosing_date" IS NULL OR "CMRclosing_date" >= "CMRissue_date" )`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### Project

Source: `schema.txt:226`. Proposed model `Project` maps to `dbo."Project"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `P_ID` (:228) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `Pname` (:229) | NVARCHAR(200) | NOT NULL | VARCHAR(200) | `String @db.VarChar(200)` | None | None |
| `Plocation` (:230) | NVARCHAR(500) | NOT NULL | VARCHAR(500) | `String @db.VarChar(500)` | None | None |
| `Papproved_budget` (:231) | DECIMAL(18,2) | NOT NULL | NUMERIC(18,2) | `Decimal @db.Decimal(18,2)` | None | None |
| `Pstatus` (:232) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Pcompletion_percent` (:233) | DECIMAL(5,2) | NOT NULL | NUMERIC(5,2) | `Decimal @db.Decimal(5,2)` | 0 | 0 |
| `Pactual_end_date` (:235) | DATE | NULL | DATE | `DateTime? @db.Date` | None | None |
| `Ptarget_date` (:236) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `Pstart_date` (:237) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `Leader_eng_id` (:238) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Assignment_date` (:239) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `Client_quotation_id` (:240) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_Project` (`schema.txt:242`): source `PRIMARY KEY (P_ID)`; proposed target `PRIMARY KEY ("P_ID")`.
- `FK_Project_Engineer` (`schema.txt:243`): source `FOREIGN KEY (Leader_eng_id) REFERENCES dbo.Engineer(User_ID)`; proposed target `FOREIGN KEY ("Leader_eng_id") REFERENCES "dbo"."Engineer"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_Project_ClientQuotation` (`schema.txt:246`): source `FOREIGN KEY (Client_quotation_id) REFERENCES dbo.ClientQuotation(CQ_ID)`; proposed target `FOREIGN KEY ("Client_quotation_id") REFERENCES "dbo"."ClientQuotation"("CQ_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_Project_Budget` (`schema.txt:249`): source `CHECK (Papproved_budget >= 0)`; proposed target `CHECK ("Papproved_budget" >= 0)`.
- `CK_Project_Completion` (`schema.txt:251`): source `CHECK (Pcompletion_percent BETWEEN 0 AND 100)`; proposed target `CHECK ("Pcompletion_percent" BETWEEN 0 AND 100)`.
- `CK_Project_Dates` (`schema.txt:253`): source `CHECK ( Ptarget_date >= Pstart_date AND ( Pactual_end_date IS NULL OR Pactual_end_date >= Pstart_date ) )`; proposed target `CHECK ( "Ptarget_date" >= "Pstart_date" AND ( "Pactual_end_date" IS NULL OR "Pactual_end_date" >= "Pstart_date" ) )`.

Migration consideration: Client_quotation_id is not unique in the source. Do not invent a one-to-one FK/UNIQUE to implement single-use quotation business validation.

### ProjectTask

Source: `schema.txt:268`. Proposed model `ProjectTask` maps to `dbo."ProjectTask"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `PT_ID` (:270) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `PTname` (:271) | NVARCHAR(200) | NOT NULL | VARCHAR(200) | `String @db.VarChar(200)` | None | None |
| `PTdescription` (:272) | NVARCHAR(MAX) | NULL | TEXT | `String? @db.Text` | None | None |
| `PTstart_date` (:273) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `PTdeadline_date` (:274) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `PTtask_status` (:275) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Supervisor_eng_id` (:276) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Project_ID` (:277) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_ProjectTask` (`schema.txt:279`): source `PRIMARY KEY (PT_ID)`; proposed target `PRIMARY KEY ("PT_ID")`.
- `FK_ProjectTask_Engineer` (`schema.txt:280`): source `FOREIGN KEY (Supervisor_eng_id) REFERENCES dbo.Engineer(User_ID)`; proposed target `FOREIGN KEY ("Supervisor_eng_id") REFERENCES "dbo"."Engineer"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_ProjectTask_Project` (`schema.txt:283`): source `FOREIGN KEY (Project_ID) REFERENCES dbo.Project(P_ID)`; proposed target `FOREIGN KEY ("Project_ID") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_ProjectTask_Dates` (`schema.txt:286`): source `CHECK (PTdeadline_date >= PTstart_date)`; proposed target `CHECK ("PTdeadline_date" >= "PTstart_date")`.

Migration consideration: Different named relations for Supervisor_eng_id and the project leader relationship. Completion review is not modeled; BD-05 remains blocked.

### SiteInspection

Source: `schema.txt:301`. Proposed model `SiteInspection` maps to `dbo."SiteInspection"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `SI_ID` (:303) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `SIdate` (:304) | DATETIME2(0) | NOT NULL | TIMESTAMP(0) WITHOUT TIME ZONE | `DateTime @db.Timestamp(0)` | None | None |
| `SIdescription` (:305) | NVARCHAR(MAX) | NOT NULL | TEXT | `String @db.Text` | None | None |
| `SInotes` (:306) | NVARCHAR(MAX) | NULL | TEXT | `String? @db.Text` | None | None |
| `SIestimated_cost` (:307) | DECIMAL(18,2) | NOT NULL | NUMERIC(18,2) | `Decimal @db.Decimal(18,2)` | None | None |
| `SIstatus` (:308) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Cond_Engineer_ID` (:309) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Assignment_date` (:310) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `P_ID` (:311) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_SiteInspection` (`schema.txt:313`): source `PRIMARY KEY (SI_ID)`; proposed target `PRIMARY KEY ("SI_ID")`.
- `FK_SiteInspection_Engineer` (`schema.txt:314`): source `FOREIGN KEY (Cond_Engineer_ID) REFERENCES dbo.Engineer(User_ID)`; proposed target `FOREIGN KEY ("Cond_Engineer_ID") REFERENCES "dbo"."Engineer"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_SiteInspection_Project` (`schema.txt:317`): source `FOREIGN KEY (P_ID) REFERENCES dbo.Project(P_ID)`; proposed target `FOREIGN KEY ("P_ID") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_SiteInspection_Cost` (`schema.txt:320`): source `CHECK (SIestimated_cost >= 0)`; proposed target `CHECK ("SIestimated_cost" >= 0)`.

Migration consideration: P_ID remains NOT NULL. WorkRequestSiteInspection does not authorize creating pre-project inspections.

### Message

Source: `schema.txt:330`. Proposed model `Message` maps to `dbo."Message"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `M_ID` (:332) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `Mbody` (:333) | NVARCHAR(MAX) | NOT NULL | TEXT | `String @db.Text` | None | None |
| `Msubject` (:334) | NVARCHAR(255) | NOT NULL | VARCHAR(255) | `String @db.VarChar(255)` | None | None |
| `Msent_time` (:335) | DATETIME2(0) | NOT NULL | TIMESTAMP(0) WITHOUT TIME ZONE | `DateTime @db.Timestamp(0)` | None | None |
| `Sender_ID` (:336) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Recipient_ID` (:337) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_Message` (`schema.txt:339`): source `PRIMARY KEY (M_ID)`; proposed target `PRIMARY KEY ("M_ID")`.
- `FK_Message_Sender` (`schema.txt:340`): source `FOREIGN KEY (Sender_ID) REFERENCES dbo.UserAccount(User_ID)`; proposed target `FOREIGN KEY ("Sender_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_Message_Recipient` (`schema.txt:343`): source `FOREIGN KEY (Recipient_ID) REFERENCES dbo.UserAccount(User_ID)`; proposed target `FOREIGN KEY ("Recipient_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.

Migration consideration: SQL Server brackets escape Message; actual object name is Message. PostgreSQL uses quoted mixed-case identifier. No persistent read state or Thread_ID.

### Complaint

Source: `schema.txt:349`. Proposed model `Complaint` maps to `dbo."Complaint"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `COM_ID` (:351) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `COMbody` (:352) | NVARCHAR(MAX) | NOT NULL | TEXT | `String @db.Text` | None | None |
| `COMsubject` (:353) | NVARCHAR(255) | NOT NULL | VARCHAR(255) | `String @db.VarChar(255)` | None | None |
| `COMsent_date` (:354) | DATETIME2(0) | NOT NULL | TIMESTAMP(0) WITHOUT TIME ZONE | `DateTime @db.Timestamp(0)` | None | None |
| `COMstatus` (:355) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Comp_User_ID` (:356) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_Complaint` (`schema.txt:358`): source `PRIMARY KEY (COM_ID)`; proposed target `PRIMARY KEY ("COM_ID")`.
- `FK_Complaint_UserAccount` (`schema.txt:359`): source `FOREIGN KEY (Comp_User_ID) REFERENCES dbo.UserAccount(User_ID)`; proposed target `FOREIGN KEY ("Comp_User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### MaterialTransfer

Source: `schema.txt:369`. Proposed model `MaterialTransfer` maps to `dbo."MaterialTransfer"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `MT_ID` (:371) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `MTdate` (:372) | DATETIME2(0) | NOT NULL | TIMESTAMP(0) WITHOUT TIME ZONE | `DateTime @db.Timestamp(0)` | None | None |
| `MTstatus` (:373) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `MTtype` (:374) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Admin_id` (:375) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_MaterialTransfer` (`schema.txt:377`): source `PRIMARY KEY (MT_ID)`; proposed target `PRIMARY KEY ("MT_ID")`.
- `FK_MaterialTransfer_Administrator` (`schema.txt:378`): source `FOREIGN KEY (Admin_id) REFERENCES dbo.Administrator(User_ID)`; proposed target `FOREIGN KEY ("Admin_id") REFERENCES "dbo"."Administrator"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.

Migration consideration: MTtype/MTstatus remain varchar(50), not PostgreSQL enums. Route validation and posting decisions are BD-02/03.

### SupplierOffer

Source: `schema.txt:388`. Proposed model `SupplierOffer` maps to `dbo."SupplierOffer"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `SO_ID` (:390) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `SOsubmission_date` (:391) | DATETIME2(0) | NOT NULL | TIMESTAMP(0) WITHOUT TIME ZONE | `DateTime @db.Timestamp(0)` | None | None |
| `SOstatus` (:392) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `SOvalidity_days` (:393) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Supplier_id` (:394) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Company_material_request_id` (:395) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_SupplierOffer` (`schema.txt:397`): source `PRIMARY KEY (SO_ID)`; proposed target `PRIMARY KEY ("SO_ID")`.
- `FK_SupplierOffer_Supplier` (`schema.txt:398`): source `FOREIGN KEY (Supplier_id) REFERENCES dbo.Supplier(User_ID)`; proposed target `FOREIGN KEY ("Supplier_id") REFERENCES "dbo"."Supplier"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_SupplierOffer_CMR` (`schema.txt:401`): source `FOREIGN KEY (Company_material_request_id) REFERENCES dbo.CompanyMaterialRequest(CMR_ID)`; proposed target `FOREIGN KEY ("Company_material_request_id") REFERENCES "dbo"."CompanyMaterialRequest"("CMR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_SupplierOffer_Validity` (`schema.txt:404`): source `CHECK (SOvalidity_days >= 0)`; proposed target `CHECK ("SOvalidity_days" >= 0)`.

Migration consideration: No implicit uniqueness for supplier/CMR or automatic CMR close/winner constraint. Preserve existing FK cardinality.

### Payment

Source: `schema.txt:413`. Proposed model `Payment` maps to `dbo."Payment"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `PAY_ref` (:415) | NVARCHAR(100) | NOT NULL | VARCHAR(100) | `String @db.VarChar(100)` | None | None |
| `PAYamount` (:416) | DECIMAL(18,2) | NOT NULL | NUMERIC(18,2) | `Decimal @db.Decimal(18,2)` | None | None |
| `PAYdate` (:417) | DATETIME2(0) | NOT NULL | TIMESTAMP(0) WITHOUT TIME ZONE | `DateTime @db.Timestamp(0)` | None | None |
| `PAYstatus` (:418) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `PAYvalidation_link` (:419) | NVARCHAR(2048) | NULL | VARCHAR(2048) | `String? @db.VarChar(2048)` | None | None |
| `Supplier_offer_id` (:420) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Admin_id` (:421) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Verification_date` (:422) | DATETIME2(0) | NULL | TIMESTAMP(0) WITHOUT TIME ZONE | `DateTime? @db.Timestamp(0)` | None | None |

Constraints (all retain their original names):

- `PK_Payment` (`schema.txt:424`): source `PRIMARY KEY (PAY_ref)`; proposed target `PRIMARY KEY ("PAY_ref")`.
- `FK_Payment_SupplierOffer` (`schema.txt:425`): source `FOREIGN KEY (Supplier_offer_id) REFERENCES dbo.SupplierOffer(SO_ID)`; proposed target `FOREIGN KEY ("Supplier_offer_id") REFERENCES "dbo"."SupplierOffer"("SO_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_Payment_Administrator` (`schema.txt:428`): source `FOREIGN KEY (Admin_id) REFERENCES dbo.Administrator(User_ID)`; proposed target `FOREIGN KEY ("Admin_id") REFERENCES "dbo"."Administrator"("User_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_Payment_Amount` (`schema.txt:431`): source `CHECK (PAYamount >= 0)`; proposed target `CHECK ("PAYamount" >= 0)`.

Migration consideration: Admin_id remains NOT NULL and means Verified By Admin. Verification_date stays nullable. No Created_By_Admin relationship; BD-01 blocks pre-verification writes.

### ProjectMaterialRequest

Source: `schema.txt:440`. Proposed model `ProjectMaterialRequest` maps to `dbo."ProjectMaterialRequest"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `PMR_ID` (:442) | INT | NOT NULL | INTEGER | `Int @db.Integer` | IDENTITY(1,1) | GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) |
| `PMRstatus` (:443) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `PMRpriority` (:444) | NVARCHAR(30) | NOT NULL | VARCHAR(30) | `String @db.VarChar(30)` | None | None |
| `PMRdate` (:445) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `PMRnotes` (:446) | NVARCHAR(MAX) | NULL | TEXT | `String? @db.Text` | None | None |
| `PMRneeded_by_date` (:447) | DATE | NOT NULL | DATE | `DateTime @db.Date` | None | None |
| `Project_ID` (:448) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_ProjectMaterialRequest` (`schema.txt:450`): source `PRIMARY KEY (PMR_ID)`; proposed target `PRIMARY KEY ("PMR_ID")`.
- `FK_PMR_Project` (`schema.txt:451`): source `FOREIGN KEY (Project_ID) REFERENCES dbo.Project(P_ID)`; proposed target `FOREIGN KEY ("Project_ID") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_PMR_Dates` (`schema.txt:454`): source `CHECK (PMRneeded_by_date >= PMRdate)`; proposed target `CHECK ("PMRneeded_by_date" >= "PMRdate")`.

Migration consideration: Independent of MaterialTransfer. No transfer ID, fulfillment-line quantities or implicit stock effects.

### WorkRequestSiteInspection

Source: `schema.txt:463`. Proposed model `WorkRequestSiteInspection` maps to `dbo."WorkRequestSiteInspection"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `SI_ID` (:465) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `WR_ID` (:466) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_WorkRequestSiteInspection` (`schema.txt:468`): source `PRIMARY KEY (SI_ID, WR_ID)`; proposed target `PRIMARY KEY ("SI_ID", "WR_ID")`.
- `FK_WRSI_SiteInspection` (`schema.txt:471`): source `FOREIGN KEY (SI_ID) REFERENCES dbo.SiteInspection(SI_ID)`; proposed target `FOREIGN KEY ("SI_ID") REFERENCES "dbo"."SiteInspection"("SI_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_WRSI_WorkRequest` (`schema.txt:475`): source `FOREIGN KEY (WR_ID) REFERENCES dbo.WorkRequest(WR_ID)`; proposed target `FOREIGN KEY ("WR_ID") REFERENCES "dbo"."WorkRequest"("WR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### OfferContainsMaterial

Source: `schema.txt:485`. Proposed model `OfferContainsMaterial` maps to `dbo."OfferContainsMaterial"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `Supplier_offer_id` (:487) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Material_code` (:488) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Qty` (:489) | DECIMAL(18,3) | NOT NULL | NUMERIC(18,3) | `Decimal @db.Decimal(18,3)` | None | None |
| `Unit_Price` (:490) | DECIMAL(18,2) | NOT NULL | NUMERIC(18,2) | `Decimal @db.Decimal(18,2)` | None | None |

Constraints (all retain their original names):

- `PK_OfferContainsMaterial` (`schema.txt:492`): source `PRIMARY KEY (Supplier_offer_id, Material_code)`; proposed target `PRIMARY KEY ("Supplier_offer_id", "Material_code")`.
- `FK_OCM_SupplierOffer` (`schema.txt:495`): source `FOREIGN KEY (Supplier_offer_id) REFERENCES dbo.SupplierOffer(SO_ID)`; proposed target `FOREIGN KEY ("Supplier_offer_id") REFERENCES "dbo"."SupplierOffer"("SO_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_OCM_Material` (`schema.txt:499`): source `FOREIGN KEY (Material_code) REFERENCES dbo.Material(MAT_code)`; proposed target `FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_OCM_Qty` (`schema.txt:503`): source `CHECK (Qty > 0)`; proposed target `CHECK ("Qty" > 0)`.
- `CK_OCM_UnitPrice` (`schema.txt:506`): source `CHECK (Unit_Price >= 0)`; proposed target `CHECK ("Unit_Price" >= 0)`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### CompanyRequestContainsMaterial

Source: `schema.txt:515`. Proposed model `CompanyRequestContainsMaterial` maps to `dbo."CompanyRequestContainsMaterial"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `Company_material_request_id` (:517) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Material_code` (:518) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Target_unit_price` (:519) | DECIMAL(18,2) | NOT NULL | NUMERIC(18,2) | `Decimal @db.Decimal(18,2)` | None | None |

Constraints (all retain their original names):

- `PK_CompanyRequestContainsMaterial` (`schema.txt:521`): source `PRIMARY KEY (Company_material_request_id, Material_code)`; proposed target `PRIMARY KEY ("Company_material_request_id", "Material_code")`.
- `FK_CRCM_CMR` (`schema.txt:524`): source `FOREIGN KEY (Company_material_request_id) REFERENCES dbo.CompanyMaterialRequest(CMR_ID)`; proposed target `FOREIGN KEY ("Company_material_request_id") REFERENCES "dbo"."CompanyMaterialRequest"("CMR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_CRCM_Material` (`schema.txt:528`): source `FOREIGN KEY (Material_code) REFERENCES dbo.Material(MAT_code)`; proposed target `FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_CRCM_TargetPrice` (`schema.txt:532`): source `CHECK (Target_unit_price >= 0)`; proposed target `CHECK ("Target_unit_price" >= 0)`.

Migration consideration: Only Target_unit_price exists; do not add requested quantity.

### PaymentProject

Source: `schema.txt:541`. Proposed model `PaymentProject` maps to `dbo."PaymentProject"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `PAY_ref` (:543) | NVARCHAR(100) | NOT NULL | VARCHAR(100) | `String @db.VarChar(100)` | None | None |
| `Project_ID` (:544) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_PaymentProject` (`schema.txt:546`): source `PRIMARY KEY (PAY_ref)`; proposed target `PRIMARY KEY ("PAY_ref")`.
- `FK_PaymentProject_Payment` (`schema.txt:548`): source `FOREIGN KEY (PAY_ref) REFERENCES dbo.Payment(PAY_ref)`; proposed target `FOREIGN KEY ("PAY_ref") REFERENCES "dbo"."Payment"("PAY_ref") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_PaymentProject_Project` (`schema.txt:552`): source `FOREIGN KEY (Project_ID) REFERENCES dbo.Project(P_ID)`; proposed target `FOREIGN KEY ("Project_ID") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.

Migration consideration: PAY_ref alone is the PK; the link is optional from Payment but Project_ID is required in an existing row. Do not make a composite PK or a many-project link.

### ProjectMaterialRequestsMaterial

Source: `schema.txt:562`. Proposed model `ProjectMaterialRequestsMaterial` maps to `dbo."ProjectMaterialRequestsMaterial"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `Project_material_request_id` (:564) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Material_code` (:565) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Quantity` (:566) | DECIMAL(18,3) | NOT NULL | NUMERIC(18,3) | `Decimal @db.Decimal(18,3)` | None | None |

Constraints (all retain their original names):

- `PK_ProjectMaterialRequestsMaterial` (`schema.txt:568`): source `PRIMARY KEY (Project_material_request_id, Material_code)`; proposed target `PRIMARY KEY ("Project_material_request_id", "Material_code")`.
- `FK_PMRM_ProjectMaterialRequest` (`schema.txt:571`): source `FOREIGN KEY (Project_material_request_id) REFERENCES dbo.ProjectMaterialRequest(PMR_ID)`; proposed target `FOREIGN KEY ("Project_material_request_id") REFERENCES "dbo"."ProjectMaterialRequest"("PMR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_PMRM_Material` (`schema.txt:575`): source `FOREIGN KEY (Material_code) REFERENCES dbo.Material(MAT_code)`; proposed target `FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_PMRM_Quantity` (`schema.txt:579`): source `CHECK (Quantity > 0)`; proposed target `CHECK ("Quantity" > 0)`.

Migration consideration: Composite PK retains original column order. Quantity is requested quantity, not a delivery ledger.

### WarehouseMaterial

Source: `schema.txt:588`. Proposed model `WarehouseMaterial` maps to `dbo."WarehouseMaterial"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `Warehouse_id` (:590) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Material_code` (:591) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Available_Quantity` (:592) | DECIMAL(18,3) | NOT NULL | NUMERIC(18,3) | `Decimal @db.Decimal(18,3)` | None | None |

Constraints (all retain their original names):

- `PK_WarehouseMaterial` (`schema.txt:594`): source `PRIMARY KEY (Warehouse_id, Material_code)`; proposed target `PRIMARY KEY ("Warehouse_id", "Material_code")`.
- `FK_WM_Warehouse` (`schema.txt:597`): source `FOREIGN KEY (Warehouse_id) REFERENCES dbo.Warehouse(WAR_ID)`; proposed target `FOREIGN KEY ("Warehouse_id") REFERENCES "dbo"."Warehouse"("WAR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_WM_Material` (`schema.txt:601`): source `FOREIGN KEY (Material_code) REFERENCES dbo.Material(MAT_code)`; proposed target `FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_WM_Quantity` (`schema.txt:605`): source `CHECK (Available_Quantity >= 0)`; proposed target `CHECK ("Available_Quantity" >= 0)`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### TransferringDetails

Source: `schema.txt:614`. Proposed model `TransferringDetails` maps to `dbo."TransferringDetails"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `Material_transfer_ID` (:616) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Source_project` (:617) | INT | NULL | INTEGER | `Int? @db.Integer` | None | None |
| `Destination_project` (:618) | INT | NULL | INTEGER | `Int? @db.Integer` | None | None |
| `Involved_warehouse_id` (:619) | INT | NULL | INTEGER | `Int? @db.Integer` | None | None |

Constraints (all retain their original names):

- `PK_TransferringDetails` (`schema.txt:621`): source `PRIMARY KEY (Material_transfer_ID)`; proposed target `PRIMARY KEY ("Material_transfer_ID")`.
- `FK_TD_MaterialTransfer` (`schema.txt:624`): source `FOREIGN KEY (Material_transfer_ID) REFERENCES dbo.MaterialTransfer(MT_ID)`; proposed target `FOREIGN KEY ("Material_transfer_ID") REFERENCES "dbo"."MaterialTransfer"("MT_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_TD_SourceProject` (`schema.txt:628`): source `FOREIGN KEY (Source_project) REFERENCES dbo.Project(P_ID)`; proposed target `FOREIGN KEY ("Source_project") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_TD_DestinationProject` (`schema.txt:632`): source `FOREIGN KEY (Destination_project) REFERENCES dbo.Project(P_ID)`; proposed target `FOREIGN KEY ("Destination_project") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_TD_Warehouse` (`schema.txt:636`): source `FOREIGN KEY (Involved_warehouse_id) REFERENCES dbo.Warehouse(WAR_ID)`; proposed target `FOREIGN KEY ("Involved_warehouse_id") REFERENCES "dbo"."Warehouse"("WAR_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.

Migration consideration: Shared PK/FK gives zero-or-one details row per header. Three nullable route FKs remain independent; approved route combinations are service validation, not a pre-existing CHECK.

### TransferredMaterials

Source: `schema.txt:646`. Proposed model `TransferredMaterials` maps to `dbo."TransferredMaterials"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `Material_transfer_ID` (:648) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Material_code` (:649) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Quantity` (:650) | DECIMAL(18,3) | NOT NULL | NUMERIC(18,3) | `Decimal @db.Decimal(18,3)` | None | None |

Constraints (all retain their original names):

- `PK_TransferredMaterials` (`schema.txt:652`): source `PRIMARY KEY (Material_transfer_ID, Material_code)`; proposed target `PRIMARY KEY ("Material_transfer_ID", "Material_code")`.
- `FK_TM_MaterialTransfer` (`schema.txt:655`): source `FOREIGN KEY (Material_transfer_ID) REFERENCES dbo.MaterialTransfer(MT_ID)`; proposed target `FOREIGN KEY ("Material_transfer_ID") REFERENCES "dbo"."MaterialTransfer"("MT_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_TM_Material` (`schema.txt:659`): source `FOREIGN KEY (Material_code) REFERENCES dbo.Material(MAT_code)`; proposed target `FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_TM_Quantity` (`schema.txt:663`): source `CHECK (Quantity > 0)`; proposed target `CHECK ("Quantity" > 0)`.

Migration consideration: Retain every scalar, required/optional relationship and named constraint; do not infer new status enums, fields or delete cascades.

### ProjectStock

Source: `schema.txt:672`. Proposed model `ProjectStock` maps to `dbo."ProjectStock"`.

| Source column (line) | Source type | Nullable | Target SQL type | Prisma scalar | Source default/identity | Target default/generation |
| --- | --- | --- | --- | --- | --- | --- |
| `Project_ID` (:674) | INT | NOT NULL | INTEGER | `Int @db.Integer` | None | None |
| `Material_code` (:675) | NVARCHAR(50) | NOT NULL | VARCHAR(50) | `String @db.VarChar(50)` | None | None |
| `Allocated_Quantity` (:676) | DECIMAL(18,3) | NOT NULL | NUMERIC(18,3) | `Decimal @db.Decimal(18,3)` | None | None |
| `Consumed_Quantity` (:677) | DECIMAL(18,3) | NOT NULL | NUMERIC(18,3) | `Decimal @db.Decimal(18,3)` | None | None |

Constraints (all retain their original names):

- `PK_ProjectStock` (`schema.txt:679`): source `PRIMARY KEY (Project_ID, Material_code)`; proposed target `PRIMARY KEY ("Project_ID", "Material_code")`.
- `FK_PS_Project` (`schema.txt:682`): source `FOREIGN KEY (Project_ID) REFERENCES dbo.Project(P_ID)`; proposed target `FOREIGN KEY ("Project_ID") REFERENCES "dbo"."Project"("P_ID") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `FK_PS_Material` (`schema.txt:686`): source `FOREIGN KEY (Material_code) REFERENCES dbo.Material(MAT_code)`; proposed target `FOREIGN KEY ("Material_code") REFERENCES "dbo"."Material"("MAT_code") ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`.
- `CK_PS_AllocatedQuantity` (`schema.txt:690`): source `CHECK (Allocated_Quantity >= 0)`; proposed target `CHECK ("Allocated_Quantity" >= 0)`.
- `CK_PS_ConsumedQuantity` (`schema.txt:693`): source `CHECK (Consumed_Quantity >= 0)`; proposed target `CHECK ("Consumed_Quantity" >= 0)`.

Migration consideration: The two source CHECKs separately require nonnegative quantities; consumed <= allocated is an application invariant, not a third source CHECK.

## Repeatable implementation and verification procedure

1. Freeze a manifest keyed by (schema, table, column/constraint), containing source line, names, ordinal, type bounds, nullability, defaults and identity/PK/FK/check definitions. Store the automated verifier under `backend/scripts/verify-schema.ts` only in implementation.
2. Create all 29 scalar models plus explicit relations and named mappings. Validate/generate Prisma; create-only the initial migration against a new development database and isolated shadow database. Review SQL before it runs; include all 25 named source CHECKs.
3. Apply committed migration files to an empty disposable PostgreSQL test database with migrate deploy. Compare information_schema.columns and pg_catalog constraints, index key order, FK actions/deferrability and sequence/identity metadata with the source manifest. Count business models separately from Prisma migration metadata.
4. For each of the 46 FKs, attempt one invalid child insert plus parent update/delete while referenced, asserting SQLSTATE 23503. For all 29 PKs and Uemail UNIQUE, attempt duplicates (23505); for seven composite PKs verify duplicate full tuple fails while a different valid tuple succeeds.
5. For every CHECK listed above, insert a boundary-valid and boundary-invalid row with otherwise-valid required values/FKs; assert 23514 only for the invalid case. Include nullable branches for rating, date and actual-end checks. NOT NULL probes use 23502. Roll back fixture transactions.
6. Verify four defaults by omitting those columns and reading actual stored values; test all 13 identities for start/increment, explicit-ID policy, duplicate/restart-safe behavior and sequence generation using new synthetic fixtures in a disposable DB. Do not synchronize identities against SQL Server records.
7. Test Arabic/Unicode length, source/target key equality, quoted names, full numeric precision, date ranges, whole-second rounding and all owner-approved timezone/transport decisions. A count-only pass cannot close these semantic gates.
8. Static parity results are recorded in [PostgreSQL-Schema-Verification.md](../../Database/PostgreSQL-Schema-Verification.md). Record live execution results in `docs/Database/PostgreSQL-Schema-Migration-Report.md` only after running `prisma migrate deploy`, `verify:schema -- --live`, and SQLSTATE boundary probes against a provisioned empty PostgreSQL 17 instance. Current live PostgreSQL runtime verification status remains **BLOCKED / NOT RUN** (no local PostgreSQL 17 or Docker runtime).

## Confirmed schema-only boundary and completion criteria

Keep SQL Server and its records untouched. Deliver the complete PostgreSQL schema, Prisma models and repeatable migrations applied to an empty target database, with structural and behavioral verification of all approved schema objects. Do not create an ETL/export/import workstream, copy records or sequence positions, or require data-transfer/cutover evidence for acceptance. The presence or absence of existing SQL Server rows does not change scope or block schema conversion. Use only new synthetic fixtures for constraint, identity, transaction and API tests. No migration or database mutation is executed during this documentation update.

Related decisions: [BUSINESS-DECISIONS-REGISTER.md](BUSINESS-DECISIONS-REGISTER.md); exact release gates: [TESTING-AND-ACCEPTANCE-PLAN.md](TESTING-AND-ACCEPTANCE-PLAN.md).
