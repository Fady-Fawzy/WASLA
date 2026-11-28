# WASLA Pending Backend Integration & Remaining Dependencies

This document tracks every operational feature waiting on ASP.NET Core Backend implementation, remaining frontend API-shell wiring tasks once endpoints are live, features unsupported by `schema.txt`, and open decisions requiring Backend team confirmation.

---

## 1. Features Waiting on Backend API Implementation

| Affected Dashboard | Required API Endpoint(s) | Expected Behavior | Relevant SQL Tables | Current Frontend Readiness | Backend Dependency |
|---|---|---|---|---|---|
| **All Portals (Auth)** | `POST /api/v1/auth/sign-in`, `GET /api/v1/auth/me`, `POST /api/v1/auth/sign-out` | Authenticate `Active` accounts only, resolve subtype role, persist session cookie (`credentials: "include"`), reject `Pending`/`Inactive` (`403`), emit `401` on expiry. | `UserAccount` + 5 subtypes | **Wired & fail-closed** (`AuthContext.jsx`, `authService.js`, `LoginForm.jsx`) | Full auth, password hashing, session/cookie & CORS `AllowCredentials()` implementation. |
| **Sign Up (`/auth/sign-up`)** | `POST /api/v1/auth/register/client`, `POST /api/v1/auth/register/supplier` | Create `UserAccount` (`Uacc_status='Pending'`) + `Client` (`Caddress`) or `Supplier` (`Stax_reg_no`, `Saddress`); `409` on duplicate email. | `UserAccount`, `Client`, `Supplier` | **Wired** (`SignUpPage.jsx`, `SignUpForm.jsx`, `authService.js`) | Registration controllers, email uniqueness & hashing. |
| **Admin (`/admin/*`)** | `GET /api/v1/accounts`, `PATCH /api/v1/accounts/{id}/status`, `POST /api/v1/accounts/staff`, WorkRequest/Quotation/Project/Inspection/Inventory/Transfer/CMR/Offer/Payment/Complaint endpoints | Full administrative review queues, account lifecycle (`Active`/`Inactive`/`Pending`), atomic stock transfers, procurement decisions, supplier payment verification, complaint resolution. | All 29 tables | **Read calls & domain services defined**; `AdminApiShell` intentionally gates behind `<WorkspaceGate kind="pending-backend" />` until full admin CRUD endpoints are live. | Implement Admin read/write controllers + wire `AdminApiShell` directly to Admin UI modules. |
| **Client (`/client/*`)** | `GET/POST /api/v1/work-requests`, `PATCH /api/v1/work-requests/{id}`, `POST /api/v1/work-requests/{id}/cancel`, `GET /api/v1/quotations`, `POST /api/v1/quotations/{id}/decision`, `GET /api/v1/projects`, `GET /api/v1/inspections`, `GET/POST /api/v1/messages`, `GET/POST /api/v1/complaints` | Scoped client workspace: create/edit/cancel pending work requests, decide valid quotations (disabling siblings), view projects/inspections, message WASLA, submit complaints. | `WorkRequest`, `ClientQuotation`, `Project`, `ProjectTask`, `ProjectStock`, `SiteInspection`, `WorkRequestSiteInspection`, `Message`, `Complaint` | **Wired** for reads, create request, decide quote, message, complaint. Edit/cancel work request reject honestly with `PendingBackendError` until `PATCH`/`cancel` exist. | Implement Client endpoints + project tasks/stock/contact lookup endpoints. |
| **Engineer (`/engineer/*`)** | `GET/PATCH /api/v1/projects`, `GET/POST /api/v1/tasks`, `PATCH /api/v1/tasks/{id}/status`, `PATCH /api/v1/tasks/{id}`, `PATCH /api/v1/workers/{id}/assignment`, `GET/PATCH /api/v1/inspections`, `GET /api/v1/materials`, `GET /api/v1/inventory/project-stock`, `PATCH .../consumption`, `GET/POST /api/v1/project-material-requests`, `GET /api/v1/material-transfers`, `GET/POST /api/v1/messages` | Main Engineer vs Task Supervisor scoped operations; `On hold`/`Completed` read-only locks; single-task worker assignment; consumption & multi-line PMRs; inspection completion. | `Project`, `ProjectTask`, `Worker`, `SiteInspection`, `Material`, `ProjectStock`, `ProjectMaterialRequest`, `ProjectMaterialRequestsMaterial`, `MaterialTransfer`, `TransferringDetails`, `TransferredMaterials`, `Message` | **Wired** (`EngineerApiShell` fetches materials, stock, tasks, inspections, PMRs, transfers, crew, threads). | Implement Engineer endpoints + server-side Main vs Supervisor & `On hold` locks + `PATCH /api/v1/tasks/{id}` for description edits. |
| **Worker (`/worker/*`)** | `GET /api/v1/tasks?workerUserId={id}` (or `GET /api/v1/workers/me/assignment`), `PATCH /api/v1/tasks/{id}/status`, `GET/POST /api/v1/messages` | Return worker's `0..1` assigned task + project/supervisor/main-engineer context; allow starting `Pending -> In progress` on active project; forbid marking `Completed`; scoped supervisor messaging. | `Worker`, `ProjectTask`, `Project`, `Engineer`, `Message` | **Wired** (`WorkerApiShell`, `taskService.js`, `messageService.js`) | Implement composite worker assignment endpoint and status guard. |
| **Supplier (`/supplier/*`)** | `GET /api/v1/company-material-requests`, `GET/POST /api/v1/supplier-offers`, `GET /api/v1/payments`, `GET /api/v1/warehouses`, `GET /api/v1/materials`, `GET/POST /api/v1/messages`, `GET/POST /api/v1/complaints`, `GET /api/v1/accounts?role=Administrator` | View open CMRs (`Target_unit_price` only), submit/track multi-line offers, view read-only supplier payments, message admins, submit complaints. | `CompanyMaterialRequest`, `CompanyRequestContainsMaterial`, `SupplierOffer`, `OfferContainsMaterial`, `Payment`, `PaymentProject`, `Warehouse`, `Material`, `Message`, `Complaint` | **Wired** (`SupplierApiShell`, `procurementService.js`, `paymentService.js`) | Implement Supplier endpoints with server-side `Supplier_id` scoping. |
| **Account Security (All Roles)** | `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/change-password` | Password reset & authenticated password change. | `UserAccount` (+ future reset token store if recovery is enabled) | Sign In forgot-password rejects honestly (`PendingBackendError`); Settings displays honest informational notice. | Confirm whether password reset & self-service password change are in v1 scope. |

