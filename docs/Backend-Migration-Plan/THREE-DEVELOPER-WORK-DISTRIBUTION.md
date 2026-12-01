# Three-developer work distribution and integration protocol

Date: 2026-12-01 (Africa/Cairo). Proposed human-team allocation, not an instruction to launch agents or implement code now. One integration owner is Developer A; there is no assumed fourth Backend developer.

## Confirmed schema-only responsibility

Developer A coordinates the complete approved 29-table PostgreSQL/Prisma schema conversion and migrations from an empty database; B/C review their entity mappings and test newly created synthetic fixtures. There is no ETL, source-record export/import, record-transfer or source-data reconciliation assignment for any developer. Preserve schema.txt and SQL Server records unchanged. This scope is confirmed and is not an unresolved staffing or owner-decision dependency.

## Ownership map

| Workstream | Exclusive module/file ownership | Database entities and write boundaries |
| --- | --- | --- |
| A — identity, communication and integration owner | backend/src/modules/auth, users, administrators, clients, engineers, messages, complaints; conditional recruitment adapter after BD-06 | UserAccount, Administrator, Engineer, Client, Supplier subtype creation/profile; Message, Complaint. Worker termination/profile writes occur in A’s users repository, under the shared lock contract; no B module-file edit |
| B — client delivery and site execution | backend/src/modules/work-requests, quotations, projects, tasks, inspections, workers | WorkRequest, ClientQuotation, Project, ProjectTask, SiteInspection, WorkRequestSiteInspection; Worker assignment/self-view. A and B both touch Worker data for different approved operations, never the same implementation files |
| C — procurement and inventory | backend/src/modules/inventory, material-requests, material-transfers, supplier-offers, suppliers, payments | Warehouse, Material, WarehouseMaterial, ProjectStock, CompanyMaterialRequest, CompanyRequestContainsMaterial, SupplierOffer, OfferContainsMaterial, MaterialTransfer, TransferringDetails, TransferredMaterials, ProjectMaterialRequest, ProjectMaterialRequestsMaterial, Payment, PaymentProject |

All 29 business entities belong to the one Prisma schema coordinated exclusively by A. Shared entity reads do not confer write ownership or permission. A performs public Supplier registration inside its identity transaction; C’s Supplier module owns procurement projections/policy, not a competing account-registration service. B assignment and A termination must share a tested lock/state protocol.

