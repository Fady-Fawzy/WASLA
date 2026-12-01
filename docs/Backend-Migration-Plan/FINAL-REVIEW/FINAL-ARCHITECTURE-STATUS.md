# WASLA PERN Migration — Final Architecture Status

**Audit Date:** 2026-12-01 (Africa/Cairo)  
**Repository Branch:** `feat/wasla-pern-postgres-migration`  
**Phase Status:** PERN Structural Migration & Schema Conversion Artifacts Complete — Live PostgreSQL 17 Runtime Verification Blocked Locally; Business APIs Pending Backend Team  
**Execution Boundary:** PERN Backend foundation (`backend/`) and 29-table Prisma/PostgreSQL schema artifacts created; legacy ASP.NET Core files removed; Frontend (`frontend/`) and `schema.txt` completely unchanged.

---

## 1. Approved Target Architecture

WASLA has structurally migrated its Backend from the legacy **ASP.NET Core / C# / SQL Server / Entity Framework Core** scaffold (removed from `backend/`) to a **PERN modular monolith**:

| Layer | Approved Target Stack | Architectural Role |
| --- | --- | --- |
| Runtime | **Node.js 24** (`v24.15.0` verified locally) | JavaScript/TypeScript server execution |
| HTTP Framework | **Express.js 5** | Modular routing, middleware pipeline, RFC 7807 `application/problem+json` error handling |
| Language | **TypeScript (strict mode)** | Compile-time safety, frozen domain contracts, zero untyped entity passthrough |
| Database | **PostgreSQL 17** | Relational business database hosting the complete converted 29-table schema in namespace `dbo` |
| ORM & Migrations | **Prisma 7** (`relationMode = "foreignKeys"`) | Type-safe data access, version-controlled SQL migrations, explicit `NO ACTION` foreign keys |
| Validation | **Zod** | Strict request/DTO boundary validation matching SQL lengths and domain constraints |
| Testing | **Vitest + Supertest** | Pure unit, real-PostgreSQL integrity/concurrency, HTTP contract, and security suites |
| Frontend (Preserved) | **Existing React 19 + Vite 8 + React Router 8** | Preserved completed deliverable across all 6 application areas |

### Layered Module Architecture
- **Routes:** HTTP method/path binding, authentication, authorization, Zod validation, controller dispatch. No business transitions or raw SQL.
- **Controllers:** Read validated input, call domain services, return explicit camelCase DTOs or `ProblemDetails`. Never trust client-supplied actor IDs (`adminId`, `senderId`, `clientId`, `supplierId`).
- **Services:** Enforce domain invariants, row-level authorization, transaction boundaries (`Prisma.TransactionClient`), lock ordering, and conflict handling (`409`).
- **Repositories:** Parameterized Prisma queries and explicit projections operating inside the service-passed transaction. Never expose raw ORM rows or secrets (`Upassword`).
- **Shared Infrastructure:** Validated environment config, structured redacted logging, error serialization, `Actor`/`Page<T>`/`Problem` contracts, cookie session/CSRF middleware, and `ProjectAccess` policy port.
- **Auth & Transport:** Preserve credentialed `HttpOnly` cookie sessions (`credentials: "include"`), Argon2id password hashing fitting `Upassword VARCHAR(255)`, strict credentialed CORS (no wildcard origins), and a recommended session-bound synchronizer CSRF token (`GET /api/v1/auth/csrf` + `X-CSRF-Token`) wired during Phase 7.

---

## 2. Final Owner-Approved Database Conversion Scope

The database scope decision is **FINAL** and synchronized across all migration documentation:

```text
SQL Server schema (schema.txt) → PostgreSQL schema (dbo.*) → Version-controlled Prisma migrations → Empty PostgreSQL database
```

