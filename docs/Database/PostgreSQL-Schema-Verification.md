# WASLA — PostgreSQL Schema Verification Report

**Date:** 2026-12-01 (Africa/Cairo)  
**Authoritative Source:** `schema.txt` (SHA-256: `7914ff5e0a699fc5bc8514e0e70c2429ae59fc10222e9d8fa1a885642c11662a`)  
**Target Stack:** PostgreSQL 17 (`dbo` schema) + Prisma `7.10.1` (`prisma.config.ts` + `@prisma/adapter-pg`)  
**Scope:** Complete schema conversion only — **empty PostgreSQL database initialization; existing SQL Server record migration is excluded**.

> **Development Baseline Status:** Published to main as the approved PERN development baseline. Live PostgreSQL 17 migration verification and BD-11/BD-12 approval remain pending. This baseline is not yet production-database verified.

### Status Separation
- **Completed:** PostgreSQL schema conversion artifacts (`prisma/schema.prisma`, `prisma.config.ts`), PostgreSQL migration SQL (`20261201000000_initial_wasla/migration.sql`), static schema parity verification (`npm run verify:schema`: PASS, 0 discrepancies), `prisma validate`, and `prisma generate`.
- **Pending Backend Team Verification (NOT RUN / BLOCKED locally):** PostgreSQL 17 runtime provisioning, applying migrations to an empty PostgreSQL 17 database (`prisma migrate deploy`), live schema catalog verification (`verify:schema -- --live`), `SQLSTATE` constraint probes, identity generation verification, and integration tests requiring PostgreSQL.
- **Owner Decisions Still Open:** `BD-11` (timestamp/timezone convention) and `BD-12` (collation/string equality) remain explicitly unresolved; provisional mappings in `schema.prisma` and `migration.sql` must not be treated as finalized production database semantics without owner approval.

---

## 1. Execution Status Summary (Generated vs. Validated vs. Runtime-Verified)

| Stage | Artifact / Command | Status | Exact Evidence |
| --- | --- | --- | --- |
| **1. Schema Artifacts Generated** | `backend/prisma/schema.prisma`, `backend/prisma.config.ts`, `backend/prisma/migrations/migration_lock.toml`, `backend/prisma/migrations/20261201000000_initial_wasla/migration.sql` | **GENERATED** | All 29 models, 151 columns, 29 PKs (7 composite), 46 FKs (`NoAction`), 25 named `CHECK` constraints, 1 non-PK `UNIQUE`, 13 identities, and 4 defaults implemented. |
| **2. Prisma Schema Validation** | `npm run prisma:validate` (`prisma validate`) | **STATICALLY VALIDATED (PASS)** | `Loaded Prisma config from prisma.config.ts. The schema at prisma\schema.prisma is valid.` |
| **3. Prisma Client Generation** | `npm run prisma:generate` (`prisma generate`) | **GENERATED & VALIDATED (PASS)** | `Generated Prisma Client (7.10.1) to .\src\generated\prisma` (strict TypeScript build passes with `@prisma/adapter-pg`). |
| **4. Source ↔ Prisma ↔ Migration Parity** | `npm run verify:schema` (`tsx scripts/verify-schema.ts`) | **STATICALLY VALIDATED (PASS — 0 discrepancies)** | Automated parser verified 100% object parity across `schema.txt`, `prisma/schema.prisma`, and `migration.sql`. |
| **5. Live PostgreSQL 17 Runtime Verification** | `npx prisma migrate deploy` + `npm run verify:schema -- --live` + `SQLSTATE` probes (`23505`, `23503`, `23514`, `23502`) | **BLOCKED (NOT RUN)** | Neither PostgreSQL 17 nor Docker is installed locally (`psql`, `postgres`, `pg_isready`, `docker` unavailable on machine). Do **not** claim runtime execution or constraint enforcement in a live PostgreSQL instance until provisioned and run. |

---

## 2. Exact Parity Matrix (`schema.txt` ↔ `prisma/schema.prisma` ↔ `migration.sql`)

