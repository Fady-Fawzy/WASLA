# WASLA — Backend API Integration Status & Mismatch Tracker (`API-INTEGRATION-STATUS.md`)

**Document Role:** Official Backend Team Implementation Tracker, Contract Mismatch Register & OpenAPI Preparation Guide
**Last Audited Against Code:** `frontend/src/**`, `backend/**` (PERN foundation), `schema.txt` (`WASLA_DB` — 29 tables)
**PERN Structural Migration Note (2026-12-01):** Legacy ASP.NET Core / EF Core scaffold files have been replaced by the Node.js / Express 5 / TypeScript / Prisma 7 / PostgreSQL 17 Backend foundation (`backend/src/routes/index.ts` exposes `GET /health` with configured credentialed CORS and RFC 7807 `ProblemDetails` middleware). Complete 29-table Prisma models and initial PostgreSQL migration SQL are generated and statically verified (`docs/Database/PostgreSQL-Schema-Verification.md`), while live PostgreSQL runtime execution awaits PostgreSQL 17 provisioning. **All `/api/v1/*` business endpoints remain NOT implemented.**
**Companion Documents:** [`API-ENDPOINTS.md`](./API-ENDPOINTS.md) | [`API-DATA-CONTRACTS.md`](./API-DATA-CONTRACTS.md)

---

## 1. Master Implementation Tracker

Status legend:
- **Complete:** Implemented and verified end-to-end in both Frontend and Backend.
- **Pending Backend:** Frontend service (and/or UI) already calls this contract; Backend implementation does not exist yet.
- **Pending Frontend:** Backend exists (or contract is clear), Frontend UI wiring still needed.
- **Needs Agreement:** Contract has a mismatch, ambiguity, or is a proposed endpoint requiring Frontend + Backend sign-off before coding.
- **Blocked:** Depends on a capability or storage decision absent from the current 29-table `schema.txt`.
- **Not Applicable:** Out of scope for Backend API (local-only or unsupported by schema).

