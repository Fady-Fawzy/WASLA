# WASLA PERN Migration — Open Business & Technical Decisions Register

**Audit Date:** 2026-12-01 (Africa/Cairo)  
**Policy:** This document preserves every unresolved business and technical decision verbatim from [`BUSINESS-DECISIONS-REGISTER.md`](../BUSINESS-DECISIONS-REGISTER.md) without inventing answers or silently closing open items. No open decision may be resolved by copying demo behavior or choosing an implementation convenience.

---

## 1. Closed / Owner-Approved Decisions (Do Not Reopen)

The following decisions are **FINAL** and require no further clarification:
1. **Database Conversion Scope:** Complete 29-table SQL Server schema (`schema.txt`) → PostgreSQL 17 schema → version-controlled Prisma 7 migrations → empty PostgreSQL database. **Existing SQL Server record migration (ETL, export/import, dumps, row transfer) is explicitly excluded.** `schema.txt` remains unchanged.
2. **Account Status Vocabulary:** Strictly `Active`, `Inactive`, `Pending`.
3. **Worker Deactivation:** Atomically sets `UserAccount.Uacc_status = 'Inactive'`, `Worker.Task_ID = NULL`, `Worker.Assignment_date = NULL`, `Worker.Wavailability = 0` (`false`), preserving both rows, `User_ID`, and all referencing records. No assignment-history table or feature.
4. **Payment Verifier Semantics:** `Payment.Admin_id` means **Verified By Admin** exclusively (no `Created_By_Admin` relationship).
5. **Internal Material Transfers:** Exactly three supported directions (`Warehouse → Project`, `Project → Warehouse`, `Project → Project`) with at most one warehouse; no warehouse-to-warehouse transfers and no supplier-delivery receipt semantics.
6. **PMR Independence:** Project Material Requests and their lines remain independent of `MaterialTransfer` with no direct transfer FK.
7. **Project Lifecycle:** `On hold` and `Completed` projects are operationally read-only; reactivating an `On hold` project requires authorized Administrator action.
8. **Frontend Preservation Boundary:** Bounded API-only Frontend changes are permitted in future Phase 7; all visual design, CSS, Poppins typography, layout, animations, assets, and navigation appearance are strictly protected.
9. **Team Ownership & Git Strategy:** Three-developer allocation (A/B/C with A as integration and Prisma schema owner), working branch `feat/wasla-pern-postgres-migration`, logical local commits after independently verified milestones, and gated non-force merge/push to `main` only after final acceptance.

---

## 2. Category A — Foundational Decisions (Affect Schema Lock, Core Infrastructure, or Parallel Contract Freeze)

These decisions do **not** block Phase 0 read-only preservation audits or local PostgreSQL installation, but they **must be resolved before locking final Phase 2 migration SQL, production auth foundation (Phase 3–4), or parallel API contracts (Phase 5–6)**.