| Object Category | `schema.txt` | `prisma/schema.prisma` | `migration.sql` | Verification Status |
| --- | ---: | ---: | ---: | --- |
| Business Tables (`dbo.*`) | 29 | 29 models | 29 `CREATE TABLE` | **Static Parity PASS** |
| Columns | 151 | 151 scalar fields | 151 column definitions | **Static Parity PASS** |
| Primary Keys | 29 | 29 (`@id` / `@@id`) | 29 `CONSTRAINT "PK_*"` | **Static Parity PASS** |
| Composite Primary Keys | 7 (ordered) | 7 (exact field order) | 7 (exact column order) | **Static Parity PASS** |
| Non-PK `UNIQUE` Constraints | 1 (`UQ_UserAccount_Email`) | 1 (`@unique`) | 1 `CONSTRAINT "UQ_UserAccount_Email"` | **Static Parity PASS** |
| Foreign Keys | 46 (incl. `FK_Worker_ProjectTask`) | 46 (`NoAction` / `NoAction`) | 46 `ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE` | **Static Parity PASS** |
| Named `CHECK` Constraints | 25 | Enforced in migration SQL | 25 `CONSTRAINT "CK_*" CHECK (...)` | **Static Parity PASS** |
| `IDENTITY(1,1)` Columns | 13 | 13 (`@default(autoincrement())`) | 13 `GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1)` | **Static Parity PASS** |
| Column Defaults | 4 | 4 (`@default(...)`) | 4 exact `DEFAULT` clauses | **Static Parity PASS** |

---

## 3. Unresolved Foundational Decisions (Documented Without Invention)

Per Section 4.D, the following items affect PostgreSQL runtime semantics and are marked **provisional** in `prisma/schema.prisma` and `migration.sql` until confirmed by the owner:

### A. BD-11 — Timestamp & Timezone Convention
- **Provisional Mapping:** SQL Server `DATETIME2(0)` is mapped to `TIMESTAMP(0) WITHOUT TIME ZONE`, and `UserAccount.Ucreation_date` default `SYSDATETIME()` is mapped provisionally to `clock_timestamp()::timestamp(0)`.
- **Affected Columns (9 columns across 8 tables):**
  1. `dbo."UserAccount"."Ucreation_date"` (`NOT NULL`, provisional default `clock_timestamp()::timestamp(0)`)
  2. `dbo."WorkRequest"."WRsubmission_date"` (`NOT NULL`)
  3. `dbo."SiteInspection"."SIdate"` (`NOT NULL`)
  4. `dbo."Message"."Msent_time"` (`NOT NULL`)
  5. `dbo."Complaint"."COMsent_date"` (`NOT NULL`)
  6. `dbo."MaterialTransfer"."MTdate"` (`NOT NULL`)
  7. `dbo."SupplierOffer"."SOsubmission_date"` (`NOT NULL`)
  8. `dbo."Payment"."PAYdate"` (`NOT NULL`)
  9. `dbo."Payment"."Verification_date"` (`NULL`)
- **Action Needed:** Owner confirmation on PostgreSQL session timezone (`UTC` vs `Africa/Cairo`) and API timestamp conversion convention. All `DATE` columns remain timezone-free calendar `DATE`.

### B. BD-12 — Collation & String-Equality Compatibility
- **Provisional Mapping:** `NVARCHAR(n)` is mapped to `VARCHAR(n)` and `NVARCHAR(MAX)` to `TEXT`. Source SQL Server `WASLA_DB` uses `SQL_Latin1_General_CP1_CI_AS` (case-insensitive, accent-sensitive), whereas standard PostgreSQL `VARCHAR` equality is collation-dependent (and case-sensitive under deterministic binary/default `en-US` ICU unless a specific collation or canonicalization strategy is approved).
- **Affected Keys & Constraints:**
  1. `dbo."UserAccount"."Uemail"` (`VARCHAR(254) NOT NULL`, `UQ_UserAccount_Email`)
  2. `dbo."Material"."MAT_code"` (`VARCHAR(50) NOT NULL`, `PK_Material`) and all 6 referencing `Material_code` FK columns (`OfferContainsMaterial`, `CompanyRequestContainsMaterial`, `ProjectMaterialRequestsMaterial`, `WarehouseMaterial`, `TransferredMaterials`, `ProjectStock`)
  3. `dbo."Payment"."PAY_ref"` (`VARCHAR(100) NOT NULL`, `PK_Payment`) and `dbo."PaymentProject"."PAY_ref"` (`FK_PaymentProject_Payment`)
- **Action Needed:** Once PostgreSQL 17 is provisioned, execute collation/equality probes (case, accents, trailing spaces, Arabic/Unicode, `LIKE`/`ILIKE`) and record owner sign-off before freezing final production DDL.

---

## 4. Next Steps Once PostgreSQL 17 Is Provisioned

```powershell
cd backend
Copy-Item .env.example .env
# Set POSTGRES_PASSWORD and connection strings in .env (isolated empty PostgreSQL 17 database)
docker compose up -d postgres
npm run prisma:migrate:deploy
npm run verify:schema -- --live
npm run test:integration
```

After running on a real empty PostgreSQL 17 database, execute the SQLSTATE boundary probes (`23505`, `23503`, `23514`, `23502`), identity override tests, and `BD-11`/`BD-12` semantic tests, and record live results in `docs/Database/PostgreSQL-Schema-Migration-Report.md`.
