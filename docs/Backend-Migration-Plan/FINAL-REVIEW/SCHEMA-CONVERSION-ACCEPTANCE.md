# WASLA — PostgreSQL Schema Conversion Acceptance Criteria

**Audit Date:** 2026-12-01 (Africa/Cairo)  
**Authoritative Source:** `schema.txt` (SHA-256: `7914ff5e0a699fc5bc8514e0e70c2429ae59fc10222e9d8fa1a885642c11662a`)  
**Conversion Pipeline:** `SQL Server schema (schema.txt) → PostgreSQL 17 schema (dbo.*) → Version-controlled Prisma 7 migrations → Empty PostgreSQL database`  
**Current Execution Status:** **NOT RUN** (documentation phase only; no Prisma schema, migrations, or PostgreSQL database have been created).

---

## 1. Scope Boundary — Schema Conversion Only

### Required
Convert the **complete approved 29-business-table SQL Server schema** defined in `schema.txt` into PostgreSQL with full structural and behavioral parity:
- PostgreSQL-compatible DDL in physical schema `dbo` with quoted original identifiers.
- Complete Prisma schema (`backend/prisma/schema.prisma`) with all 29 models, explicit named relations, `relationMode = "foreignKeys"`, and `onDelete: NoAction` / `onUpdate: NoAction`.
- Version-controlled Prisma migrations (`backend/prisma/migrations/`) customized via `--create-only` to include all 25 named SQL `CHECK` constraints, identity clauses, defaults, and approved collation/timestamp conventions.
- Automated structural and behavioral verification (`backend/scripts/verify-schema.ts` + `backend/tests/integration/database/`).
- Repeatable initialization of an **empty** PostgreSQL database via `npx prisma migrate deploy`.

### Explicitly Excluded (Not Required and Not an Acceptance Gate)
- **Existing SQL Server record migration is strictly excluded.**
- Do **not** build, execute, or require:
  - ETL jobs or data transfer pipelines.
  - SQL Server data dumps, exports, or imports.
  - Legacy record transformation or sequence-value copying from `WASLA_DB`.
  - Cross-database record-count or row-checksum reconciliation.
- Synthetic development and test fixtures must be generated independently for testing and must never be exported from SQL Server.
- `schema.txt` and the local SQL Server `WASLA_DB` instance must remain completely unchanged.

---

## 2. Authoritative Object Parity Checklist

Acceptance requires **exact zero-drift parity** against `schema.txt`:

| Schema Object Category | Required Count | Exact Acceptance Rule |
| --- | ---: | --- |
| Business Tables | **29** | Exact quoted names in `dbo.*`. Exclude SQL Server `sysdiagrams`. Count Prisma `_prisma_migrations` separately as infrastructure, never as a 30th business table. |
| Columns | **151** | Exact column names, nullability (`NOT NULL` / `NULL`), type family, length, and precision/scale across all 29 tables. |
| Primary Keys | **29** | Every table retains its exact `PK_*` constraint name and key column(s). |
| Composite Primary Keys | **7** | Exact ordered column tuples for `WorkRequestSiteInspection (SI_ID, WR_ID)`, `OfferContainsMaterial (Supplier_offer_id, Material_code)`, `CompanyRequestContainsMaterial (Company_material_request_id, Material_code)`, `ProjectMaterialRequestsMaterial (Project_material_request_id, Material_code)`, `WarehouseMaterial (Warehouse_id, Material_code)`, `TransferredMaterials (Material_transfer_ID, Material_code)`, and `ProjectStock (Project_ID, Material_code)`. |
| Non-PK `UNIQUE` Constraints | **1** | `UQ_UserAccount_Email` on `dbo."UserAccount"("Uemail")`. **Zero** invented `UNIQUE` constraints (e.g., do not make `Project.Client_quotation_id`, `ClientQuotation.Work_request_id`, or `SupplierOffer` unique). |
| Foreign Keys | **46** | All 46 named `FK_*` constraints (including `FK_Worker_ProjectTask` from `ALTER TABLE dbo.Worker` at `schema.txt:291`), all configured `ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`. Zero implicit Prisma `CASCADE` or `SET NULL`. |
| Named `CHECK` Constraints | **25** | All 25 named `CK_*` predicates enforced at the PostgreSQL database layer inside versioned migration SQL (never validation-only). |
| Identity Columns | **13** | All 13 source `INT IDENTITY(1,1)` keys (`User_ID`, `WAR_ID`, `WR_ID`, `CQ_ID`, `CMR_ID`, `P_ID`, `PT_ID`, `SI_ID`, `M_ID`, `COM_ID`, `MT_ID`, `SO_ID`, `PMR_ID`) mapped to reviewed PostgreSQL identity behavior (`GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1)`). |
| Column Defaults | **4** | Exact four defaults only: `UserAccount.Ucreation_date` (wall-clock `timestamp(0)` per `BD-11`), `UserAccount.Uacc_status` (`'Pending'`), `Worker.Wavailability` (`TRUE`), `Project.Pcompletion_percent` (`0`). Zero invented database defaults. |

---

## 3. Data Type, Precision, and Semantic Parity Criteria