| Endpoint ID | Domain | Method & Path | Frontend Ready | Backend Implemented | Verified | Missing Requirements | Priority |
|---|---|---|---|---|---|---|---|
| `AUTH-008` | Auth/System | `GET /health` | Service Only | Yes (`backend/src/routes/index.ts`, PERN Express) | Yes (Supertest + live HTTP smoke test) | Optional UI health indicator (not required) | Complete (Infra) |
| `AUTH-001` | Auth | `POST /api/v1/auth/sign-in` | Yes (UI-Wired) | No | No | Backend controller, password hashing, HttpOnly cookie issuance, CORS `AllowCredentials`, `403` Pending/Inactive ProblemDetails | **P0 — Critical** |
| `AUTH-002` | Auth | `POST /api/v1/auth/register/client` | Yes (UI-Wired) | No | No | Backend controller, atomic `UserAccount` (`Pending`) + `Client` insert, `409` duplicate email | **P0 — Critical** |
| `AUTH-003` | Auth | `POST /api/v1/auth/register/supplier` | Yes (UI-Wired) | No | No | Backend controller, atomic `UserAccount` (`Pending`) + `Supplier` insert, `409` duplicate email | **P0 — Critical** |
| `AUTH-004` | Auth | `GET /api/v1/auth/me` | Yes (UI-Wired) | No | No | Backend session restoration returning canonical `UserAccountDto` + 1:1 subtype | **P0 — Critical** |
| `AUTH-005` | Auth | `POST /api/v1/auth/sign-out` | Yes (UI-Wired) | No | No | Backend cookie/session invalidation | **P0 — Critical** |
| `AUTH-006` | Auth | `POST /api/v1/auth/forgot-password` | Yes (UI-Wired) | No | No | **Blocked:** Reset token storage/signing strategy (not in `schema.txt`) + email delivery provider + non-enumerating `200` | **P2 — Medium** |
| `AUTH-007` | Auth | `POST /api/v1/auth/reset-password` | Yes (UI-Wired) | No | No | **Blocked:** Token validation (`410` expired / `400` invalid), password hash update, session revocation | **P2 — Medium** |
| `AUTH-009` | Auth | `POST /api/v1/auth/change-password` | No (Proposed) | No | No | **Needs Agreement:** Current + new password verification; Settings UI currently informational | **P3 — Low** |
| `ADM-001` | Admin/Shared | `GET /api/v1/accounts` | Yes (UI-Wired) | No | No | Backend controller with role-scoped visibility (`Admin` full; `Engineer` active crew/engineers; `Supplier` active admins) | **P0 — Critical** |
| `ADM-002` | Admin | `PATCH /api/v1/accounts/{userId}/status` | Service Only | No | No | Backend lifecycle transition + atomic Worker deactivation (`Task_ID=NULL`, `Assignment_date=NULL`, `Wavailability=0`) + `AdminApiShell` wiring | **P0 — Critical** |
| `ADM-018` | Admin | `POST /api/v1/accounts/staff` | No (Required) | No | No | **Needs Agreement + Pending Frontend & Backend:** Internal staff provisioning (`Administrator`, `Engineer`, `Worker`) | **P1 — High** |
| `CLIENT-001` | Client | `GET /api/v1/work-requests` | Yes (UI-Wired) | No | No | Backend controller scoped by session (`Client` own / `Admin` all) | **P1 — High** |
| `CLIENT-002` | Client | `POST /api/v1/work-requests` | Yes (UI-Wired) | No | No | Backend creation deriving `Client_id` from session, `WRstatus='Pending'` | **P1 — High** |
| `CLIENT-006` | Client | `PATCH /api/v1/work-requests/{wrId}` | No (Required) | No | No | **Pending Frontend & Backend:** Edit own `Pending` unquoted request (replace `PendingBackendError` in `ClientApiShell:191`) | **P1 — High** |
| `CLIENT-007` | Client | `POST /api/v1/work-requests/{wrId}/cancel` | No (Required) | No | No | **Pending Frontend & Backend:** Cancel own `Pending` unquoted request (replace `PendingBackendError` in `ClientApiShell:195`) | **P1 — High** |
| `ADM-003` | Admin | `POST /api/v1/work-requests/{wrId}/decision` | Service Only | No | No | Backend Admin `Approved`/`Rejected` transition + `AdminApiShell` wiring | **P1 — High** |
| `CLIENT-003` | Client | `GET /api/v1/quotations` | Yes (UI-Wired) | No | No | Backend controller scoped by session (`Client` own requests / `Admin` all) | **P1 — High** |
| `ADM-004` | Admin | `POST /api/v1/quotations` | Service Only | No | No | Backend quotation creation deriving `Admin_id` from session + `AdminApiShell` wiring | **P1 — High** |
| `CLIENT-004` | Client | `POST /api/v1/quotations/{cqId}/decision` | Yes (UI-Wired) | No | No | Backend atomic `Accepted`/`Rejected` check (expiry, `Pending`, single-accepted-per-WR `409`) | **P1 — High** |
| `CLIENT-005` | Client/Shared | `GET /api/v1/projects` | Yes (UI-Wired) | No | No | Backend role-scoped listing (`Admin`, `Client`, `Engineer`, `Worker`) | **P1 — High** |
| `CLIENT-008` | Client/Shared | `GET /api/v1/projects/{projectId}` | No (Required) | No | No | **Needs Agreement + Pending Frontend & Backend:** Return project + scoped tasks/team/stock to hydrate `ClientDetails` & `Engineer` context | **P1 — High** |
| `ADM-005` | Admin | `POST /api/v1/projects` | Service Only | No | No | Backend creation enforcing unused `Accepted` quotation + `AdminApiShell` wiring | **P1 — High** |
| `ENG-001` | Engineer/Admin | `PATCH /api/v1/projects/{projectId}` | Yes (UI-Wired) | No | No | Backend update distinguishing Admin full patch vs Main Engineer `completionPercent` on `In progress` project | **P1 — High** |
| `ENG-002` | Engineer | `GET /api/v1/tasks` | Yes (UI-Wired) | No | No | Backend task list + assigned workers derived from `Worker.Task_ID` (**resolve overload conflict with `WRK-001`**) | **P1 — High** |
| `ENG-003` | Engineer | `POST /api/v1/tasks` | Yes (UI-Wired) | No | No | Backend task creation restricted to Main Engineer (`Leader_eng_id`) on `In progress` project / Admin | **P1 — High** |
| `ENG-004` | Engineer/Worker | `PATCH /api/v1/tasks/{taskId}/status` | Yes (UI-Wired) | No | No | Backend status update enforcing Worker `Pending -> In progress` ONLY (never `Completed`) & read-only `On hold`/`Completed` projects | **P1 — High** |
| `ENG-013` | Engineer | `PATCH /api/v1/tasks/{taskId}` | No (Required) | No | No | **Needs Agreement + Pending Frontend & Backend:** Persist both `taskStatus` + `description` from `EngineerDetails.jsx:423` | **P1 — High** |
| `ENG-005` | Engineer | `PATCH /api/v1/workers/{workerUserId}/assignment` | Yes (UI-Wired) | No | No | Backend single-task `Worker.Task_ID` assignment/release with `Active` + `Wavailability=1` checks | **P1 — High** |
| `WRK-001` | Worker | `GET /api/v1/tasks?workerUserId={id}` | Yes (UI-Wired) | No | No | **Needs Agreement (`MISMATCH-01`):** Overloads `/api/v1/tasks` with composite object; recommend migrating to `WRK-002` | **P1 — High** |
| `WRK-002` | Worker | `GET /api/v1/workers/me/assignment` | No (Proposed) | No | No | **Needs Agreement:** Clean composite endpoint replacing `WRK-001` overload | **P1 — High** |
| `ENG-006` | Engineer/Shared | `GET /api/v1/inspections` | Yes (UI-Wired) | No | No | Backend role-scoped listing including `workRequestIds` from `WorkRequestSiteInspection` | **P1 — High** |
| `ADM-006` | Admin | `POST /api/v1/inspections` | Service Only | No | No | Backend creation requiring non-null `P_ID` + optional `WorkRequestSiteInspection` links + `AdminApiShell` wiring | **P1 — High** |
| `ENG-007` | Engineer | `PATCH /api/v1/inspections/{siId}` | Yes (UI-Wired) | No | No | Backend completion restricted to `Cond_Engineer_ID` (on `In progress` project) / Admin | **P1 — High** |
| `ADM-007` | Admin/Shared | `GET /api/v1/warehouses` | Yes (UI-Wired) | No | No | Backend listing of `dbo.Warehouse` | **P1 — High** |
| `ADM-008` | Admin/Shared | `GET /api/v1/materials` | Yes (UI-Wired) | No | No | Backend listing of `dbo.Material` | **P1 — High** |
| `ADM-009` | Admin | `GET /api/v1/inventory/warehouse-stock` | Service Only | No | No | Backend listing of `dbo.WarehouseMaterial` + `AdminApiShell` wiring | **P1 — High** |
| `ENG-008` | Engineer | `GET /api/v1/inventory/project-stock` | Yes (UI-Wired) | No | No | Backend scoped listing of `dbo.ProjectStock` | **P1 — High** |
| `ENG-009` | Engineer | `PATCH /api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | Yes (UI-Wired) | No | No | **Needs Agreement (`MISMATCH-10`):** Currently sends cumulative `consumedQuantity`; confirm cumulative vs atomic delta + concurrency check | **P1 — High** |
| `ENG-010` | Engineer | `GET /api/v1/project-material-requests` | Yes (UI-Wired) | No | No | Backend scoped listing with inline `items` from `ProjectMaterialRequestsMaterial` | **P1 — High** |
| `ENG-011` | Engineer | `POST /api/v1/project-material-requests` | Yes (UI-Wired) | No | No | Backend transactional insert (`ProjectMaterialRequest` + unique lines) by `Leader_eng_id` | **P1 — High** |
| `ADM-017` | Admin | `PATCH /api/v1/project-material-requests/{pmrId}/status` | No (Required) | No | No | **Pending Frontend & Backend:** Admin approval/rejection of Engineer PMRs | **P2 — Medium** |
| `ENG-012` | Engineer/Admin | `GET /api/v1/material-transfers` | Yes (UI-Wired) | No | No | Backend scoped listing joining `TransferringDetails` + `TransferredMaterials` | **P1 — High** |
| `ADM-010` | Admin | `POST /api/v1/material-transfers` | Service Only | No | No | Backend transactional creation deriving `Admin_id` from session + `AdminApiShell` wiring | **P2 — Medium** |
| `ADM-011` | Admin | `PATCH /api/v1/material-transfers/{mtId}/status` | Service Only | No | No | Backend atomic balance mutation (`WarehouseMaterial.Available_Quantity`, `ProjectStock.Allocated_Quantity`) with no reservations + `AdminApiShell` wiring | **P1 — High** |
| `SUP-001` | Supplier/Admin | `GET /api/v1/company-material-requests` | Yes (UI-Wired) | No | No | Backend listing with inline `items` (`Target_unit_price` ONLY — no quantities) | **P1 — High** |
| `ADM-012` | Admin | `POST /api/v1/company-material-requests` | Service Only | No | No | Backend creation deriving `Admin_id` from session + `AdminApiShell` wiring | **P2 — Medium** |
| `SUP-002` | Supplier/Admin | `GET /api/v1/supplier-offers` | Yes (UI-Wired) | No | No | Backend listing scoped by session (`Supplier` own / `Admin` all) with inline `items` | **P1 — High** |
| `SUP-003` | Supplier | `POST /api/v1/supplier-offers` | Yes (UI-Wired) | No | No | Backend creation deriving `Supplier_id` from session, validating CMR open & line codes | **P1 — High** |
| `ADM-013` | Admin | `POST /api/v1/supplier-offers/{soId}/decision` | Service Only | No | No | Backend Admin `Accepted`/`Rejected` decision + `AdminApiShell` wiring | **P1 — High** |
| `SUP-005` | Supplier | `PATCH /api/v1/supplier-offers/{soId}` | No (Proposed) | No | No | **Needs Agreement:** Confirm whether suppliers may edit submitted offers before CMR closing | **P3 — Low** |
| `SUP-004` | Supplier/Admin | `GET /api/v1/payments` | Yes (UI-Wired) | No | No | Backend listing scoped by session (`Supplier` own offers / `Admin` all) joining `PaymentProject` | **P1 — High** |
| `ADM-014` | Admin | `POST /api/v1/payments` | Service Only | No | No | Backend creation deriving `Admin_id` from session, optional `PaymentProject` insert + `AdminApiShell` wiring | **P2 — Medium** |
| `ADM-015` | Admin | `PATCH /api/v1/payments/{payRef}/verify` | Service Only | No | No | Backend Finance Admin verification setting `Verification_date` + `AdminApiShell` wiring | **P1 — High** |
| `COMM-001` | Shared Comm | `GET /api/v1/messages` | Yes (UI-Wired) | No | No | Backend listing scoped to `Sender_ID == me OR Recipient_ID == me`; include sender/recipient names & roles to avoid `USR-{id}` fallback | **P1 — High** |
| `COMM-002` | Shared Comm | `POST /api/v1/messages` | Yes (UI-Wired) | No | No | Backend creation deriving `Sender_ID` from session + role recipient allow-lists (Worker/Supplier) | **P1 — High** |
| `COMM-003` | Shared Comm | `GET /api/v1/complaints` | Yes (UI-Wired) | No | No | Backend listing scoped by session (`Admin` all / `Client` & `Supplier` own) | **P1 — High** |
| `COMM-004` | Shared Comm | `POST /api/v1/complaints` | Yes (UI-Wired) | No | No | Backend creation deriving `Comp_User_ID` from session | **P1 — High** |
| `ADM-016` | Admin | `PATCH /api/v1/complaints/{comId}/status` | Service Only | No | No | Backend Admin status update (`Open`/`Resolved`) + `AdminApiShell` wiring | **P2 — Medium** |
| `COMM-005` | Shared Comm | `GET /api/v1/messages/recipients` | No (Required) | No | No | **Pending Frontend & Backend:** Scoped recipient list for Client & Engineer compose dialogs (`recipients: []` currently) | **P1 — High** |
| `ADM-019` | Admin | `POST`/`PATCH /api/v1/warehouses` | No (Proposed) | No | No | **Needs Agreement:** Warehouse catalog management | **P3 — Low** |
| `ADM-020` | Admin | `POST /api/v1/materials` | No (Proposed) | No | No | **Needs Agreement:** Material catalog creation | **P3 — Low** |
| `ADM-021` | Admin | `GET /api/v1/reports/summary` | No (Proposed) | No | No | **Needs Agreement:** Server-side aggregated analytics for `Reports.jsx` | **P3 — Low** |

---

## 2. Existing Backend Endpoints Ready for Frontend Integration

| Endpoint | Verified Source | Integration Readiness |
|---|---|---|
| `GET /health` (`AUTH-008`) | `backend/src/routes/index.ts` & `backend/src/app.ts` on `http://localhost:5080` | **Verified & Ready.** `apiClient.checkHealth()` and `authService.checkBackendHealth()` target `${VITE_API_BASE_URL}/health` and parse plain-text `"Healthy"`. Configured credentialed CORS (`ALLOWED_ORIGINS`, default `http://localhost:5173`) and RFC 7807 `ProblemDetails` error handling are active in `backend/src/app.ts`. |