| ID | Decision Title | Affected Scope / Endpoints | Exact Unresolved Question | Blocking Impact |
| --- | --- | --- | --- | --- |
| **BD-11** | Timestamp & business-date convention | All `DATETIME2(0)` → `TIMESTAMP(0)` and `DATE` columns (`Ucreation_date` default); API serialization | Should newly created event timestamps use UTC session configuration or `Africa/Cairo` business timezone with explicit API conversion? (`DATE` stays calendar-only `YYYY-MM-DD`; no SQL Server record conversion applies.) | **Blocks locking final Phase 2 migration default (`clock_timestamp()::timestamp(0)`) and Phase 3–4 date/time contract freeze.** |
| **BD-12** | String comparison & collation compatibility | `UserAccount.Uemail` (`UNIQUE`), `Material.MAT_code`, `Payment.PAY_ref` string key families | Confirm PostgreSQL collation / canonicalization strategy compared to SQL Server `SQL_Latin1_General_CP1_CI_AS` (case, accents, trailing spaces, Unicode, pattern operators) and approve any semantic deviation. | **Blocks final Phase 2 DDL collation lock and schema semantic acceptance (`DB-09`).** |
| **BD-13** | Decimal JSON wire type & UI precision | All `NUMERIC(18,2)` / `NUMERIC(18,3)` / `NUMERIC(5,2)` / `NUMERIC(3,2)` API payloads | Confirm exact decimal strings over HTTP + raw-value preservation in Frontend mappers vs. restricted numeric ranges or decimal helper library. | **Blocks freezing financial/inventory DTO contracts across Phases 5–7.** |
| **BD-07** | Revocable sessions, password recovery & email delivery | `AUTH-001`–`AUTH-007`, `AUTH-009` | Approve production revocable session/recovery store (e.g., Redis) + mail delivery provider, idle/absolute/remember-me lifetimes, token TTLs, and fail-closed outage policy. | **Blocks production auth/revocation acceptance and enabling `AUTH-006`/`AUTH-007`.** |
| **BD-10** | Admin department authority, account transitions & staff provisioning | `ADM-001`, `ADM-002`, `ADM-018`, all Admin endpoints | Approve exact `Administrator.Adepartment` permission matrix (removing non-Finance→CEO default), whether transitions back to `Pending` or self-deactivation are permitted, initial status for provisioned staff, and controlled initial Admin bootstrap. | **Blocks privileged Admin write authorization and `ADM-018`.** |
| **BD-18** | Contract freeze, Category C/D proposals & UI boundary | 7 Category C routes (`CLIENT-006/007/008`, `ENG-013`, `ADM-017/018`, `COMM-005`), 6 Category D proposals (`AUTH-009`, `WRK-002`, `SUP-005`, `ADM-019/020/021`), plus proposed `/api/v1/auth/csrf` and `/ready` | Formally approve adopting dedicated `WRK-002` (`GET /api/v1/workers/me/assignment`) to replace overloaded `WRK-001`, freeze exact schemas for the 7 Category C routes and 2 infrastructure routes, and mark each remaining Category D proposal approved or deferred. | **Blocks freezing OpenAPI / parallel Phase 6 contracts across A, B, and C.** |

---

## 3. Category B — Module-Specific Decisions (Block Specific Workflows Only)

Independent confirmed reads, schema conversion, and unblocked domain modules can proceed while these decisions remain open. **Each affected write workflow must stay explicitly blocked (e.g., `501` / unavailable, never fake success) until its owner decision is recorded.**