| SQL Server Type | Target PostgreSQL Type | Prisma Scalar & Native Type | Required Verification Proof |
| --- | --- | --- | --- |
| `INT` | `INTEGER` | `Int @db.Integer` | 32-bit signed min/max bounds; numeric JSON IDs. |
| `BIT` | `BOOLEAN` | `Boolean` | `true`/`false` semantics matching `1`/`0`; default `Wavailability = TRUE`. |
| `NVARCHAR(n)` | `VARCHAR(n)` | `String @db.VarChar(n)` | Exact length `n`, Arabic & astral Unicode roundtrip, and `BD-12` collation/equality proof for `Uemail`, `MAT_code`, and `PAY_ref`. |
| `NVARCHAR(MAX)` | `TEXT` | `String @db.Text` | Large Unicode payload roundtrip without arbitrary truncation. |
| `DECIMAL(p,s)` | `NUMERIC(p,s)` | `Decimal @db.Decimal(p,s)` | Exact precision/scale (`(18,2)`, `(18,3)`, `(5,2)`, `(3,2)`) with zero floating-point drift; `BD-13` contract proof. |
| `DATETIME2(0)` | `TIMESTAMP(0) WITHOUT TIME ZONE` | `DateTime @db.Timestamp(0)` | Whole-second precision, zero implied offset, session timezone aligned with approved `BD-11`. |
| `DATE` | `DATE` | `DateTime @db.Date` | Calendar `YYYY-MM-DD` roundtrip with zero local-midnight shift across timezones. |

---

## 4. Preserved Source Permissiveness (Do Not Over-Constrain DDL)

To maintain faithful schema conversion without unauthorized model changes, direct-database tests must **preserve** where `schema.txt` intentionally relies on application/service enforcement rather than SQL constraints:
- `dbo."UserAccount"."Uacc_status"` has **no** SQL status `CHECK` constraint (enforced strictly at service layer as `Active` / `Inactive` / `Pending`).
- `dbo."ProjectStock"` enforces `Allocated_Quantity >= 0` and `Consumed_Quantity >= 0` separately; `Consumed_Quantity <= Allocated_Quantity` is enforced at the service layer (not a 3rd SQL `CHECK`).
- `dbo."TransferringDetails"` has three nullable route FKs and **no** SQL route-combination `CHECK` (exact 3 internal route rules enforced in service validation).
- `dbo."Project"."Client_quotation_id"` is **not** `UNIQUE` (one-project-per-accepted-quotation is enforced transactionally in service logic).
- `dbo."UserAccount"` subtypes (`Administrator`, `Engineer`, `Client`, `Supplier`, `Worker`) have **no** SQL disjointness trigger (subtype exclusivity enforced in service logic).

---

## 5. Mandatory Automated Verification Gates (Phase 2 Exit Criteria)

No schema conversion milestone may be declared complete on object counts alone. All of the following must pass against a **fresh, empty, disposable PostgreSQL 17 database**:

1. **Source Manifest & Catalog Parity (`DB-01` – `DB-04`):**
   - `npx prisma validate` and `npx prisma generate` succeed with zero errors.
   - `npx prisma migrate deploy` runs cleanly from an empty database (no `prisma db push` substitution).
   - `npm run verify:schema` compares `information_schema.columns` and `pg_catalog` (`pg_constraint`, `pg_index`, `pg_attribute`, `pg_class`) against the frozen `schema.txt` manifest with zero unexplained drift.
2. **Primary Key & Unique Constraint Behavior (`SQLSTATE 23505`):**
   - Duplicate insert probe fails with `23505` for all **29** PKs (including full-tuple duplicate failure and distinct-tuple success on all **7** composite PKs) and for `UQ_UserAccount_Email`.
3. **Foreign Key Restrictive Behavior (`SQLSTATE 23503`):**
   - For every one of the **46** FKs: invalid child insert fails (`23503`), and referenced parent `DELETE` and key `UPDATE` fail (`23503`) proving `NO ACTION` / `NOT DEFERRABLE`.
4. **All 25 Named `CHECK` Constraints (`SQLSTATE 23514`):**
   - Boundary-valid insert succeeds and boundary-invalid insert fails with `23514` naming the exact `CK_*` constraint for all 25 constraints, including `NULL` branches on `CK_Supplier_Rating`, `CK_CMR_Dates`, and `CK_Project_Dates`.
5. **Nullability (`SQLSTATE 23502`), Defaults, and Identities:**
   - Required-column omission probes fail with `23502`.
   - Omitting the **4** defaulted columns yields exact expected database-populated values.
   - All **13** identity columns verify `START WITH 1 INCREMENT BY 1` and explicit-ID override behavior using synthetic test fixtures only.
6. **Semantic & Transactional Proofs (`BD-11`, `BD-12`, `BD-13`, `DB-10`):**
   - Case/accent/trailing-space equality probes on `Uemail`, `MAT_code`, and `PAY_ref` match approved `BD-12`.
   - Timestamp/date/decimal boundary probes match approved `BD-11` and `BD-13`.
   - Injected multi-table write failure rolls back atomically with zero orphan headers or lines.
7. **Schema-Only Integrity Proof (`DB-11`):**
   - `schema.txt` SHA-256 remains identical to `7914ff5e0a699fc5bc8514e0e70c2429ae59fc10222e9d8fa1a885642c11662a`.
   - Local SQL Server `WASLA_DB` untouched; zero ETL or record-copy scripts exist.
   - Full execution evidence (versions, migration checksums, commands, pass/fail output) is recorded in `docs/Database/PostgreSQL-Schema-Migration-Report.md` only after real execution.