No `/api/v1/*` business endpoints are implemented yet in `backend/`.

---

## 3. Contract Mismatch & Integration Gap Register

The following 10 verified discrepancies were discovered by cross-checking `frontend/src/services/domains/*.js`, `*ApiShell` components, `mappers.js`, `waslaSchema.js`, `backend/src/WASLA.API/Program.cs`, and `schema.txt`:

| Mismatch ID | Severity | Affected Endpoint(s) | Exact Discrepancy (Code Evidence) | Required Resolution |
|---|---|---|---|---|
| **MISMATCH-01** | **High** | `ENG-002` vs `WRK-001` (`GET /api/v1/tasks`) | `taskService.listTasks` (`taskService.js:10`) expects `Page<ProjectTaskDto>` from `GET /api/v1/tasks`, whereas `taskService.getWorkerAssignment` (`taskService.js:69`) calls the exact same path with `?workerUserId=` and `WorkerApiShell` (`WorkerPage.jsx:137-173`) expects a composite object `{ worker, assignedTask, project, supervisor, mainEngineer, isReadOnly }`. | Adopt dedicated `WRK-002` (`GET /api/v1/workers/me/assignment`) or formally agree on composite response when `workerUserId` is present. |
| **MISMATCH-02** | **High** | `CLIENT-003`, `CLIENT-005`, `SUP-004`, `COMM-003` | Domain service `apiCall` implementations omit `clientId` (`projectService.js:59,107`), `leaderEngId` (`projectService.js:107`), `supplierId` (`paymentService.js:9`), and `compUserId` (`complaintService.js:9`) from HTTP query strings even though callers pass them. | Backend MUST scope all non-Admin list responses by authenticated session `User_ID` automatically. Optionally support these query parameters for Admin filtering. |
| **MISMATCH-03** | **High (Security)** | `ADM-010`, `ADM-012`, `ADM-014`, `SUP-003`, `COMM-002`, `COMM-004` | Frontend request bodies include actor IDs (`adminId`, `supplierId`, `senderId`, `compUserId`) because client-side validators are shared with local dev store, whereas `CLIENT-002`, `ADM-004`, `CLIENT-004`, `ADM-015` omit actor IDs from bodies. | Backend MUST derive acting `User_ID` exclusively from the authenticated session cookie and ignore or reject spoofed actor IDs in JSON bodies. |
| **MISMATCH-04** | **Medium** | `ENG-004` vs `ENG-013` | `EngineerDetails.jsx:423-442` submits `{ taskStatus, description }` on task save, but `EngineerApiShell` (`EngineerPage.jsx:224`) calls `PATCH /api/v1/tasks/{taskId}/status` with `{ taskStatus }` only, silently discarding `description`. | Implement `ENG-013` (`PATCH /api/v1/tasks/{taskId}`) accepting `{ taskStatus?, description? }` and wire `EngineerApiShell` to it. |
| **MISMATCH-05** | **High** | `CLIENT-005`/`CLIENT-008`, `ENG-002`, `COMM-001`/`COMM-005` | `ClientApiShell` (`ClientPage.jsx:168-174`) hardcodes `tasks: []`, `team: []`, `stocks: []`, `recipients: []`, `activityItems: []`. `EngineerApiShell` (`EngineerPage.jsx:174,197`) hardcodes `taskContextProjects: {}`, `recipients: []`. `messageService.listThreadsForUser` (`messageService.js:25`) has no `directoryById`, falling back to `USR-{id}` labels. | Implement `CLIENT-008` and `COMM-005`, and include `senderName`/`senderRole`/`recipientName`/`recipientRole` on `MessageDto` (plus `projectSummary` on supervised `ProjectTaskDto`). |
| **MISMATCH-06** | **Medium** | `CLIENT-006`, `CLIENT-007` | Client UI displays Edit and Cancel buttons for `Pending` unquoted requests (`ClientDetails.jsx:200-210`), but `ClientApiShell` (`ClientPage.jsx:189-195`) throws `PendingBackendError` because no service or Backend endpoint exists yet. | Implement `PATCH /api/v1/work-requests/{wrId}` and `POST /api/v1/work-requests/{wrId}/cancel`, then wire `projectService` + `ClientApiShell`. |
| **MISMATCH-07** | **Medium** | `ADM-002`–`ADM-016` (`AdminApiShell`) | `AdminApiShell` (`AdminPage.jsx:283-320`) fetches only 9 of 17 admin read collections and renders `WorkspaceGate kind="pending-backend"` without wiring the 13 existing Admin domain service methods. | Implement Backend Admin endpoints first, then hydrate and wire `AdminApiShell` to `AdminPreviewShell`-equivalent live components. |
| **MISMATCH-08** | **Medium (Schema Gap)** | `AUTH-006`, `AUTH-007` | `authService.js` calls `POST /api/v1/auth/forgot-password` and `POST /api/v1/auth/reset-password`, but `schema.txt` contains no password-reset token table or column on `UserAccount`. | Backend team to decide between stateless signed Data Protection tokens (stamped with current password hash), Redis/distributed cache, or a schema migration adding a token table. |
| **MISMATCH-09** | **High (Infra)** | All `/api/v1/*` + `/health` | `backend/src/WASLA.API/Program.cs` has no CORS middleware (`AllowCredentials()`), no Authentication/Authorization middleware, no EF Core `DbContext` registration, no `ProblemDetails`, and no OpenAPI/Swagger setup. | Implement core ASP.NET Core pipeline before any endpoint integration testing. |
| **MISMATCH-10** | **Medium** | `CLIENT-004` vs `ADM-003`/`ADM-013`; `ENG-009`; `AUTH-002` | (a) Decision body key is `{ "decision" }` on `CLIENT-004` but `{ "status" }` on `ADM-003` and `ADM-013`. (b) `ENG-009` sends cumulative `{ "consumedQuantity" }` rather than delta — concurrent site logs risk lost updates without optimistic concurrency or delta semantics. (c) Note: `waslaSchema.js:215` strictly rejects `clientType` on `AUTH-002` (matching `dbo.Client`, which has only `User_ID` and `Caddress`). | Backend team to honor exact existing JSON field names (or agree on a coordinated Frontend+Backend rename) and add optimistic concurrency / atomic update logic on `ProjectStock`. |