---

## 2. Known Frontend API-Shell Wiring Items to Finalize During Live Cutover

These small frontend integration adapters are intentionally documented so Backend and Frontend engineers can align cleanly as endpoints come online:

1. **`AdminApiShell` (`frontend/src/pages/admin/AdminPage.jsx`):** Currently verifies the 9 core read calls and renders `<WorkspaceGate kind="pending-backend" />` until Admin CRUD mutation handlers and normalized live views are wired to `Modules.jsx`, `OverviewPanels.jsx`, and `Details.jsx`.
2. **`WorkerApiShell` (`WorkerPage.jsx`) vs `taskService.getWorkerAssignment`:** Agree on whether `GET /api/v1/tasks?workerUserId={id}` returns the composite `{ worker, assignedTask, project, supervisor, mainEngineer, isReadOnly }` object or moves to `GET /api/v1/workers/me/assignment`.
3. **`ClientApiShell` (`ClientPage.jsx`):** Currently initializes `project.tasks = []`, `project.team = []`, `project.stocks = []`, and `recipients = []` pending project-detail/tasks/stock and valid-contact endpoints, plus `PATCH /api/v1/work-requests/{id}` and `POST /api/v1/work-requests/{id}/cancel`.
4. **`EngineerApiShell` (`EngineerPage.jsx`):** Currently sets `taskContextProjects = {}` (for tasks supervised on projects where another engineer is `Leader_eng_id`) and `recipients = []` pending task-context project metadata and valid-contact endpoints; `updateTask` currently sends `PATCH /api/v1/tasks/{id}/status` only until `PATCH /api/v1/tasks/{id}` is added.
5. **Message Thread Contact Hydration (`messageService.listThreadsForUser`):** All 5 API shells currently call `listThreadsForUser(userId, { mode: "api" })` without a full user directory map, so `groupMessagesIntoThreads()` falls back to `USR-{id}` unless `GET /api/v1/messages` includes counterparty name/role metadata or a contacts lookup is passed as `directoryById`.
6. **Field-Level `ProblemDetails.errors` Mapping:** `apiClient.js` already parses ASP.NET Core `errors: Record<string, string[]>` onto `ApiError.fieldErrors`; UI forms currently display `error.message` at form level and can be enhanced to bind `fieldErrors` per input once Backend validation keys are finalized.