### Mandatory In-Scope Conversion
- **Authoritative Source:** `schema.txt` (SHA-256: `7914ff5e0a699fc5bc8514e0e70c2429ae59fc10222e9d8fa1a885642c11662a`), preserved completely unchanged.
- **Exact Object Parity:**
  - **29** business tables (SQL Server `sysdiagrams` excluded; Prisma migration metadata tracked as infrastructure, not a 30th business table)
  - **151** columns with preserved nullability, data types, lengths, and precision/scale
  - **29** primary keys (including **7** composite primary keys in exact column order)
  - **46** foreign keys (`ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE`)
  - **25** named `CHECK` constraints (applied via reviewed custom SQL in versioned Prisma migrations)
  - **1** non-PK `UNIQUE` constraint (`UQ_UserAccount_Email`)
  - **13** `IDENTITY(1,1)` columns
  - **4** column defaults (`Ucreation_date`, `Uacc_status`, `Wavailability`, `Pcompletion_percent`)
- **Required Deliverables (Future Phase 2):** PostgreSQL-compatible schema, complete Prisma models, version-controlled Prisma migrations (`prisma migrate deploy` repeatable from an empty database), schema mapping documentation, and automated structural + SQLSTATE verification (`backend/scripts/verify-schema.ts`).

### Explicitly Excluded: Existing Record Migration
- **No transfer of existing SQL Server records** is required or permitted under this migration.
- Excluded: ETL pipelines, SQL Server data exports/imports, data dumps, legacy record transformation, sequence-position copying, and cross-database record-count reconciliation.
- PostgreSQL is initialized strictly from an **empty database** via Prisma migrations. Synthetic development and test fixtures are created independently for testing.

---

## 3. Preserved Approved Business Rules (Non-Negotiable)

All six owner-approved domain invariants remain intact across all synchronized documents:

1. **Account Statuses:** Strictly `Active`, `Inactive`, `Pending`. Only `Active` accounts may authenticate or access protected workspaces. Public registration creates `Pending` `Client` or `Supplier` accounts atomically.
2. **Worker Deactivation / Termination:** Atomically updates `UserAccount.Uacc_status = 'Inactive'`, `Worker.Task_ID = NULL`, `Worker.Assignment_date = NULL`, and `Worker.Wavailability = 0` (`false`). Both rows, `User_ID`, and all referencing historical records are preserved. No assignment-history table or feature is added.
3. **Payment Verifier Semantics:** `Payment.Admin_id` (`INT NOT NULL`) means **Verified By Admin** exclusively—never Created By Admin. There is no `Created_By_Admin` relationship. Pre-verification persistence and rejection attribution remain unresolved owner decision `BD-01`.
4. **Material Transfer Scope:** Exactly three internal operations are supported:
   - `Warehouse → Project`
   - `Project → Warehouse`
   - `Project → Project`
   Only one warehouse is involved in warehouse-related transfers. Warehouse-to-warehouse transfers and external supplier deliveries/receipts are not part of `MaterialTransfer`.
5. **Project Material Requests (PMR):** PMRs and their requested material lines remain independent of `MaterialTransfer`. `Fulfilled` does not require a transfer ID or mutate inventory implicitly. No direct PMR-to-transfer FK may be invented.
6. **Project Lifecycle & Role Boundaries:** `On hold` and `Completed` projects are operationally read-only. Reactivating an `On hold` project requires authorized Administrator action. `Main Engineer` (`Project.Leader_eng_id`) and `Task Supervisor` (`ProjectTask.Supervisor_eng_id`) maintain strict permission separation. Workers may start only their own assigned `Pending` task (`Pending → In progress`) and may never self-approve `Completed`.

---

## 4. Frontend Preservation Policy

The existing React Frontend (`frontend/`, baseline Git tree `11bd8522d09af37f7ebc90321fcb93523e771444`) is a completed deliverable covering all six application areas: **Authentication, Admin, Client, Engineer, Supplier, and Worker**.

- **Authoritative Policy:** **API-only changes are permitted in the future implementation phase (Phase 7); visual modifications are strictly prohibited.**
- **Permitted Future Changes (Bounded to `FRONTEND-API-INTEGRATION-MATRIX.md`):** API service modules, DTO mapping (`mappers.js`, `adminApiAdapter.js`), request/response normalization, API state management, error/loading state integration, CSRF/session transport updates, replacing demo data with live API data, and connecting existing UI actions to live Backend endpoints.
- **Strictly Protected:** UI design, colors, typography, Poppins font, CSS files, layout/DOM structure, animations, visual components, responsive behavior, static assets, navigation appearance, and existing routes.
- **Current Phase:** Zero Frontend files have been modified.

---