---

## 4. Missing Database Capabilities (Relative to `schema.txt` 29 Tables)

| Capability | Affected Feature | Status in `schema.txt` | Recommendation |
|---|---|---|---|
| Password reset token persistence | `AUTH-006`, `AUTH-007` | Not present | Use ASP.NET Core Data Protection signed expiring tokens bound to current `Upassword` hash (zero schema change) OR agree on a new token table |
| Message read/unread state | `LOCAL-002` (`Admin` inbox) | `dbo.[Message]` has no `IsRead` / `ReadAt` column | Defer or add nullable `Mread_at DATETIME2(0)` in a future schema revision |
| Persistent user notifications | `LOCAL-003` (Activity drawers) | No `Notification` table | Keep derived client-side from existing domain queries (no table required) |
| Client payment submissions, Material Surplus, Inventory Reservations, Worker Daily Logs / Attendance | Explicitly unsupported routes & UI notices | Intentionally absent from approved 29-table schema | Do NOT create tables or endpoints |

---

## 5. Security Dependencies (Must Be Agreed Before Phase 1 Coding)

1. **Session Cookie + CORS Contract:** `apiClient.js` sends `credentials: "include"`. Backend must configure explicit CORS origins (`http://localhost:5173`, `http://localhost:4173`, staging/prod origins) with `AllowCredentials()`, `HttpOnly`, `Secure` (HTTPS), `SameSite=Lax` (same-site) or `SameSite=None; Secure` (cross-site), and CSRF mitigation if cross-site cookies are used.
2. **Password Hashing:** `dbo.UserAccount.Upassword` is `NVARCHAR(255)`. Backend must store strong salted hashes (Argon2id / PBKDF2 `PasswordHasher<T>` / BCrypt) and NEVER return `Upassword` in any DTO or error log.
3. **Structured Status Denials:** Return `401` with `application/problem+json` on missing/expired session (triggers `SessionExpiredError` -> Session Expired screen). Return `403` with `code: "ACCOUNT_PENDING" | "ACCOUNT_INACTIVE"` and `accStatus` on Pending/Inactive sign-in attempts (routes directly to `/account/pending` or `/account/inactive`).
4. **Server-Side Authorization & Row-Level Scoping:** Every endpoint must verify `Uacc_status == 'Active'`, exact subtype membership (`Administrator` / `Engineer` / `Client` / `Supplier` / `Worker`), `Administrator.Adepartment` scoping (e.g., Finance vs Operations), `Project.Leader_eng_id` vs `ProjectTask.Supervisor_eng_id` vs `SiteInspection.Cond_Engineer_ID`, `On hold`/`Completed` read-only locks, and Worker `Pending -> In progress` transition cap.