| ID | Decision Title | Owner / Module | Affected Endpoints | Exact Unresolved Question | Blocking Scope |
| --- | --- | --- | --- | --- | --- |
| **BD-01** | Payment creation, verification & rejection | Dev C (`payments`) | `ADM-014`, `ADM-015` (`SUP-004` reads unblocked) | Because `Payment.Admin_id` is `NOT NULL` and strictly **Verified By Admin**, choose how pre-verification / pending and rejected payments are represented: (A) insert only upon actual verification, (B) separately approved schema change, or (C) approved external pre-verification store. Also confirm rejection timestamp and accepted-offer prerequisite. | **Blocks `ADM-014` and full `ADM-015` payment write/verification flow.** |
| **BD-02** | Persisted internal transfer `MTtype` literals | Dev C (`material-transfers`) | `ADM-010` (`ENG-012` reads unblocked) | Confirm exact canonical string literals for all three approved directions (`Warehouse → Project`, `Project → Warehouse`, `Project → Project`) in `MaterialTransfer.MTtype`. | **Blocks `ADM-010` transfer creation contract freeze.** |
| **BD-03** | Transfer stock posting timing & stage policy | Dev C (`material-transfers`) | `ADM-011` | Choose stock posting timing: (A) debit at `Dispatched`, credit at `Received`, or (B) atomic debit+credit at `Received`. Confirm allowed stage transitions, pre-dispatch rejection, and read-only project endpoint handling. | **Blocks stock-mutating `ADM-011` implementation and transfer lifecycle tests.** |
| **BD-04** | Cumulative stock consumption concurrency | Dev C (`inventory`) | `ENG-009` (`ENG-008` reads unblocked) | Choose stale-write protection for absolute `consumedQuantity`: (A) compare-and-set (`expectedConsumedQuantity` + `expectedAllocatedQuantity`), (B) `ETag`, or (C) delta semantics with idempotency key. | **Blocks `ENG-009` production consumption writes.** |
| **BD-05** | Persistent Worker completion review | Dev B (`workers` / `tasks`) | Worker task review workflow (`ENG-004` `Pending → In progress` start is unblocked) | Approved 29-table schema has no completion-request/review table. Decide between (A) human coordination via `Messages` + Engineer status approval, (B) constrained task-state design, or (C) separately approved schema & UI scope. | **Blocks any persistent structured Worker completion-review feature.** |
| **BD-06** | Applicant / recruitment durable storage & PII retention | Dev A (conditional recruitment adapter) | `REC-001`, `REC-002` | Approved schema has no application table or Applicant subtype. Approve (A) external durable recruitment store, (B) separate schema change, or (C) keep unavailable; define retention, receipt IDs, retry, and Admin access policy. | **Blocks `REC-001` and `REC-002`.** |
| **BD-08** | Profile avatar persistence | Dev A (`users` / profile) | `AUTH-010` avatar field (text profile fields are unblocked) | Approved schema has no avatar column/table. Choose (A) approved object storage with access/deletion policy, (B) separate schema change, or (C) keep durable photo updates unavailable. | **Blocks durable profile photo persistence only.** |
| **BD-09** | Pagination limits, list completeness & aggregate reports | Dev A/B/C (shared paging + `ADM-021`) | All paged lists, `Reports.jsx`, `ADM-021` | Confirm page defaults/max limits (proposed default `20` / max `100`), bounded selector accumulation strategy, and whether `ADM-021` (`GET /api/v1/reports/summary`) is approved. | **Blocks finalizing multi-page directory/report aggregation behavior.** |
| **BD-14** | Independent PMR status transitions | Dev C (`material-requests`) | `ADM-017` (`ENG-010`/`ENG-011` unblocked) | Confirm exact allowed PMR status transitions beyond `Pending` / `Approved` / independent `Fulfilled`, and confirm partial/multi-stage fulfillment remains out of scope. | **Blocks `ADM-017` PMR status updates.** |
| **BD-15** | Quotation issuance & project lifecycle transitions | Dev B (`quotations` / `projects`) | `ADM-004`, `ADM-005`, `ENG-001` | Confirm whether `Approved` WorkRequest is mandatory before quotation issuance, whether `Planning → In progress` requires explicit Admin start, budget vs. quote linkage, and terminal `Completed` rules. | **Blocks affected quotation issuance and project-start state transitions.** |
| **BD-16** | Supplier offer acceptance, CMR closure & external receipts | Dev C (`supplier-offers` / procurement) | `ADM-013`, `SUP-005` (`SUP-001`–`SUP-003` unblocked) | Confirm single vs. multiple accepted offers per CMR, explicit CMR closure rules, whether `SUP-005` offer editing is permitted, and confirm external supplier stock receipt stays outside internal `MaterialTransfer`. | **Blocks `ADM-013` closure rules and optional `SUP-005`.** |
| **BD-17** | Messaging recipient policy & historical contacts | Dev A (`messages`) | `COMM-002`, `COMM-005` (`COMM-001` reads unblocked) | Confirm complete role/relationship recipient allow-list (beyond Worker→assigned Engineers and Supplier→Active Admins) and minimal historical `ContactDto` projection for past threads. | **Blocks full `COMM-002` recipient enforcement and `COMM-005` schema freeze.** |

---

## 4. Governance Rule for Closing Decisions

When the owner resolves any entry above, record the chosen option, exact literals/transitions/contracts, approver, and date in [`BUSINESS-DECISIONS-REGISTER.md`](../BUSINESS-DECISIONS-REGISTER.md), and propagate the closed decision into the architecture, integration matrix, roadmap, and test suite before enabling the affected endpoint. Unresolved mandatory release features block final merge and push to `main`.