## 5. Three-Developer Parallel Work Distribution

| Developer | Owned Backend Modules & Scope | Shared / Integration Ownership |
| --- | --- | --- |
| **Developer A** | Shared Backend infrastructure, `auth`, `users` (including atomic Worker termination/profile writes under shared lock order), `administrators`, `clients`, `engineers`, `messages`, `complaints` (plus conditional recruitment adapter after `BD-06`) | **Sole owner** of `prisma/schema.prisma`, `prisma/migrations/`, `package*.json`, `tsconfig.json`, `app.ts`, `server.ts`, `routes/index.ts`, shared middleware/contracts/policies, and final integration (Phase 7 shared transport & Admin data adapter, Phases 8–11). |
| **Developer B** | `work-requests`, `quotations`, `projects`, `tasks`, `inspections`, `workers` (Worker assignment & self-view workflows, `WRK-002`) | Reviews B-domain schema mappings; wires Phase 7 Client, Engineer, and Worker pages against A-owned contracts. |
| **Developer C** | `inventory`, `material-requests` (PMRs), `material-transfers`, `supplier-offers`, `suppliers`, `payments` | Reviews C-domain schema mappings; wires Phase 7 Supplier page and procurement/inventory/payment services against A-owned contracts. |

- All 66 catalog endpoint IDs are assigned cleanly (**A: 21, B: 22, C: 23**), plus 2 planned infrastructure routes (`GET /api/v1/auth/csrf`, `GET /ready`) owned by Developer A.
- API contracts, DTOs, error codes, and the global database lock ordering must be frozen before parallel domain coding begins.

---

## 6. Commit, Branch, and Push Strategy

- **Working Migration Branch:** `feat/wasla-pern-postgres-migration`
- **Final Approved Deployment Destination:** GitHub `main` (`origin/main`)
- **Three Distinct Git Phases:**
  1. **Current Documentation & Audit Phase:** Strictly read-only for Git history—no commits, merges, resets, or pushes.
  2. **Future Implementation Phase (Local Branch Milestones):** Logical local commits are permitted on `feat/wasla-pern-postgres-migration` after independently verified milestones (e.g., `chore(backend): initialize PERN architecture`, `feat(database): convert WASLA schema to PostgreSQL`, `feat(auth): implement authentication and authorization`, `feat(worker): implement worker API workflows`, `docs(backend): update integration handover`). Every commit must use explicit path staging with zero unrelated files, zero secrets, zero history rewriting, and zero force pushes.
  3. **Final Integration & Release (`main`):** Merging into `main` and pushing to `origin/main` are prohibited until all mandatory database, Backend, security, business-rule, Frontend visual/functional, and legacy-cleanup acceptance gates pass and existing Frontend commits/work are verified intact.

---

## 7. Authoritative Blueprint Index

- [ARCHITECTURE-DECISION.md](../ARCHITECTURE-DECISION.md)
- [POSTGRESQL-SCHEMA-MAPPING.md](../POSTGRESQL-SCHEMA-MAPPING.md)
- [FRONTEND-API-INTEGRATION-MATRIX.md](../FRONTEND-API-INTEGRATION-MATRIX.md)
- [BUSINESS-DECISIONS-REGISTER.md](../BUSINESS-DECISIONS-REGISTER.md)
- [THREE-DEVELOPER-WORK-DISTRIBUTION.md](../THREE-DEVELOPER-WORK-DISTRIBUTION.md)
- [IMPLEMENTATION-ROADMAP.md](../IMPLEMENTATION-ROADMAP.md)
- [TESTING-AND-ACCEPTANCE-PLAN.md](../TESTING-AND-ACCEPTANCE-PLAN.md)
- [ENVIRONMENT-READINESS.md](../ENVIRONMENT-READINESS.md)
- [DOCUMENT-CONSISTENCY-REPORT.md](./DOCUMENT-CONSISTENCY-REPORT.md)
- [SCHEMA-CONVERSION-ACCEPTANCE.md](./SCHEMA-CONVERSION-ACCEPTANCE.md)
- [IMPLEMENTATION-READINESS.md](./IMPLEMENTATION-READINESS.md)
- [OPEN-DECISIONS.md](./OPEN-DECISIONS.md)