---

## 6. Recommended Backend Implementation Priority Order

### Phase 0 — Core Infrastructure & Security Foundation (Week 1)
1. EF Core `WaslaDbContext` + entity configurations matching all 29 tables in `schema.txt` (including exact SQL column names `QCsummary`, `QCdecision_status`, `dbo.[Message]`, composite PKs, and `CHECK` constraints).
2. CORS (`AllowCredentials()`), Cookie Authentication, Authorization policies, RFC 7807 `ProblemDetails` middleware, and Swashbuckle/OpenAPI generation.
3. **`AUTH-001`–`AUTH-005`** (`sign-in`, `register/client`, `register/supplier`, `me`, `sign-out`) + **`ADM-001`** (`GET /api/v1/accounts`) + **`ADM-002`** (`PATCH /api/v1/accounts/{userId}/status`).

### Phase 1 — Core Client & Admin Pre-Project Pipeline
4. **`CLIENT-001`–`CLIENT-005`**, **`CLIENT-006`–`CLIENT-007`** (Work Requests & Quotations), **`ADM-003`–`ADM-005`** (Work Request decision, Quotation creation, Project creation), **`CLIENT-008`** (Project detail).

### Phase 2 — Site Execution (Engineer & Worker)
5. **`ENG-001`–`ENG-013`** (Projects patch, Tasks CRUD/status, single Worker assignment, Site Inspections, Project Stock & Consumption, PMRs, Material Transfers read), **`WRK-002`** (or `WRK-001` resolution), **`ADM-006`–`ADM-009`**, **`ADM-011`**, **`ADM-017`**.