| Shared path | Sole editor / approver | Other developers provide |
| --- | --- | --- |
| backend/prisma/schema.prisma, prisma/migrations/, prisma.config.ts | A | Written schema/constraint proposals with source line, no direct simultaneous edits |
| backend/package.json, package-lock.json, tsconfig.json, env and database config | A | Dependency necessity and runtime requirements; no independent lockfile churn |
| backend/src/app.ts, server.ts, routes/index.ts | A | One exported domain router/factory from each module; tested registration contract |
| backend/src/middleware/**, shared/types/**, shared/contracts/**, shared/policies/** | A | Permission/action cases and tests from B/C; agreed interface changes before use |
| backend/tests/fixtures/** and shared integration harness | A | Namespaced domain fixture builders in each owner’s test folder |
| backend/src/modules/<owned domain>/** and corresponding tests | Named owner only | Review feedback through A, no edits to another owner’s private repositories |
| Frontend shared apiClient/mappers/AuthContext/serviceRuntime and Admin shell/data adapters | A during approved phase 7 | B/C supply exact response fixtures and required joins/command behavior |
| ClientPage, EngineerPage, WorkerPage and project/task/inspection API wiring | B during phase 7 | Uses A-owned shared mapper/transport contracts |
| SupplierPage and procurement/inventory/payment API wiring | C during phase 7 | Uses approved BD decisions and A-owned shared contracts; Admin presentation edits remain A |

## Endpoint allocation — all 66 original IDs

Counts are planning responsibility: A 21, B 22, C 23. They include proposed/blocked operations, which are not permission to implement them. Two planned infrastructure routes, CSRF bootstrap and readiness, belong to A and are additional to this catalog.

| Developer | Endpoint ID | Method / path | Current state |
| --- | --- | --- | --- |
| A | `AUTH-001` | `POST` `/api/v1/auth/sign-in` | B (UI-Wired); BD-07/10 |
| A | `AUTH-002` | `POST` `/api/v1/auth/register/client` | B (UI-Wired); BD-07/12/13 |
| A | `AUTH-003` | `POST` `/api/v1/auth/register/supplier` | B (UI-Wired); BD-07/12/13 |
| A | `AUTH-004` | `GET` `/api/v1/auth/me` | B (UI-Wired); BD-07/10 |
| A | `AUTH-005` | `POST` `/api/v1/auth/sign-out` | B (UI-Wired); BD-07 |
| A | `AUTH-006` | `POST` `/api/v1/auth/forgot-password` | B (UI-Wired); BD-07 |
| A | `AUTH-007` | `POST` `/api/v1/auth/reset-password` | B (UI-Wired); BD-07 |
| A | `AUTH-008` | `GET` `/health` | A (Backend Implemented in legacy C#); PERN replacement not implemented |
| A | `AUTH-009` | `POST` `/api/v1/auth/change-password` | D (Proposed); BD-07/18; proposal |
| A | `AUTH-010` | `PATCH` `/api/v1/auth/me/profile` | B (UI-Wired); BD-08 for photos; text independent |
| A | `ADM-001` | `GET` `/api/v1/accounts` | B (UI-Wired); not implemented in Backend |
| A | `ADM-002` | `PATCH` `/api/v1/accounts/{userId}/status` | B (Service-Only); not implemented in Backend |
| A | `ADM-016` | `PATCH` `/api/v1/complaints/{comId}/status` | B (Service-Only); not implemented in Backend |
| A | `ADM-018` | `POST` `/api/v1/accounts/staff` | C (Required — Not Implemented); BD-10/18 |
| A | `COMM-001` | `GET` `/api/v1/messages` | B (UI-Wired); not implemented in Backend |
| A | `COMM-002` | `POST` `/api/v1/messages` | B (UI-Wired); BD-17 |
| A | `COMM-003` | `GET` `/api/v1/complaints` | B (UI-Wired); not implemented in Backend |
| A | `COMM-004` | `POST` `/api/v1/complaints` | B (UI-Wired); not implemented in Backend |
| A | `COMM-005` | `GET` `/api/v1/messages/recipients` | C (Required — Not Implemented); BD-17/18 |
| A | `REC-001` | `POST` `/api/v1/job-applications` | B (UI-Wired); BD-06 |
| A | `REC-002` | `GET` `/api/v1/admin/job-applications` | B (UI-Wired); BD-06 |
| B | `CLIENT-001` | `GET` `/api/v1/work-requests` | B (UI-Wired); not implemented in Backend |
| B | `CLIENT-002` | `POST` `/api/v1/work-requests` | B (UI-Wired); not implemented in Backend |
| B | `CLIENT-003` | `GET` `/api/v1/quotations` | B (UI-Wired); not implemented in Backend |
| B | `CLIENT-004` | `POST` `/api/v1/quotations/{cqId}/decision` | B (UI-Wired); not implemented in Backend |
| B | `CLIENT-005` | `GET` `/api/v1/projects` | B (UI-Wired); not implemented in Backend |
| B | `CLIENT-006` | `PATCH` `/api/v1/work-requests/{wrId}` | C (Required — Not Implemented); not implemented in Backend |
| B | `CLIENT-007` | `POST` `/api/v1/work-requests/{wrId}/cancel` | C (Required — Not Implemented); not implemented in Backend |
| B | `CLIENT-008` | `GET` `/api/v1/projects/{projectId}` | C (Required — Not Implemented); not implemented in Backend |
| B | `ENG-001` | `PATCH` `/api/v1/projects/{projectId}` | B (UI-Wired); not implemented in Backend |
| B | `ENG-002` | `GET` `/api/v1/tasks` | B (UI-Wired); not implemented in Backend |
| B | `ENG-003` | `POST` `/api/v1/tasks` | B (UI-Wired); not implemented in Backend |
| B | `ENG-004` | `PATCH` `/api/v1/tasks/{taskId}/status` | B (UI-Wired); not implemented in Backend |
| B | `ENG-005` | `PATCH` `/api/v1/workers/{workerUserId}/assignment` | B (UI-Wired); not implemented in Backend |
| B | `ENG-006` | `GET` `/api/v1/inspections` | B (UI-Wired); not implemented in Backend |
| B | `ENG-007` | `PATCH` `/api/v1/inspections/{siId}` | B (UI-Wired); not implemented in Backend |
| B | `ENG-013` | `PATCH` `/api/v1/tasks/{taskId}` | C (Required — Not Implemented); not implemented in Backend |
| B | `WRK-001` | `GET` `/api/v1/tasks?workerUserId={workerUserId}` | B (UI-Wired); BD-18; supersede with dedicated route |
| B | `WRK-002` | `GET` `/api/v1/workers/me/assignment` | D (Proposed); BD-18; recommended, still proposed |
| B | `ADM-003` | `POST` `/api/v1/work-requests/{wrId}/decision` | B (Service-Only); not implemented in Backend |
| B | `ADM-004` | `POST` `/api/v1/quotations` | B (Service-Only); BD-15 |
| B | `ADM-005` | `POST` `/api/v1/projects` | B (Service-Only); BD-15 |
| B | `ADM-006` | `POST` `/api/v1/inspections` | B (Service-Only); not implemented in Backend |
| C | `ENG-008` | `GET` `/api/v1/inventory/project-stock` | B (UI-Wired); not implemented in Backend |
| C | `ENG-009` | `PATCH` `/api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | B (UI-Wired); BD-04/13 |
| C | `ENG-010` | `GET` `/api/v1/project-material-requests` | B (UI-Wired); not implemented in Backend |
| C | `ENG-011` | `POST` `/api/v1/project-material-requests` | B (UI-Wired); not implemented in Backend |
| C | `ENG-012` | `GET` `/api/v1/material-transfers` | B (UI-Wired); not implemented in Backend |
| C | `SUP-001` | `GET` `/api/v1/company-material-requests` | B (UI-Wired); not implemented in Backend |
| C | `SUP-002` | `GET` `/api/v1/supplier-offers` | B (UI-Wired); not implemented in Backend |
| C | `SUP-003` | `POST` `/api/v1/supplier-offers` | B (UI-Wired); not implemented in Backend |
| C | `SUP-004` | `GET` `/api/v1/payments` | B (UI-Wired); not implemented in Backend |
| C | `SUP-005` | `PATCH` `/api/v1/supplier-offers/{soId}` | D (Proposed); BD-16/18; proposal |
| C | `ADM-007` | `GET` `/api/v1/warehouses` | B (UI-Wired); not implemented in Backend |
| C | `ADM-008` | `GET` `/api/v1/materials` | B (UI-Wired); not implemented in Backend |
| C | `ADM-009` | `GET` `/api/v1/inventory/warehouse-stock` | B (Service-Only); not implemented in Backend |
| C | `ADM-010` | `POST` `/api/v1/material-transfers` | B (Service-Only); BD-02/03 |
| C | `ADM-011` | `PATCH` `/api/v1/material-transfers/{mtId}/status` | B (Service-Only); BD-02/03 |
| C | `ADM-012` | `POST` `/api/v1/company-material-requests` | B (Service-Only); not implemented in Backend |
| C | `ADM-013` | `POST` `/api/v1/supplier-offers/{soId}/decision` | B (Service-Only); BD-16 |
| C | `ADM-014` | `POST` `/api/v1/payments` | B (Service-Only); BD-01; blocked write |
| C | `ADM-015` | `PATCH` `/api/v1/payments/{payRef}/verify` | B (Service-Only); BD-01; blocked complete flow |
| C | `ADM-017` | `PATCH` `/api/v1/project-material-requests/{pmrId}/status` | C (Required — Not Implemented); BD-14 |
| C | `ADM-019` | `POST` / `PATCH` `/api/v1/warehouses` / `/api/v1/warehouses/{warId}` | D (Proposed); BD-18; proposal |
| C | `ADM-020` | `POST` `/api/v1/materials` | D (Proposed); BD-18; proposal |
| C | `ADM-021` | `GET` `/api/v1/reports/summary` | D (Proposed); BD-09/18; proposal |

## Developer A: dependencies, interfaces, tests and Done

Initial work: freeze source manifest/contracts, establish the PostgreSQL schema/migration verifier, configuration, app factory and test harness. Then implement identity, Active/role enforcement, session/CSRF integration and communication. Recovery, avatars/recruitment and privileged account policies wait for BD-07/08/06/10/17. Since integration ownership adds load, do not assign A all Frontend pages or a parallel fourth domain. B/C can prepare domain tests and contract fixtures while A establishes the runnable foundation.

Publishes Actor, Role, AccountStatus, Page<T>, Problem, DbTx, stable error codes, session/CSRF interfaces and the ProjectAccess port. Provides seeded test identity helpers for every real role/status without production credentials. Project policy semantics are reviewed with B; stock semantics with C. No raw ORM payloads are public contracts.

Unit tests: hash/verify and generic login errors; account statuses; subtype ambiguity; allowed fields; permission matrix; recipient boundaries; profile conflicts; safe error/log redaction; CSRF lifecycle. Real-PostgreSQL/Supertest tests: atomic registration rollback, duplicate email, exact self DTOs, inactive/pending denial, termination preservation, cross-user directory/message access, logout/recovery revocation if approved, session-store outage fail-closed behavior, CSRF/Origin/CORS. Database tests cover every named constraint and identity/default from the mapping.

Done: shared APIs are typed and documented; migrations verified from empty PostgreSQL; no sensitive field leaks; all affected session/status/CSRF and transaction tests pass; B/C fixtures run against the shared harness; unresolved features stay explicitly blocked. Integration owner checks whole-project compile/schema/API consistency, not just its own tests.

## Developer B: dependencies, interfaces, tests and Done

Consumes Actor/DbTx/errors and approved project/account lifecycle contracts. Publishes project read/detail DTOs, ProjectTask DTOs, the WorkerAssignmentView composite and permission cases for ProjectAccess. Does not import C repositories for stock changes; project detail uses an agreed read projection or injected read port. In a PostgreSQL transaction, read scoping must not leak salary/account data through team projections.

Unit tests: own Pending/unquoted request edits/cancel; quote validity/single acceptance; project-read scope; Main Engineer vs supervisor; read-only project state; task status/description; single Worker assignment/release; assigned inspection permissions; Worker start only. Integration tests: accept-sibling race, project-per-used-quote race without invented UNIQUE, assign-vs-terminate race, concurrent assignment, foreign project/task access, quoted edit cancellation conflict, inspection-header/link rollback, dedicated self-assignment null case. HTTP tests prove task collection/composite separation and preserve response/status shapes.

Done: confirmed B endpoints have contract fixtures and authorization tests; no supervisor privilege inflation, Worker self-completion or operational writes to On hold/Completed; task-create/assignment partial-success path is specified/tested; frontend wiring changes only data/actions. BD-05 structured completion remains blocked until approved, and is not substituted with a false successful response.

## Developer C: dependencies, interfaces, tests and Done

Consumes Actor/DbTx/ProjectAccess/Decimal and approved financial/stock lifecycle decisions. Publishes minimal inventory/procurement DTOs and project-stock read interface for project details. Requests schema coordination through A. Accesses Project for current state/ownership within its transaction, never trusts a caller project ID or a prior browser calculation.

Unit tests: route-shape validation for all three internal movements; unique/nonempty material lines; no CMR quantity field; PMR independence; approved transfer/offer/payment states; exact Decimal arithmetic; stock availability and consume<=allocate. Integration tests: real numeric/foreign/composite/CHECK behavior, concurrent consumption CAS, opposite-direction stock transfers, dispatch/receipt duplicate guards, rollback when any line fails, destination-row creation race, immutable routing after posting, supplier-owned offers/payments, payment duplicate verification after BD-01, read-only endpoint projects. Test both warehouse stock and allocated-minus-consumed project availability; no invented reservations.

Done: every stock/financial effect has one tested transaction and a retry policy; no duplicate posting or negative/overconsumed source; read APIs stay scoped; blocked payment/stock/PMR workflows remain gated until decisions and tests pass. No external supplier receipt is implemented as an internal transfer.

## Shared integration strategy and dependency graph

```mermaid
flowchart TD
  G[Owner approves plan and relevant decisions] --> D[A: schema and environment baseline]
  G --> C0[B/C: contract fixtures and unit-test design]
  D --> F[A: app, middleware, harness and typed ports]
  F --> I[A: identity and communication]
  F --> S[B: delivery and site execution]
  F --> P[C: procurement and stock]
  C0 --> S
  C0 --> P
  I --> R[Per-domain HTTP/security acceptance]
  S --> R
  P --> R
  R --> UI[Disjoint API-only Frontend wiring]
  UI --> E[Combined E2E and release gates]
```

Before parallel coding, freeze exact method/path/body/DTO/error/role/transaction interfaces and the original-to-new endpoint decision table. Treat OpenAPI as a versioned assembled contract: each owner edits only its domain fragment, A owns shared components/root assembly. A registers routers in one composition root. No teammate edits a migration or shared interface opportunistically.

Use isolated future working branches/worktrees only after execution authorization. Current planning stays on the preserved migration branch and creates no additional worktrees. Each developer has a separate development/test database or container namespace; no shared mutable test seed database. Share fixture code and IDs through agreed builders, not credentials or business data. Module integration is coordinated by A in dependency order; a module is accepted only with compile, unit, real-DB, HTTP/security evidence and a focused diff. No commits, merges, or pushes occur during planning; during future implementation on `feat/wasla-pern-postgres-migration`, logical local commits are permitted after independently verified milestones (with clean explicit staging and no history rewriting), while merging into `main` and pushing to `origin/main` remain strictly gated on final acceptance.

Frontend integration follows approved endpoint slices: A central transport/normalization plus Admin data wiring; B Client/Engineer/Worker; C Supplier/domain services. Changes to shared mappers are queued to A rather than edited by all three. Browser fixture content is shared for exact visual comparison, and each page owner is responsible for its live interaction cases.

## Review protocol and conflict prevention

1. Owner/lead accepts the contract and relevant BD decisions before an endpoint is enabled. Each developer writes a failing meaningful test, implements its slice only in the future phase, then provides the passing evidence.
2. The other domain owner reviews cross-domain assumptions (B reviews C project-state use; C reviews B stock projection); A resolves shared schema/interface/API differences before they merge.
3. Never mix a schema ownership change with unrelated UI cleanup. Never regenerate all migrations/lockfiles in parallel. A rejected schema proposal remains a documented decision, not a hidden DTO field.
4. A owns the final full diff/protected UI comparison, combined acceptance report, legacy cleanup approval and gated main integration. An unresolved acceptance requirement means no full completion/main push claim.

References: [architecture](ARCHITECTURE-DECISION.md), [full endpoint/file matrix](FRONTEND-API-INTEGRATION-MATRIX.md), [decisions](BUSINESS-DECISIONS-REGISTER.md), [phased roadmap](IMPLEMENTATION-ROADMAP.md).
