# WASLA — Backend API Integration Status & Mismatch Tracker (`API-INTEGRATION-STATUS.md`)

**Document Role:** Official Backend Team Implementation Tracker, Contract Mismatch Register & OpenAPI Preparation Guide
**Last Audited Against Code:** `frontend/src/**`, `backend/src/**`, `schema.txt` (`WASLA_DB` — 29 tables)
**Companion Documents:** [`API-ENDPOINTS.md`](./API-ENDPOINTS.md) | [`API-DATA-CONTRACTS.md`](./API-DATA-CONTRACTS.md)

---

## 1. Master Implementation Tracker

This tracker records the WASLA source at commit `daca453`. It uses the categories in the [endpoint catalog](./API-ENDPOINTS.md) and the wire shapes and SQL mappings in the [data contracts](./API-DATA-CONTRACTS.md).

- **Backend source-confirmed:** `AUTH-008` is mapped in `Program.cs` and its Frontend utility is mock-tested. A live HTTP probe was outside this audit.
- **Pending Backend:** 39 UI-wired and 13 service-only Frontend contracts have no corresponding Backend route. UI-wired means an API-mode caller exists. Availability still depends on Backend and companion contracts.
- **Required:** Seven handoff operations have no current HTTP implementation in either application. Their payloads are pending joint agreement.
- **Proposed:** Six previously listed operations require owner or team agreement and have no current HTTP implementation.
- **Blocked:** A stated dependency prevents implementing the complete workflow as documented. Verification is recorded independently from priority.