### Phase 3 — Procurement, Supplier Payments & Communication
6. **`SUP-001`–`SUP-004`**, **`ADM-010`**, **`ADM-012`–`ADM-016`**, **`COMM-001`–`COMM-005`** (CMRs, Supplier Offers, Supplier Payments & Verification, Direct Messages + Recipients, Complaints).

### Phase 4 — Password Recovery, Staff Provisioning & Proposed Enhancements
7. **`ADM-018`** (Internal staff provisioning), **`AUTH-006`–`AUTH-007`** (Forgot/Reset password once token & email approach is finalized), plus optional **`AUTH-009`**, **`SUP-005`**, **`ADM-019`–`ADM-021`** if agreed.

---

## 7. OpenAPI / Swagger Preparation Evaluation

A formal OpenAPI 3.1 specification should **NOT** be generated yet as a mock file claiming unimplemented routes exist. Instead, the ASP.NET Core Backend team should generate OpenAPI directly from real controllers (`Microsoft.AspNetCore.OpenApi` or `Swashbuckle.AspNetCore`) as each phase is built:

1. **Confirmed Contracts Ready for Immediate OpenAPI Modeling:**
   - `GET /health` (already live).
   - The 36 Frontend UI-wired `/api/v1/*` contracts (except resolving `WRK-001` -> `WRK-002`) and 13 Admin service-defined contracts whose exact URLs, methods, query parameters, and validation rules are already locked in `frontend/src/services/domains/*.js` and `waslaSchema.js`.
   - Canonical DTO schemas defined in `frontend/src/services/api/mappers.js` (`UserAccountDto`, `WorkRequestDto`, `ClientQuotationDto`, `ProjectDto`, `ProjectTaskDto`, `SiteInspectionDto`, `WarehouseDto`, `MaterialDto`, `WarehouseStockDto`, `ProjectStockDto`, `ProjectMaterialRequestDto`, `CompanyMaterialRequestDto`, `SupplierOfferDto`, `MaterialTransferDto`, `PaymentDto`, `MessageDto`, `ComplaintDto`, `PagedResult<T>`, and RFC 7807 `ProblemDetails` with optional `code` and `accStatus`).
2. **Contracts Requiring Backend Team Approval Before Freezing OpenAPI:**
   - `WRK-001` vs `WRK-002` (eliminating polymorphic `GET /api/v1/tasks`).
   - `CLIENT-006`, `CLIENT-007`, `CLIENT-008`, `ENG-013`, `ADM-017`, `ADM-018`, `COMM-005` (Category C).
   - `AUTH-009`, `SUP-005`, `ADM-019`, `ADM-020`, `ADM-021` (Category D).
   - Whether `ENG-009` keeps cumulative `consumedQuantity` (with concurrency token/ETag) or switches to delta semantics.
   - Decision body property standardization (`decision` vs `status` on `CLIENT-004` vs `ADM-003`/`ADM-013`).
3. **Authentication Scheme to Confirm in OpenAPI `components.securitySchemes`:**
   - Primary recommendation matching `apiClient.js` (`credentials: "include"`): `cookieAuth` (`type: apiKey`, `in: cookie`, `name: <agreed cookie name>`). If the Backend team prefers JWT Bearer tokens instead of HttpOnly cookies, a coordinated update to `apiClient.js` and `AuthContext.jsx` will be required.