---

## 3. Unsupported Capabilities (Not Present in `schema.txt`)

These features are **absent from the approved 29-table SQL schema** and are NOT simulated in production UI. Supporting any of them in the future requires an approved SQL schema migration first:

| Capability | Reason Unsupported in `schema.txt` | Current Frontend Handling |
|---|---|---|
| Recruitment intake and review | Backend team owns application storage and read permissions. | Sign Up and the admin queue use the contracts in API-ENDPOINTS.md. |
| Client Payments & Client Receipts | `Payment.Supplier_offer_id` is `NOT NULL`; no Client payment table or FK. | Removed from Client navigation; `/client/payments` shows an unavailable notice. Finance covers Supplier payments only. |
| Worker Daily Logs, Obstacles & Multi-Step Completion Review Queues | No `WorkUpdate`, `Obstacle`, or `CompletionRequest` tables. | Removed from Worker & Engineer UI; `/worker/updates` directs workers to Supervisor Messages. |
| Worker Multi-Task Assignments & History | `Worker.Task_ID` is a single nullable FK (`0..1`). | Enforced as `0..1` current task across Worker, Engineer, and Admin. |
| Engineer Daily Progress Report History (`proposedCompletion`) | Only scalar `Project.Pcompletion_percent` exists on `dbo.Project`. | Progress report history removed; official completion percentage shown directly. |
| Material Surplus Queues & Inventory Reservations | No `Surplus` table/column; no `Reserved_Quantity` on `WarehouseMaterial` or `ProjectStock`. | Removed from stock views; `/admin/material-surplus` redirects to Material Transfers. |
| Requested Quantities on Company Material Requests | `CompanyRequestContainsMaterial` has `Target_unit_price` only. | Removed from Admin & Supplier CMR views; quantities live on `SupplierOffer` lines only. |
| Pre-Project Site Inspections (`P_ID = NULL`) & Visit Confirmations | `SiteInspection.P_ID` is `NOT NULL`; no reschedule/confirmation columns. | All inspections require a valid `Project`; Client view is read-only. |
| Persistent Conversations, Unread Flags, Notifications & User Preferences | Only flat `dbo.[Message]` exists; no notification/preference tables. | Message threads are grouped client-side; overview activity summaries are derived on the fly; Settings display preferences are session-local only. |
| Binary File Uploads / Attachments | No attachment table (only optional URL `Payment.PAYvalidation_link`). | Unbacked upload controls removed. |
| Client `Individual`/`Corporate` Type & Complaint `Category`/`Priority`/`Resolution` | Columns do not exist on `Client` or `Complaint`. | Omitted from forms and canonical DTOs. |

---

## 4. Open Business & Technical Decisions for Backend Sign-Off

1. **Session Mechanism:** Confirm HttpOnly cookie authentication (matches existing `credentials: "include"` in `apiClient.js`) vs JWT Bearer tokens (would require an auth header adapter).
2. **Project Completion Update Policy:** Confirm whether `Leader_eng_id` is permitted to call `PATCH /api/v1/projects/{id}` to update `Pcompletion_percent` directly or if only `Administrator` can modify official completion.
3. **Worker Task Start Policy:** Confirm whether an assigned `Worker` may call `PATCH /api/v1/tasks/{id}/status` for `Pending -> In progress` (while remaining blocked from `Completed`).
4. **Canonical Status Vocabularies:** Confirm exact allowed string literals for `WRstatus`, `QCdecision_status`, `Pstatus`, `PTtask_status`, `SIstatus`, `PMRstatus`, `PMRpriority`, `CMR_status`, `SOstatus`, `MTstatus`, `MTtype`, `PAYstatus`, and `COMstatus` (`schema.txt` stores them as `NVARCHAR`).
5. **Administrator Departmental Authorization:** Confirm whether `Administrator.Adepartment` enforces backend endpoint scoping (e.g., Finance department restricted to Finance endpoints) or if all `Administrator` accounts hold uniform backend privileges.
6. **Password Recovery & Change Password:** Confirm whether v1 includes email reset-token infrastructure and an authenticated `POST /api/v1/auth/change-password` endpoint.