| Endpoint ID | Domain | Method & Path | Frontend Ready | Backend Implemented | Verified | Missing Requirements | Priority |
|---|---|---|---|---|---|---|---|
| `AUTH-008` | Auth/System | `GET /health` | Service Only | Yes (`Program.cs:8`) | Source + mocked client; no live probe | Optional UI health indicator (not required) | Infra implemented |
| `AUTH-001` | Auth | `POST /api/v1/auth/sign-in` | Yes (UI-Wired) | No | No | Backend controller, password hashing, HttpOnly cookie issuance, CORS `AllowCredentials`, `403` Pending/Inactive ProblemDetails | **P0 — Critical** |
| `AUTH-002` | Auth | `POST /api/v1/auth/register/client` | Yes (UI-Wired) | No | No | Backend controller, atomic `UserAccount` (`Pending`) + `Client` insert, `409` duplicate email | **P0 — Critical** |
| `AUTH-003` | Auth | `POST /api/v1/auth/register/supplier` | Yes (UI-Wired) | No | No | Backend controller, atomic `UserAccount` (`Pending`) + `Supplier` insert, `409` duplicate email | **P0 — Critical** |
| `AUTH-004` | Auth | `GET /api/v1/auth/me` | Yes (UI-Wired) | No | No | Backend session restoration returning canonical `UserAccountDto` + 1:1 subtype | **P0 — Critical** |
| `AUTH-005` | Auth | `POST /api/v1/auth/sign-out` | Yes (UI-Wired) | No | No | Backend cookie/session invalidation | **P0 — Critical** |
| `AUTH-006` | Auth | `POST /api/v1/auth/forgot-password` | Yes (UI-Wired) | No | No | **Blocked:** Reset token storage/signing strategy (not in `schema.txt`) + email delivery provider + non-enumerating `200` | **P2 — Medium** |
| `AUTH-007` | Auth | `POST /api/v1/auth/reset-password` | Yes (UI-Wired) | No | No | **Blocked:** Token validation (`410` expired / `400` invalid), password hash update, session revocation | **P2 — Medium** |
| `AUTH-009` | Auth | `POST /api/v1/auth/change-password` | No (Proposed) | No | No | **Needs Agreement:** Current + new password verification; Settings UI currently informational | **P3 — Low** |
| `ADM-001` | Admin/Shared | `GET /api/v1/accounts` | Yes (UI-Wired) | No | No | Backend controller with role-scoped visibility (Admin directory, minimal active Worker/Engineer lookups for Engineer and active Admin lookups for Supplier) | **P0 — Critical** |
| `ADM-002` | Admin | `PATCH /api/v1/accounts/{userId}/status` | Service Only | No | No | Backend lifecycle transition + atomic Worker deactivation (`Task_ID=NULL`, `Assignment_date=NULL`, `Wavailability=0`); preserve both rows, Worker ID and all references; validate only the three allowed statuses; wire `AdminApiShell` | **P0 — Critical** |
| `ADM-018` | Admin | `POST /api/v1/accounts/staff` | No (Required) | No | No | **Needs Agreement + Pending Frontend & Backend:** Internal staff provisioning (`Administrator`, `Engineer`, `Worker`) | **P1 — High** |
| `CLIENT-001` | Client | `GET /api/v1/work-requests` | Yes (UI-Wired) | No | No | Backend controller scoped by session (`Client` own / `Admin` all) | **P1 — High** |
| `CLIENT-002` | Client | `POST /api/v1/work-requests` | Yes (UI-Wired) | No | No | Backend creation deriving `Client_id` from session, `WRstatus='Pending'` | **P1 — High** |
| `CLIENT-006` | Client | `PATCH /api/v1/work-requests/{wrId}` | No (Required) | No | No | **Pending Frontend & Backend:** Edit own `Pending` unquoted request (replace `PendingBackendError` in `ClientApiShell`) | **P1 — High** |
| `CLIENT-007` | Client | `POST /api/v1/work-requests/{wrId}/cancel` | No (Required) | No | No | **Pending Frontend & Backend:** Cancel own `Pending` unquoted request (replace `PendingBackendError` in `ClientApiShell`) | **P1 — High** |
| `ADM-003` | Admin | `POST /api/v1/work-requests/{wrId}/decision` | Service Only | No | No | Backend Admin `Approved`/`Rejected` transition + `AdminApiShell` wiring | **P1 — High** |
| `CLIENT-003` | Client | `GET /api/v1/quotations` | Yes (UI-Wired) | No | No | Backend controller scoped by session (`Client` own requests / `Admin` all) | **P1 — High** |
| `ADM-004` | Admin | `POST /api/v1/quotations` | Service Only | No | No | Backend quotation creation deriving `Admin_id` from session + `AdminApiShell` wiring | **P1 — High** |
| `CLIENT-004` | Client | `POST /api/v1/quotations/{cqId}/decision` | Yes (UI-Wired) | No | No | Backend atomic `Accepted`/`Rejected` check (expiry, `Pending`, single-accepted-per-WR `409`) | **P1 — High** |
| `CLIENT-005` | Client/Shared | `GET /api/v1/projects` | Yes (UI-Wired) | No | No | Backend role-scoped listing (`Admin`, `Client`, `Engineer`, `Worker`) | **P1 — High** |
| `CLIENT-008` | Client/Shared | `GET /api/v1/projects/{projectId}` | No (Required) | No | No | **Needs Agreement + Pending Frontend & Backend:** Return project + scoped tasks/team/stock to hydrate `ClientDetails` & `Engineer` context | **P1 — High** |
| `ADM-005` | Admin | `POST /api/v1/projects` | Service Only | No | No | Backend creation enforcing unused `Accepted` quotation + `AdminApiShell` wiring | **P1 — High** |
| `ENG-001` | Engineer/Admin | `PATCH /api/v1/projects/{projectId}` | Yes (UI-Wired) | No | No | Backend update distinguishing Admin-approved patch fields vs Main Engineer `completionPercent` on `In progress` project | **P1 — High** |
| `ENG-002` | Engineer | `GET /api/v1/tasks` | Yes (UI-Wired) | No | No | Backend task list + assigned workers derived from `Worker.Task_ID` (**resolve overload conflict with `WRK-001`**) | **P1 — High** |
| `ENG-003` | Engineer | `POST /api/v1/tasks` | Yes (UI-Wired) | No | No | Backend task creation restricted to Main Engineer (`Leader_eng_id`) on `In progress` project / Admin | **P1 — High** |
| `ENG-004` | Engineer/Worker | `PATCH /api/v1/tasks/{taskId}/status` | Yes (UI-Wired) | No | No | Backend status update enforcing Worker `Pending -> In progress` ONLY (never `Completed`) & read-only `On hold`/`Completed` projects | **P1 — High** |
| `ENG-013` | Engineer | `PATCH /api/v1/tasks/{taskId}` | No (Required) | No | No | **Needs Agreement + Pending Frontend & Backend:** Persist both `taskStatus` + `description` from `EngineerDetails.jsx` | **P1 — High** |
| `ENG-005` | Engineer | `PATCH /api/v1/workers/{workerUserId}/assignment` | Yes (UI-Wired) | No | No | Backend single-task `Worker.Task_ID` assignment/release with `Active` + `Wavailability=1` checks | **P1 — High** |
| `WRK-001` | Worker | `GET /api/v1/tasks?workerUserId={workerUserId}` | Yes (UI-Wired) | No | No | **Needs Agreement (`MISMATCH-01`):** Overloads `/api/v1/tasks` with composite object; recommend migrating to `WRK-002` | **P1 — High** |
| `WRK-002` | Worker | `GET /api/v1/workers/me/assignment` | No (Proposed) | No | No | **Needs Agreement:** Clean composite endpoint replacing `WRK-001` overload | **P1 — High** |
| `ENG-006` | Engineer/Shared | `GET /api/v1/inspections` | Yes (UI-Wired) | No | No | Backend role-scoped listing including `workRequestIds` from `WorkRequestSiteInspection` | **P1 — High** |
| `ADM-006` | Admin | `POST /api/v1/inspections` | Service Only | No | No | Backend creation requiring non-null `P_ID` + optional `WorkRequestSiteInspection` links + `AdminApiShell` wiring | **P1 — High** |
| `ENG-007` | Engineer | `PATCH /api/v1/inspections/{siId}` | Yes (UI-Wired) | No | No | Backend completion restricted to `Cond_Engineer_ID` (on `In progress` project) / Admin | **P1 — High** |
| `ADM-007` | Admin/Shared | `GET /api/v1/warehouses` | Yes (UI-Wired) | No | No | Backend Warehouse list for Admin and Supplier. Proposed Engineer access requires confirmation | **P1 — High** |
| `ADM-008` | Admin/Shared | `GET /api/v1/materials` | Yes (UI-Wired) | No | No | Backend listing of `dbo.Material` | **P1 — High** |
| `ADM-009` | Admin | `GET /api/v1/inventory/warehouse-stock` | Service Only | No | No | Backend listing of `dbo.WarehouseMaterial` + `AdminApiShell` wiring | **P1 — High** |
| `ENG-008` | Engineer | `GET /api/v1/inventory/project-stock` | Yes (UI-Wired) | No | No | Backend scoped listing of `dbo.ProjectStock` | **P1 — High** |
| `ENG-009` | Engineer | `PATCH /api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | Yes (UI-Wired) | No | No | **Needs Agreement (`MISMATCH-10`):** Currently sends cumulative `consumedQuantity`; confirm cumulative vs atomic delta + concurrency check | **P1 — High** |
| `ENG-010` | Engineer | `GET /api/v1/project-material-requests` | Yes (UI-Wired) | No | No | Backend scoped listing with inline `items` from `ProjectMaterialRequestsMaterial` | **P1 — High** |
| `ENG-011` | Engineer | `POST /api/v1/project-material-requests` | Yes (UI-Wired) | No | No | Backend transactional insert (`ProjectMaterialRequest` + unique lines) by `Leader_eng_id` | **P1 — High** |
| `ADM-017` | Admin | `PATCH /api/v1/project-material-requests/{pmrId}/status` | No (Required) | No | No | **Pending Frontend & Backend:** Independent Admin PMR status and fulfillment; preserve material lines and never require a transfer link | **P2 — Medium** |
| `ENG-012` | Engineer/Admin | `GET /api/v1/material-transfers` | Yes (UI-Wired) | No | No | Backend scoped listing joining `TransferringDetails` + `TransferredMaterials` | **P1 — High** |
| `ADM-010` | Admin | `POST /api/v1/material-transfers` | Service Only | No | No | Backend transactional creation with the three approved route shapes and session actor, then `AdminApiShell` wiring. Confirm `MTtype` literals | **P2 — Medium** |
| `ADM-011` | Admin | `PATCH /api/v1/material-transfers/{mtId}/status` | Service Only | No | No | Backend atomic balance mutation (`WarehouseMaterial.Available_Quantity`, `ProjectStock.Allocated_Quantity`) without reservations, with confirmed stock posting timing and retry guards, then `AdminApiShell` wiring | **P1 — High** |
| `SUP-001` | Supplier/Admin | `GET /api/v1/company-material-requests` | Yes (UI-Wired) | No | No | Backend listing with inline `items` (`Target_unit_price` ONLY — no quantities) | **P1 — High** |
| `ADM-012` | Admin | `POST /api/v1/company-material-requests` | Service Only | No | No | Backend creation deriving `Admin_id` from session + `AdminApiShell` wiring | **P2 — Medium** |
| `SUP-002` | Supplier/Admin | `GET /api/v1/supplier-offers` | Yes (UI-Wired) | No | No | Backend listing scoped by session (`Supplier` own / `Admin` all) with inline `items` | **P1 — High** |
| `SUP-003` | Supplier | `POST /api/v1/supplier-offers` | Yes (UI-Wired) | No | No | Backend creation deriving `Supplier_id` from session, validating CMR open & line codes | **P1 — High** |
| `ADM-013` | Admin | `POST /api/v1/supplier-offers/{soId}/decision` | Service Only | No | No | Backend Admin `Accepted`/`Rejected` decision + `AdminApiShell` wiring | **P1 — High** |
| `SUP-005` | Supplier | `PATCH /api/v1/supplier-offers/{soId}` | No (Proposed) | No | No | **Needs Agreement:** Confirm whether suppliers may edit submitted offers before CMR closing | **P3 — Low** |
| `SUP-004` | Supplier/Admin | `GET /api/v1/payments` | Yes (UI-Wired) | No | No | Backend listing scoped by session (`Supplier` own offers / `Admin` all) joining `PaymentProject`; `Admin_id` = verifying Administrator only | **P1 — High** |
| `ADM-014` | Admin | `POST /api/v1/payments` | Service Only | No | No | **Blocked — Requires Owner Clarification:** Pending payment needs non-null verifier FK despite no verification. Existing body has `adminId`; never use it or the recording session actor as presumptive verifier | **P2 — Medium** |
| `ADM-015` | Admin | `PATCH /api/v1/payments/{payRef}/verify` | Service Only | No | No | Finance Admin verification atomically records the actual verifier and verification time. Pre-verification storage and Rejected attribution are open | **P1 — High** |
| `COMM-001` | Shared Comm | `GET /api/v1/messages` | Yes (UI-Wired) | No | No | Backend listing scoped to `Sender_ID == me OR Recipient_ID == me`; wire an authorized directory projection because inline metadata is dropped | **P1 — High** |
| `COMM-002` | Shared Comm | `POST /api/v1/messages` | Yes (UI-Wired) | No | No | Backend creation deriving `Sender_ID` from session + role recipient allow-lists (Worker/Supplier) | **P1 — High** |
| `COMM-003` | Shared Comm | `GET /api/v1/complaints` | Yes (UI-Wired) | No | No | Backend listing scoped by session (`Admin` all / `Client` & `Supplier` own) | **P1 — High** |
| `COMM-004` | Shared Comm | `POST /api/v1/complaints` | Yes (UI-Wired) | No | No | Backend creation deriving `Comp_User_ID` from session | **P1 — High** |
| `ADM-016` | Admin | `PATCH /api/v1/complaints/{comId}/status` | Service Only | No | No | Backend Admin status update (`Open`/`Resolved`) + `AdminApiShell` wiring | **P2 — Medium** |
| `COMM-005` | Shared Comm | `GET /api/v1/messages/recipients` | No (Required) | No | No | **Pending Frontend & Backend:** Scoped recipient list for Client & Engineer compose dialogs (`recipients: []` currently) | **P1 — High** |
| `ADM-019` | Admin | `POST /api/v1/warehouses` / `PATCH /api/v1/warehouses/{warId}` | No (Proposed) | No | No | **Needs Agreement:** Warehouse catalog management | **P3 — Low** |
| `ADM-020` | Admin | `POST /api/v1/materials` | No (Proposed) | No | No | **Needs Agreement:** Material catalog creation | **P3 — Low** |
| `ADM-021` | Admin | `GET /api/v1/reports/summary` | No (Proposed) | No | No | **Needs Agreement:** Server-side aggregated analytics for `Reports.jsx` | **P3 — Low** |
| `AUTH-010` | Auth/Account | `PATCH /api/v1/auth/me/profile` | Yes (UI-Wired) | No | No | Self-only, role-specific edits and full updated account DTO. Avatar storage open | **P1 — High** |
| `REC-001` | Recruitment | `POST /api/v1/job-applications` | Yes (UI-Wired) | No | No | **Blocked** on durable application storage and retention. Public validated intake requires a receipt `id` | **P2 — Medium** |
| `REC-002` | Recruitment | `GET /api/v1/admin/job-applications` | Yes (UI-Wired) | No | No | **Blocked** on durable application storage and access policy. Current Admin review excludes Finance and expects `{ items: [] }` | **P2 — Medium** |

---

## 2. Backend Route Verified in Source

| Endpoint | Verified Source | Integration Readiness |
|---|---|---|
| `GET /health` (`AUTH-008`) | `backend/src/WASLA.API/Program.cs:8` calls `MapHealthChecks("/health")` | Backend implemented in source. `apiFoundation.test.js` tests the client utility with mocked Fetch. No mounted UI trigger or live probe. No SQL health check or CORS is configured in the scaffold. |

No other Backend endpoints exist in `backend/` at the time of this audit.

---

## 3. Contract Mismatch & Integration Gap Register

The following gaps and conflicts were identified by cross-checking `frontend/src/services/domains/*.js`, `*ApiShell` components, `mappers.js`, `waslaSchema.js`, `backend/src/WASLA.API/Program.cs`, and `schema.txt`:

| Mismatch ID | Severity | Affected Endpoint(s) | Exact Discrepancy (Code Evidence) | Required Resolution |
|---|---|---|---|---|
| **MISMATCH-01** | **High** | `ENG-002` vs `WRK-001` (`GET /api/v1/tasks`) | `taskService.listTasks` (`taskService.js`) expects `Page<ProjectTaskDto>` from `GET /api/v1/tasks`, whereas `taskService.getWorkerAssignment` (`taskService.js`) calls the exact same path with `?workerUserId=` and `WorkerApiShell` (`WorkerPage.jsx`) expects a composite object `{ worker, assignedTask, project, supervisor, mainEngineer, isReadOnly }`. | Adopt dedicated `WRK-002` (`GET /api/v1/workers/me/assignment`) or formally agree on composite response when `workerUserId` is present. |
| **MISMATCH-02** | **High** | `CLIENT-003`, `CLIENT-005`, `SUP-004`, `COMM-003` | Domain service `apiCall` implementations omit `clientId` (`projectService.js`), `leaderEngId` (`projectService.js`), `supplierId` (`paymentService.js`), and `compUserId` (`complaintService.js`) from HTTP query strings even though these options exist in the services. Some shells rely entirely on session scoping. | Backend MUST scope all non-Admin list responses by authenticated session `User_ID` automatically. Optionally support these query parameters for Admin filtering. |
| **MISMATCH-03** | **High (Security)** | `ADM-010`, `ADM-012`, `SUP-003`, `COMM-002`, `COMM-004` | Frontend request bodies include actor IDs (`adminId`, `supplierId`, `senderId`, `compUserId`) because client-side validators are shared with local dev store, whereas `CLIENT-002`, `ADM-004`, `CLIENT-004`, `ADM-015` omit actor IDs from bodies. | Backend MUST derive acting `User_ID` exclusively from the authenticated session cookie and ignore or reject spoofed actor IDs in JSON bodies. `ADM-014` is a separate semantic conflict because `Payment.Admin_id` is the actual verifier; see `MISMATCH-11`. |
| **MISMATCH-04** | **Medium** | `ENG-004` vs `ENG-013` | `EngineerDetails.jsx` submits `{ taskStatus, description }` on task save, but `EngineerApiShell` (`EngineerPage.jsx`) calls `PATCH /api/v1/tasks/{taskId}/status` with `{ taskStatus }` only, silently discarding `description`. | Implement `ENG-013` (`PATCH /api/v1/tasks/{taskId}`) accepting `{ taskStatus?, description? }` and wire `EngineerApiShell` to it. |
| **MISMATCH-05** | **High** | `CLIENT-005`/`CLIENT-008`, `ENG-002`, `COMM-001`/`COMM-005` | `ClientApiShell` (`ClientPage.jsx`) hardcodes `tasks: []`, `team: []`, `stocks: []`, `recipients: []`, `activityItems: []`. `EngineerApiShell` (`EngineerPage.jsx`) hardcodes `taskContextProjects: {}`, `recipients: []`. `messageService.listThreadsForUser` (`messageService.js`) has no `directoryById`, falling back to `USR-{id}` labels. | Agree `CLIENT-008` and `COMM-005` projections and wire them. `mapMessageDto` drops inline names and `mapProjectTaskDto` derives workers only from its separate array argument. Additional inline properties will require mapper changes or a Frontend join using authorized data. |
| **MISMATCH-06** | **Medium** | `CLIENT-006`, `CLIENT-007` | Client UI displays Edit and Cancel buttons for `Pending` unquoted requests (`ClientDetails.jsx`), but `ClientApiShell` (`ClientPage.jsx`) throws `PendingBackendError` because no service or Backend endpoint exists yet. | Implement `PATCH /api/v1/work-requests/{wrId}` and `POST /api/v1/work-requests/{wrId}/cancel`, then wire `projectService` + `ClientApiShell`. |
| **MISMATCH-07** | **Medium** | `ADM-002`–`ADM-016` (`AdminApiShell`) | `AdminApiShell` (`AdminPage.jsx`) makes nine read calls and then unconditionally renders `WorkspaceGate kind="pending-backend"` after successful hydration. Twelve mutations and one warehouse-stock read are service-only. Admin profile and recruitment use separate branches. | Implement Backend Admin endpoints first, then hydrate and wire `AdminApiShell` to `AdminPreviewShell`-equivalent live components. |
| **MISMATCH-08** | **Medium (Schema Gap)** | `AUTH-006`, `AUTH-007` | `authService.js` calls `POST /api/v1/auth/forgot-password` and `POST /api/v1/auth/reset-password`, but `schema.txt` contains no password-reset token table or column on `UserAccount`. | Backend team to decide between stateless signed Data Protection tokens (stamped with current password hash), Redis/distributed cache, or a schema migration adding a token table. |
| **MISMATCH-09** | **High (Infra)** | All `/api/v1/*` + `/health` | `backend/src/WASLA.API/Program.cs` has no CORS middleware (`AllowCredentials()`), no Authentication/Authorization middleware, no EF Core `DbContext` registration, no `ProblemDetails`, and no OpenAPI/Swagger setup. | Implement core ASP.NET Core pipeline before any endpoint integration testing. |
| **MISMATCH-10** | **Medium** | `CLIENT-004` vs `ADM-003`/`ADM-013`; `ENG-009`; `AUTH-002` | (a) Decision body key is `{ "decision" }` on `CLIENT-004` but `{ "status" }` on `ADM-003` and `ADM-013`. (b) `ENG-009` sends cumulative `{ "consumedQuantity" }` rather than delta — concurrent site logs risk lost updates without optimistic concurrency or delta semantics. (c) Note: `waslaSchema.js` strictly rejects `clientType` on `AUTH-002` (matching `dbo.Client`, which has only `User_ID` and `Caddress`). | Backend team to honor exact existing JSON field names (or agree on a coordinated Frontend+Backend rename) and add optimistic concurrency / atomic update logic on `ProjectStock`. |
| **MISMATCH-11** | **Critical** | `SUP-004`, `ADM-014`, `ADM-015` | `Payment.Admin_id INT NOT NULL` is the verifying Administrator FK. `Verification_date DATETIME2(0) NULL` can be absent. The creation validator requires `adminId` and preview stores it as Pending with a null date. Domain preview stamps both outcomes. Admin verification date is set only on Verify. | **Requires Owner Clarification:** How to represent a payment prior to verification, and how a Rejected outcome affects verifier attribution and the timestamp. Never map a recording actor or client-provided ID to the verified-by field. Confirm accepted-offer requirement. |
| **MISMATCH-12** | **High** | `ENG-012`, `ADM-010`, `ADM-011` | `TransferringDetails` has three nullable FKs and no route CHECK. The current validator permits ambiguous shapes and `MTtype` is free text. Admin preview debits on dispatch and credits on receipt. Schema preview posts both on receipt and accepts a wider stage order. | Enforce the three approved internal route combinations and material constraints. **Requires Owner Clarification:** persisted `MTtype` literals and stock debit/credit timing. Align transitions and guard against duplicate posting. External procurement is separate. |
| **MISMATCH-13** | **Medium** | `ENG-010`, `ENG-011`, `ADM-017` | The PMR header points to Project. PMR lines point to the PMR and Material. No transfer link exists. Preview creates Pending and lists PMRs read-only for Admin. The owner confirms independent `Fulfilled`. | Preserve requested lines. Update status without storing a transfer ID or adjusting stock as an implicit side effect. **Requires Owner Clarification:** allowed statuses/transitions beyond those evidenced, partial fulfillment, multiple stages and delivery quantities. |
| **MISMATCH-14** | **High** | `AUTH-001`–`AUTH-005`, `ADM-001`, `ADM-002`, `ADM-018`, `ENG-005` | `Uacc_status` has a Pending default but no SQL status CHECK. Service accepts exactly Active, Inactive, Pending. Admin preview exposes activation/deactivation. The Worker `Task_ID` FK is nullable. | Require service validation and Active access. Worker termination sets Inactive plus `Task_ID=NULL`, `Assignment_date=NULL`, `Wavailability=0` atomically while preserving both account rows, the existing `User_ID` and all references. Confirm transitions back to Pending and initial internal-staff state. |
| **MISMATCH-15** | **Medium** | `AUTH-004`, `AUTH-010` | The profile caller sends a role-restricted partial body and requires a bare updated account DTO with the same user and role. It also accepts an `avatar` JPEG data URL or null. No avatar storage is modeled. | Implement mapped text fields with self-only authorization and conflict handling. **Requires Owner Clarification:** avatar persistence, access and size policy before enabling durable photos. |
| **MISMATCH-16** | **High** | `REC-001`, `REC-002` | The Applicant form posts applications and requires a receipt `id`. Admin review expects `{ items: [...] }` and excludes Finance. The preview queue is volatile and the DDL provides no recruitment storage. | **Requires Owner Clarification:** storage, retention, access, anti-duplicate/retry and abuse policy. Keep application submission separate from account registration or staff provisioning. |
| **MISMATCH-17** | **High** | Paged reads, `COMM-001`, `ENG-002`, `CLIENT-008` | Shells mostly read `items` without fetching subsequent pages. The message mapper drops inline contact metadata. The task mapper drops supplied `assignedWorkers`/`projectSummary` and the Engineer shell has no `taskContextProjects`. | Agree pagination and bounded read behavior, and wire authorized contact/task projections in Frontend. Ensure policy determines visibility before filtering or paginating. |

---

## 4. Missing Database Capabilities (Relative to `schema.txt` 29 Tables)

| Capability | Affected Feature | Status in `schema.txt` | Recommendation |
|---|---|---|---|
| Password reset token persistence | `AUTH-006`, `AUTH-007` | Not present | Agree secure token issuance, expiry, single-use and revocation, plus email delivery. Select storage or a verified stateless design before implementation |
| Message read/unread state | `LOCAL-002` (`Admin` inbox) | `dbo.[Message]` has no `IsRead` / `ReadAt` column | Keep browser-only unless a persistence design is approved |
| Persistent user notifications | `LOCAL-003` (Activity drawers) | No `Notification` table | Keep derived client-side from existing domain queries (no table required) |
| Client payment submissions, Material Surplus, Inventory Reservations, Worker Daily Logs / Attendance | Explicitly unsupported routes & UI notices | Absent from approved 29-table schema | No changes to the approved model under this handoff |
| Recruitment queue | `REC-001`, `REC-002` | No application table or Applicant subtype | Confirm approved durable storage and retention. The preview queue is in memory. |
| Profile photos | `AUTH-004`, `AUTH-010` | No avatar field or attachment table | Confirm approved storage, serving and authorization. Profile text fields map to existing columns. |

---

## 5. Security Dependencies (Must Be Agreed Before Phase 1 Coding)

1. **Session, origins and CSRF.** The domain client sends `credentials: "include"`. Agree explicit Frontend origins and credentialed CORS, cookie name/lifetime, `HttpOnly`, HTTPS `Secure` handling and `SameSite` behavior. Provide a CSRF defense for authenticated cookie-backed mutations. Current client code sends no explicit CSRF header. Test same-origin and cross-origin hosting as applicable.
2. **Credentials and recovery.** Store strong salted password hashes in `UserAccount.Upassword NVARCHAR(255)`. Exclude password hashes, tokens and secrets from DTOs and logs. Confirm recovery token expiry, single use, revocation, enumeration resistance and email delivery.
3. **Status denials.** Use structured JSON for missing/expired sessions (`401`) and for Pending or Inactive sign-in denials (`403` with `ACCOUNT_PENDING` or `ACCOUNT_INACTIVE` and matching `accStatus`). Validate exactly `Active`, `Inactive` and `Pending` at service level. No SQL status `CHECK` exists. Deactivation must stop subsequent authenticated access.
4. **Authorization.** Resolve role and actor from the session and subtype records. Enforce row ownership, Admin department scope as approved, leader/supervisor/conducting Engineer boundaries, read-only project rules and the Worker start-task limit. Do not use supplied actor, query or path IDs to broaden rights. Restrict directory fields and use consistent resource concealment for unauthorized IDs.
5. **Payments and applicant data.** A verifier must be the Administrator who completed verification, not an actor inferred from creation. Restrict receipt details and application PII to authorized roles. The current Admin recruitment route denies Finance. Agree durable data storage and retention before collecting real applications.

---

## 6. Recommended Backend Implementation Priority Order

### Phase 0 — Infrastructure, access and contract decisions

- Configure an EF Core context and SQL mappings for the 29-table schema. Establish error handling, session cookies, CORS, CSRF defenses and row-level authorization. Add automated HTTP/SQL verification for exact keys, nullability, date/time and decimal handling.
- Implement `AUTH-001`–`AUTH-005`, scoped `ADM-001` and atomic lifecycle `ADM-002`. Agree the Admin department/section policy and account transition matrix. Exercise active and non-Active account behavior.
- Track the independent owner decisions in [Revision summary](./REVISION-SUMMARY.md#remaining-owner-and-team-decisions). Resolve P0/P1 blockers before enabling their workflows. Keep all proposals pending approval.

### Phase 1 — Client requests, quotations and projects

- Implement `CLIENT-001`–`CLIENT-005`, `ADM-003`–`ADM-005` and wire the Admin UI explicitly. Approve and wire `CLIENT-006`–`CLIENT-008` for editing, cancellation and scoped project details.
- Verify ownership, quoted-request state, accepted-sibling conflicts, expiry dates and one project per used quotation under concurrent writes.

### Phase 2 — Site execution and independent material requests

- Implement `ENG-001`–`ENG-013`, `ADM-006`–`ADM-011` and `ADM-017` as contracts are agreed. Resolve the `ENG-002` / `WRK-001` response collision before integrating Worker assignments. `WRK-002` remains an option awaiting agreement.
- Verify leader vs supervisor vs assigned Worker permissions, single-task assignments, status locks and stock concurrency. Implement PMR status changes independently of transfer posting. Internal transfer state and stock mutations require a confirmed timing decision.

### Phase 3 — Procurement, payments and communication

- Implement `SUP-001`–`SUP-004`, `ADM-012`–`ADM-016` and `COMM-001`–`COMM-005` after resolving the affected policy gaps. Keep `ADM-014` and the end-to-end verification/rejection workflow blocked until the owner resolves `Payment.Admin_id` attribution and pre-verification persistence.
- Verify payment ownership through SupplierOffer and role-scoped message recipients. Agree list paging and directory projections so mounted screens do not treat one page as the complete workspace.

### Phase 4 — Profile, recovery, recruitment and later proposals

- Ship mapped self-profile fields under `AUTH-010` after the session is ready. Activate durable photo handling only after the avatar decision. Implement `AUTH-006`–`AUTH-007` after token lifecycle and email delivery are agreed.
- Implement `REC-001` and `REC-002` after approved persistence, retention and authorization. Confirm staff provisioning and implement `ADM-018` as a separate workflow.
- Analyze `AUTH-009`, `SUP-005` and `ADM-019`–`ADM-021` only after product and Backend agreement.

---

## 7. OpenAPI / Swagger Preparation Evaluation

Use the handoff contracts as input to OpenAPI modeling. Publish implemented operations from real controllers as each phase is built. Keep proposed or blocked operations in planning until approved.

1. **Source evidence available for OpenAPI modeling:**
   - `GET /health` (source-confirmed, client mock-tested).
   - The 39 Frontend UI-wired `/api/v1/*` contracts (except resolving `WRK-001` -> `WRK-002`) and 13 Admin service-only contracts provide observed wire evidence in `frontend/src/services/domains/*.js` and `waslaSchema.js`.
   - Canonical DTO schemas defined in `frontend/src/services/api/mappers.js` (`UserAccountDto`, `WorkRequestDto`, `ClientQuotationDto`, `ProjectDto`, `ProjectTaskDto`, `SiteInspectionDto`, `WarehouseDto`, `MaterialDto`, `WarehouseStockDto`, `ProjectStockDto`, `ProjectMaterialRequestDto`, `CompanyMaterialRequestDto`, `SupplierOfferDto`, `MaterialTransferDto`, `PaymentDto`, `MessageDto`, `ComplaintDto`, `PagedResult<T>`, and RFC 7807 `ProblemDetails` with optional `code` and `accStatus`).
2. **Contracts Requiring Backend Team Approval Before Freezing OpenAPI:**
   - `WRK-001` vs `WRK-002` (eliminating polymorphic `GET /api/v1/tasks`).
   - `CLIENT-006`, `CLIENT-007`, `CLIENT-008`, `ENG-013`, `ADM-017`, `ADM-018`, `COMM-005` (Category C).
   - `AUTH-009`, `SUP-005`, `ADM-019`, `ADM-020`, `ADM-021` (Category D).
   - `ADM-014` / `ADM-015` pre-verification and rejection attribution, `ADM-010` / `ADM-011` type and stock timing, and `ADM-017` independent PMR transitions.
   - `AUTH-010` avatar scope and `REC-001` / `REC-002` persistence and access.
   - Whether `ENG-009` keeps cumulative `consumedQuantity` (with concurrency token/ETag) or switches to delta semantics.
   - Decision body property standardization (`decision` vs `status` on `CLIENT-004` vs `ADM-003`/`ADM-013`).
3. **Authentication Scheme to Confirm in OpenAPI `components.securitySchemes`:**
   - Primary recommendation matching `apiClient.js` (`credentials: "include"`): `cookieAuth` (`type: apiKey`, `in: cookie`, `name: <agreed cookie name>`). If the Backend team prefers JWT Bearer tokens instead of HttpOnly cookies, a coordinated update to `apiClient.js` and `AuthContext.jsx` will be required.
