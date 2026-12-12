# WASLA — Complete API Endpoint Catalog (`API-ENDPOINTS.md`)

**Document Role:** Official Frontend-to-Backend API Endpoint Inventory
**Prepared From:** Direct read-only source audit of `frontend/src/**`, `backend/**`, and `schema.txt` (`WASLA_DB`, 29 SQL Server tables)
**Companion Documents:**
- [`API-DATA-CONTRACTS.md`](./API-DATA-CONTRACTS.md) — Detailed request/response payloads, validation, error contracts, frontend behavior, and SQL mappings per Endpoint ID
- [`API-INTEGRATION-STATUS.md`](./API-INTEGRATION-STATUS.md) — Backend implementation tracker, contract mismatch register, security dependencies, priority roadmap, and OpenAPI preparation guide

---

## 1. Executive Summary

A complete inspection of the React/Vite Frontend (`frontend/src/`) and ASP.NET Core `.NET 10` Backend (`backend/src/`) established the following ground truth:

- **Transport Mechanism:** Single centralized Fetch wrapper (`frontend/src/services/api/apiClient.js`) used by 10 domain service modules under `frontend/src/services/domains/`. No `axios` or `XMLHttpRequest` calls exist anywhere in the codebase. All `/api/v1/*` requests use `credentials: "include"`, `Accept: application/json, application/problem+json`, and `Content-Type: application/json` (for request bodies). Default API origin is `http://localhost:5080` (`VITE_API_BASE_URL` in `frontend/.env.example`, matching `backend/src/WASLA.API/Properties/launchSettings.json`).
- **Backend Reality (`backend/src/WASLA.API/Program.cs`):** Only **`GET /health`** (`app.MapHealthChecks("/health")`) is currently implemented. `Controllers/`, `DTOs/`, `Middleware/`, `Services/`, `Entities/`, `Enums/`, `Configurations/`, `Data/`, and `Migrations/` contain `.gitkeep` placeholders only.
- **Total Discovered Operations:**
  - **51** HTTP call sites across `frontend/src/services/domains/*.js` mapping to **50** distinct Frontend service contracts (**49** unique `METHOD + PATH` routes; `GET /api/v1/messages` has two service wrappers `listMessages` / `listThreadsForUser`, while `GET /api/v1/tasks` is overloaded with two incompatible response contracts for `listTasks` vs `getWorkerAssignment`).
  - **1** Confirmed Backend endpoint (`AUTH-008`: `GET /health`, implemented in Backend `Program.cs` and in Frontend `apiClient.checkHealth` / `authService.checkBackendHealth`, unit-tested, not invoked automatically by rendered UI).
  - **49** Frontend `/api/v1/*` API contracts implemented in `frontend/src/services/domains/*.js` but **unverified against Backend** (**36** actively called by mounted React UI shells / `AuthContext`; **13** implemented in domain services awaiting `AdminApiShell` wiring).
  - **7** **Required — Not Implemented** endpoints needed by existing UI workflows (`CLIENT-006`, `CLIENT-007`, `CLIENT-008`, `ENG-013`, `ADM-017`, `ADM-018`, `COMM-005`).
  - **6** **Proposed — Requires Backend Agreement** endpoints recommended to resolve contract conflicts or missing capabilities (`AUTH-009`, `WRK-002`, `SUP-005`, `ADM-019`, `ADM-020`, `ADM-021`).
  - **6** **Local-Only / Demo** workflows (`LOCAL-001`–`LOCAL-006`) operating purely in browser/React state with no Backend API calls.

---

## 2. Endpoint Status Legend

Every operation in all three handover documents uses one of five strict evidence-based classifications:

| Code | Classification | Definition |
|---|---|---|
| **A** | **IMPLEMENTED AND USED** | Actual HTTP call exists in Frontend, is executed by an active workflow, and corresponds to a verified Backend endpoint. *(Note: `AUTH-008` `GET /health` is verified in Backend and implemented in Frontend service/tests, but not invoked by UI; 0 user-facing `/api/v1/*` endpoints qualify for A yet because Backend controllers are not implemented.)* |
| **B (UI-Wired)** | **IMPLEMENTED (FRONTEND UI-WIRED), BACKEND UNVERIFIED** | Actual `http.request()` exists in `frontend/src/services/domains/*.js` and is called by mounted React UI (`AuthContext` or `*ApiShell`), but Backend endpoint does not exist yet. |
| **B (Service-Only)** | **IMPLEMENTED (FRONTEND SERVICE ONLY), BACKEND UNVERIFIED** | Actual `http.request()` exists in `frontend/src/services/domains/*.js` and is unit-tested, but is not yet invoked by a mounted UI shell (primarily Admin mutations awaiting `AdminApiShell` completion) and Backend endpoint does not exist yet. |
| **C** | **REQUIRED — NOT IMPLEMENTED** | Existing UI screen, form, or workflow explicitly requires this API operation, but neither Frontend service nor Backend implements it yet. |
| **D** | **PROPOSED — REQUIRES BACKEND AGREEMENT** | Recommended endpoint to resolve a contract mismatch, avoid client-side scalability limits, or support a future/informational capability. Must not be assumed approved until Backend team signs off. |
| **E** | **LOCAL-ONLY / DEMO** | Runs purely in React component state, `localStorage`, or dev-only in-memory demo fixtures (`demoWorkspace.js` / `schemaDemoStore.js`). |

---

## 3. Domain Summary Counts

| Domain | ID Prefix | Verified Backend | Cat B (UI-Wired) | Cat B (Service-Only) | Cat C (Required) | Cat D (Proposed) | Total API IDs |
|---|---|---:|---:|---:|---:|---:|---:|
| Authentication & System | `AUTH-*` | 1 | 7 | 0 | 0 | 1 | **9** |
| Client | `CLIENT-*` | 0 | 5 | 0 | 3 | 0 | **8** |
| Engineer | `ENG-*` | 0 | 12 | 0 | 1 | 0 | **13** |
| Worker | `WRK-*` | 0 | 1 | 0 | 0 | 1 | **2** |
| Supplier | `SUP-*` | 0 | 4 | 0 | 0 | 1 | **5** |
| Administrator | `ADM-*` | 0 | 3 | 13 | 2 | 3 | **21** |
| Shared Communication | `COMM-*` | 0 | 4 | 0 | 1 | 0 | **5** |
| **Total API Endpoints** | | **1** | **36** | **13** | **7** | **6** | **63** |
| Local-Only / Demo Workflows | `LOCAL-*` | — | — | — | — | — | **6** (Cat E) |

---

## 4. Complete Endpoint Inventory by Domain

### 4.1 Authentication & System (`AUTH-001` – `AUTH-009`)

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `AUTH-001` | Sign in | `POST` | `/api/v1/auth/sign-in` | B (UI-Wired) | Public | Active accounts only (`Pending`/`Inactive` rejected `403`) | `authService.js:signIn` <- `AuthContext.jsx` <- `SignInPage.jsx` | Not implemented |
| `AUTH-002` | Register Client | `POST` | `/api/v1/auth/register/client` | B (UI-Wired) | Public | Public (`Client` only; starts `Pending`) | `authService.js:registerClient` <- `AuthContext.jsx` <- `SignUpPage.jsx` | Not implemented |
| `AUTH-003` | Register Supplier | `POST` | `/api/v1/auth/register/supplier` | B (UI-Wired) | Public | Public (`Supplier` only; starts `Pending`) | `authService.js:registerSupplier` <- `AuthContext.jsx` <- `SignUpPage.jsx` | Not implemented |
| `AUTH-004` | Get current user / restore session | `GET` | `/api/v1/auth/me` | B (UI-Wired) | Cookie session | Any authenticated user (UI requires `Active`) | `authService.js:getCurrentUser` <- `AuthContext.jsx:refreshSession` | Not implemented |
| `AUTH-005` | Sign out | `POST` | `/api/v1/auth/sign-out` | B (UI-Wired) | Cookie session | Authenticated | `authService.js:signOut` <- `AuthContext.jsx` <- all 5 portals + `ProtectedRoute.jsx` | Not implemented |
| `AUTH-006` | Request password recovery | `POST` | `/api/v1/auth/forgot-password` | B (UI-Wired) | Public | Public (non-enumerating) | `authService.js:requestPasswordRecovery` <- `AuthContext.jsx` <- `PasswordRecoveryPages.jsx` | Not implemented *(Blocked on token mechanism — no table in `schema.txt`)* |
| `AUTH-007` | Reset password with token | `POST` | `/api/v1/auth/reset-password` | B (UI-Wired) | Public (reset token) | Token holder | `authService.js:resetPassword` <- `AuthContext.jsx` <- `PasswordRecoveryPages.jsx` | Not implemented *(Blocked on token mechanism — no table in `schema.txt`)* |
| `AUTH-008` | Backend health check | `GET` | `/health` | A/B (Backend Verified, Service-Only) | Public | Public | `authService.js:checkBackendHealth` -> `apiClient.js:checkHealth` (tested in `apiFoundation.test.js`, no UI trigger) | **Verified in `Program.cs:8`** |
| `AUTH-009` | Change password (signed-in) | `POST` | `/api/v1/auth/change-password` | D (Proposed) | Cookie session | Authenticated (`Active`) | None — Settings panels currently show informational notice | Proposed — requires agreement |

---

### 4.2 Client Domain (`CLIENT-001` – `CLIENT-008`)

> Client portal also consumes shared endpoints `ENG-006` (`GET /api/v1/inspections`), `COMM-001` (`GET /api/v1/messages`), `COMM-002` (`POST /api/v1/messages`), `COMM-003` (`GET /api/v1/complaints`), `COMM-004` (`POST /api/v1/complaints`), and `COMM-005` (recipients).

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `CLIENT-001` | List work requests | `GET` | `/api/v1/work-requests` | B (UI-Wired) | Cookie session | `Client` (own only), `Administrator` (all) | `projectService.js:listWorkRequests` <- `ClientPage.jsx:ClientApiShell` | Not implemented |
| `CLIENT-002` | Create work request | `POST` | `/api/v1/work-requests` | B (UI-Wired) | Cookie session | `Client` (`Active`) | `projectService.js:createWorkRequest` <- `ClientPage.jsx:applyApi` <- `ClientDetails.jsx` | Not implemented |
| `CLIENT-003` | List client quotations | `GET` | `/api/v1/quotations` | B (UI-Wired) | Cookie session | `Client` (own requests), `Administrator` (all) | `projectService.js:listQuotations` <- `ClientPage.jsx:ClientApiShell` | Not implemented |
| `CLIENT-004` | Decide client quotation | `POST` | `/api/v1/quotations/{cqId}/decision` | B (UI-Wired) | Cookie session | `Client` (`Active`, owner of parent `WorkRequest`) | `projectService.js:decideQuotation` <- `ClientPage.jsx:applyApi` <- `ClientDetails.jsx` | Not implemented |
| `CLIENT-005` | List projects | `GET` | `/api/v1/projects` | B (UI-Wired) | Cookie session | `Administrator` (all), `Client` (own accepted quote), `Engineer` (assigned/supervised), `Worker` (assigned task's project) | `projectService.js:listProjects` <- `ClientPage.jsx`, `EngineerPage.jsx`, `AdminPage.jsx` | Not implemented |
| `CLIENT-006` | Update pending work request | `PATCH` | `/api/v1/work-requests/{wrId}` | C (Required — Not Implemented) | Cookie session | `Client` (`Active`, own `Pending` unquoted request) | Button in `ClientDetails.jsx:202`; `ClientPage.jsx:190` throws `PendingBackendError` | Not implemented |
| `CLIENT-007` | Cancel pending work request | `POST` | `/api/v1/work-requests/{wrId}/cancel` | C (Required — Not Implemented) | Cookie session | `Client` (`Active`, own `Pending` unquoted request) | Button in `ClientDetails.jsx:206`; `ClientPage.jsx:195` throws `PendingBackendError` | Not implemented |
| `CLIENT-008` | Get project detail with tasks, team & stock | `GET` | `/api/v1/projects/{projectId}` | C (Required — Not Implemented) | Cookie session | `Client` (own), `Administrator`, `Engineer` (assigned/supervised) | Needed by `ClientDetails.jsx:114-180` (`tasks`, `team`, `stocks` currently `[]` in `ClientApiShell:168`) and `EngineerApiShell` (`taskContextProjects`) | Not implemented |

---

### 4.3 Engineer Domain (`ENG-001` – `ENG-013`)

> Engineer portal also consumes `ADM-001` (`GET /api/v1/accounts` for Worker & Engineer lists), `ADM-008` (`GET /api/v1/materials`), `CLIENT-005` (`GET /api/v1/projects`), `COMM-001`, `COMM-002`, and `COMM-005`.
> **Critical Permission Separation:** `Project.Leader_eng_id` (Main Engineer) owns project completion updates, task creation, worker assignment/release, stock consumption, and PMR creation. `ProjectTask.Supervisor_eng_id` (Task Supervisor) may ONLY view and update their supervised task status/description. `SiteInspection.Cond_Engineer_ID` may complete their assigned inspection on an `In progress` project.

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `ENG-001` | Update project (completion / status) | `PATCH` | `/api/v1/projects/{projectId}` | B (UI-Wired) | Cookie session | `Administrator` (full), Main Engineer `Leader_eng_id` (`completionPercent` on `In progress` project) | `projectService.js:updateProject` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-002` | List project tasks | `GET` | `/api/v1/tasks` | B (UI-Wired) | Cookie session | `Administrator`, `Engineer` (`Leader_eng_id` or `Supervisor_eng_id`), `Client` (own project read-only) | `taskService.js:listTasks` <- `EngineerPage.jsx:EngineerApiShell` | Not implemented *(Overload conflict with `WRK-001`)* |
| `ENG-003` | Create project task | `POST` | `/api/v1/tasks` | B (UI-Wired) | Cookie session | `Administrator`, Main Engineer `Leader_eng_id` (`In progress` project) | `taskService.js:createTask` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-004` | Update task status | `PATCH` | `/api/v1/tasks/{taskId}/status` | B (UI-Wired) | Cookie session | `Administrator`, `Leader_eng_id`, `Supervisor_eng_id`, assigned `Worker` (**Worker: `Pending -> In progress` ONLY**) | `taskService.js:updateTaskStatus` <- `EngineerPage.jsx:applyApi`, `WorkerPage.jsx:applyApi` | Not implemented |
| `ENG-005` | Assign or release worker single task | `PATCH` | `/api/v1/workers/{workerUserId}/assignment` | B (UI-Wired) | Cookie session | `Administrator`, Main Engineer `Leader_eng_id` (`In progress` project) | `taskService.js:assignWorkerTask` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-006` | List site inspections | `GET` | `/api/v1/inspections` | B (UI-Wired) | Cookie session | `Administrator`, `Engineer` (`Cond_Engineer_ID` or `Leader_eng_id`), `Client` (own projects/requests read-only) | `inspectionService.js:listInspections` <- `AdminPage.jsx`, `ClientPage.jsx`, `EngineerPage.jsx` | Not implemented |
| `ENG-007` | Update / complete site inspection | `PATCH` | `/api/v1/inspections/{siId}` | B (UI-Wired) | Cookie session | `Administrator`, assigned `Cond_Engineer_ID` (`In progress` project) | `inspectionService.js:updateInspection` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-008` | List project stock | `GET` | `/api/v1/inventory/project-stock` | B (UI-Wired) | Cookie session | `Administrator`, Main Engineer `Leader_eng_id`, `Client` (own project read-only) | `inventoryService.js:listProjectStock` <- `EngineerPage.jsx:EngineerApiShell` | Not implemented |
| `ENG-009` | Log project stock consumption | `PATCH` | `/api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | B (UI-Wired) | Cookie session | Main Engineer `Leader_eng_id` (`In progress` project), `Administrator` | `inventoryService.js:logProjectStockConsumption` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-010` | List project material requests | `GET` | `/api/v1/project-material-requests` | B (UI-Wired) | Cookie session | `Administrator`, Main Engineer `Leader_eng_id` | `inventoryService.js:listProjectMaterialRequests` <- `EngineerPage.jsx:EngineerApiShell` | Not implemented |
| `ENG-011` | Create project material request | `POST` | `/api/v1/project-material-requests` | B (UI-Wired) | Cookie session | Main Engineer `Leader_eng_id` (`In progress` project) | `inventoryService.js:createProjectMaterialRequest` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-012` | List material transfers | `GET` | `/api/v1/material-transfers` | B (UI-Wired) | Cookie session | `Administrator`, Main Engineer `Leader_eng_id` (own projects read-only) | `inventoryService.js:listMaterialTransfers` <- `EngineerPage.jsx:EngineerApiShell` | Not implemented |
| `ENG-013` | Update task status & description | `PATCH` | `/api/v1/tasks/{taskId}` | C (Required — Not Implemented) | Cookie session | `Administrator`, `Leader_eng_id`, `Supervisor_eng_id` (`In progress` project) | Form in `EngineerDetails.jsx:423-442` edits `taskStatus` + `description`, but `EngineerApiShell:224` currently drops `description` | Not implemented |

---

### 4.4 Worker Domain (`WRK-001` – `WRK-002`)

> Worker portal also consumes `ENG-004` (`PATCH /api/v1/tasks/{taskId}/status` restricted strictly to `Pending -> In progress`), `COMM-001` (`GET /api/v1/messages`), and `COMM-002` (`POST /api/v1/messages`, restricted to assigned `Supervisor_eng_id` and `Leader_eng_id`).
> **Critical Schema Rule:** `dbo.Worker.Task_ID` is a single nullable FK to `dbo.ProjectTask(PT_ID)`. There is no `WorkerTask` junction table. Daily work logs, attendance, obstacle logs, and completion-inspection requests have **no backing tables** in `schema.txt` and are explicitly unsupported (`/worker/updates` directs workers to Messages).

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `WRK-001` | Get worker single assignment composite | `GET` | `/api/v1/tasks?workerUserId={workerUserId}` | B (UI-Wired) | Cookie session | `Worker` (own session only) | `taskService.js:getWorkerAssignment` <- `WorkerPage.jsx:WorkerApiShell` | Not implemented *(Critical overload mismatch with `ENG-002`)* |
| `WRK-002` | Dedicated worker self-assignment endpoint | `GET` | `/api/v1/workers/me/assignment` | D (Proposed) | Cookie session | `Worker` (`Active`) | Proposed clean replacement for `WRK-001` to eliminate polymorphic `/api/v1/tasks` response | Proposed — requires agreement |

---

### 4.5 Supplier Domain (`SUP-001` – `SUP-005`)

> Supplier portal also consumes `ADM-001` (`GET /api/v1/accounts?role=Administrator&status=Active`), `ADM-007` (`GET /api/v1/warehouses`), `ADM-008` (`GET /api/v1/materials`), `COMM-001`, `COMM-002`, `COMM-003`, and `COMM-004`.
> **Critical Schema Rule:** `CompanyRequestContainsMaterial` stores `Target_unit_price` ONLY (no requested quantities). `Payment` models WASLA-to-Supplier payments (`Supplier_offer_id NOT NULL`).

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `SUP-001` | List company material requests | `GET` | `/api/v1/company-material-requests` | B (UI-Wired) | Cookie session | `Administrator`, `Supplier` (`Active`) | `procurementService.js:listCompanyMaterialRequests` <- `SupplierPage.jsx`, `AdminPage.jsx` | Not implemented |
| `SUP-002` | List supplier offers | `GET` | `/api/v1/supplier-offers` | B (UI-Wired) | Cookie session | `Administrator` (all), `Supplier` (own only) | `procurementService.js:listSupplierOffers` <- `SupplierPage.jsx:SupplierApiShell` | Not implemented |
| `SUP-003` | Submit supplier offer | `POST` | `/api/v1/supplier-offers` | B (UI-Wired) | Cookie session | `Supplier` (`Active`) | `procurementService.js:createSupplierOffer` <- `SupplierPage.jsx:applyApi` <- `SupplierDetails.jsx` | Not implemented |
| `SUP-004` | List supplier payments | `GET` | `/api/v1/payments` | B (UI-Wired) | Cookie session | `Administrator` (all), `Supplier` (own offers read-only) | `paymentService.js:listPayments` <- `SupplierPage.jsx`, `AdminPage.jsx` | Not implemented |
| `SUP-005` | Update submitted supplier offer | `PATCH` | `/api/v1/supplier-offers/{soId}` | D (Proposed) | Cookie session | `Supplier` (`Active`, own `Submitted` offer before CMR closing) | Not in UI or service currently; proposed only if business allows revisions | Proposed — requires agreement |

---

### 4.6 Administrator Domain (`ADM-001` – `ADM-021`)

> Note: `AdminApiShell` (`frontend/src/pages/admin/AdminPage.jsx:283-320`) currently calls 9 read endpoints in parallel (`ADM-001`, `CLIENT-005`, `ENG-006`, `ADM-008`, `ADM-007`, `SUP-001`, `SUP-004`, `COMM-003`, `COMM-001`) and then renders `<WorkspaceGate kind="pending-backend" />` until Backend admin CRUD endpoints are live. Thirteen Admin domain service functions exist in `frontend/src/services/domains/*.js` and are tested in `apiFoundation.test.js` (`B (Service-Only)`).

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `ADM-001` | List user accounts | `GET` | `/api/v1/accounts` | B (UI-Wired) | Cookie session | `Administrator` (full); scoped lookups for `Engineer` (`Worker`/`Engineer`) & `Supplier` (`Administrator`) | `accountService.js:listAccounts` <- `AdminPage.jsx`, `EngineerPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `ADM-002` | Update account status (`Active`/`Inactive`/`Pending`) | `PATCH` | `/api/v1/accounts/{userId}/status` | B (Service-Only) | Cookie session | `Administrator` (People/Management) | `accountService.js:updateAccountStatus` (tested in `apiFoundation.test.js`; UI action in `AdminPage` preview `Modules.jsx:171` & `Details.jsx`) | Not implemented |
| `ADM-003` | Decide work request (`Approved`/`Rejected`) | `POST` | `/api/v1/work-requests/{wrId}/decision` | B (Service-Only) | Cookie session | `Administrator` (Operations) | `projectService.js:decideWorkRequest` (preview UI in `AdminPage` `Details.jsx`) | Not implemented |
| `ADM-004` | Create client quotation | `POST` | `/api/v1/quotations` | B (Service-Only) | Cookie session | `Administrator` (Operations) | `projectService.js:createQuotation` (tested in `apiFoundation.test.js`) | Not implemented |
| `ADM-005` | Create project from accepted quotation | `POST` | `/api/v1/projects` | B (Service-Only) | Cookie session | `Administrator` (Projects) | `projectService.js:createProject` (preview UI in `AdminPage` `Details.jsx:314`) | Not implemented |
| `ADM-006` | Create / schedule site inspection | `POST` | `/api/v1/inspections` | B (Service-Only) | Cookie session | `Administrator` (Operations) | `inspectionService.js:createInspection` | Not implemented |
| `ADM-007` | List warehouses | `GET` | `/api/v1/warehouses` | B (UI-Wired) | Cookie session | `Administrator`, `Supplier`, `Engineer` | `inventoryService.js:listWarehouses` <- `AdminPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `ADM-008` | List materials catalog | `GET` | `/api/v1/materials` | B (UI-Wired) | Cookie session | `Administrator`, `Engineer`, `Supplier` | `inventoryService.js:listMaterials` <- `AdminPage.jsx`, `EngineerPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `ADM-009` | List warehouse stock | `GET` | `/api/v1/inventory/warehouse-stock` | B (Service-Only) | Cookie session | `Administrator` (Inventory) | `inventoryService.js:listWarehouseStock` (preview UI in `Modules.jsx:86`) | Not implemented |
| `ADM-010` | Create material transfer | `POST` | `/api/v1/material-transfers` | B (Service-Only) | Cookie session | `Administrator` (Inventory) | `inventoryService.js:createMaterialTransfer` | Not implemented |
| `ADM-011` | Advance material transfer status | `PATCH` | `/api/v1/material-transfers/{mtId}/status` | B (Service-Only) | Cookie session | `Administrator` (Inventory) | `inventoryService.js:updateMaterialTransferStatus` (preview UI in `Details.jsx:190-200`) | Not implemented |
| `ADM-012` | Create company material request | `POST` | `/api/v1/company-material-requests` | B (Service-Only) | Cookie session | `Administrator` (Procurement) | `procurementService.js:createCompanyMaterialRequest` | Not implemented |
| `ADM-013` | Decide supplier offer (`Accepted`/`Rejected`) | `POST` | `/api/v1/supplier-offers/{soId}/decision` | B (Service-Only) | Cookie session | `Administrator` (Procurement) | `procurementService.js:decideSupplierOffer` (preview UI in `Details.jsx:168-180`) | Not implemented |
| `ADM-014` | Record supplier payment | `POST` | `/api/v1/payments` | B (Service-Only) | Cookie session | `Administrator` (Finance) | `paymentService.js:createPayment` | Not implemented |
| `ADM-015` | Verify or reject supplier payment | `PATCH` | `/api/v1/payments/{payRef}/verify` | B (Service-Only) | Cookie session | `Administrator` (Finance) | `paymentService.js:verifyPayment` (preview UI in `Details.jsx:181-189`) | Not implemented |
| `ADM-016` | Update complaint status (`Open`/`Resolved`) | `PATCH` | `/api/v1/complaints/{comId}/status` | B (Service-Only) | Cookie session | `Administrator` (Super Admin only; complaints are sent to them) | `complaintService.js:updateComplaintStatus` (preview UI in `Details.jsx` / `FocusedModules.jsx`) | Not implemented |
| `ADM-017` | Update PMR status | `PATCH` | `/api/v1/project-material-requests/{pmrId}/status` | C (Required — Not Implemented) | Cookie session | `Administrator` (Inventory) | Required to approve/fulfill Engineer PMRs shown in `OverviewPanels.jsx:225` | Not implemented |
| `ADM-018` | Provision internal staff account | `POST` | `/api/v1/accounts/staff` | C (Required — Not Implemented) | Cookie session | `Administrator` (Management) | Referenced by `SignUpForm.jsx:246` ("Administrator, Engineer, and Worker accounts are created directly by WASLA Administration") | Not implemented |
| `ADM-019` | Manage warehouses (create/update) | `POST` / `PATCH` | `/api/v1/warehouses` (`/{warId}`) | D (Proposed) | Cookie session | `Administrator` (Inventory) | Not in UI currently; proposed for catalog administration | Proposed — requires agreement |
| `ADM-020` | Manage materials catalog (create) | `POST` | `/api/v1/materials` | D (Proposed) | Cookie session | `Administrator` (Inventory) | Not in UI currently; proposed for catalog administration | Proposed — requires agreement |
| `ADM-021` | Management reports aggregate summary | `GET` | `/api/v1/reports/summary` | D (Proposed) | Cookie session | `Administrator` (Management) | `Reports.jsx` currently aggregates client-side; proposed to avoid full-table fetches at scale | Proposed — requires agreement |

---

### 4.7 Shared Communication Domain (`COMM-001` – `COMM-005`)

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `COMM-001` | List direct messages | `GET` | `/api/v1/messages` | B (UI-Wired) | Cookie session | Authenticated (`Sender_ID == me OR Recipient_ID == me`) | `messageService.js:listThreadsForUser` (all 5 `*ApiShell`s) & `messageService.js:listMessages` (query `counterpartyUserId?`) | Not implemented |
| `COMM-002` | Send direct message | `POST` | `/api/v1/messages` | B (UI-Wired) | Cookie session | Authenticated (`Active`; Worker restricted to assigned Supervisor / Main Engineer; Supplier restricted to Administrators) | `messageService.js:sendMessage` <- `ClientPage.jsx`, `EngineerPage.jsx`, `WorkerPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `COMM-003` | List complaints | `GET` | `/api/v1/complaints` | B (UI-Wired) | Cookie session | Super Admin (all, they are sent to them); everyone else, General and Material Admins included (own `Comp_User_ID == me`) | `complaintService.js:listComplaints` <- `AdminPage.jsx`, `ClientPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `COMM-004` | Submit complaint | `POST` | `/api/v1/complaints` | B (UI-Wired) | Cookie session | Every `Active` user except the Super Admin, who receives them | `complaintService.js:createComplaint` <- `ClientPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `COMM-005` | List authorized message recipients | `GET` | `/api/v1/messages/recipients` | C (Required — Not Implemented) | Cookie session | Authenticated (`Active`, role-scoped) | Needed because `ClientApiShell:172` and `EngineerApiShell:197` hardcode `recipients: []` and `listThreadsForUser` lacks contact names | Not implemented |

---

## 5. Local-Only / Demo Workflows (`LOCAL-001` – `LOCAL-006`)

| ID | Workflow | Current Implementation | Schema / Backend Persistence Note |
|---|---|---|---|
| `LOCAL-001` | Portal overview activity toggle (`localPreferences`) | Component `useState(true)` in `ClientPage`, `EngineerPage`, `WorkerPage`, `SupplierPage` | No user-preferences table exists in `schema.txt`; stays browser-local or optional `localStorage` |
| `LOCAL-002` | Admin message read/unread flag (`readMessage`) | Mutates `unread: false` in `demoWorkspace.js:45` | `dbo.[Message]` has NO `IsRead`/`ReadAt` column in `schema.txt`; requires schema change if persistent unread tracking is desired |
| `LOCAL-003` | Topbar Activity Summary drawer (`activityItems`) | Derived in-memory from SQL records in preview `*State.js`; hardcoded `[]` in all 4 `*ApiShell`s | No `Notification` table in `schema.txt`; Frontend can derive `activityItems` client-side from fetched API collections without any new table |
| `LOCAL-004` | Global / Workspace Search (`Ctrl+K`) & table filters | Client-side string filtering on loaded arrays | Works for moderate datasets; server-side `?q=` filtering is already passed on `ADM-001` and `CLIENT-001` |
| `LOCAL-005` | Dev-only demo stores & role/account switchers | `demoWorkspace.js`, `schemaDemoStore.js`, `demoConfig.js` | Strictly disabled in `vite build` (`PROD === true`); never reachable in production |
| `LOCAL-006` | Intro animation 3-hour cooldown | `localStorage["wasla.intro.lastShown"]` in `App.jsx:7-31` | Pure client presentation preference; requires no Backend API |

---

## 6. Explicitly Unsupported Workflows (No Schema Support in `schema.txt`)

These workflows MUST NOT have Backend endpoints invented unless the 29-table schema is formally revised:
1. **Applicant user accounts** remain outside the account model. Recruitment submissions have a separate contract below.
2. **Client payment submissions** (`dbo.Payment` requires `Supplier_offer_id NOT NULL`).
3. **Material reservations & surplus declarations** (`dbo.WarehouseMaterial` and `dbo.ProjectStock` have no `Reserved` or `Surplus` columns).
4. **Worker attendance, daily work logs, obstacle logs, completion inspection requests, or multiple simultaneous tasks** (`dbo.Worker.Task_ID` is a single nullable FK; no log/review tables exist).
5. **Pre-project Site Inspections** (`dbo.SiteInspection.P_ID` is `NOT NULL`).
6. **Daily Engineer progress report history logs** (no report table; official progress is stored on `dbo.Project.Pcompletion_percent`).

## Recruitment intake · pending backend implementation

The Sign Up page submits a job application without creating a user or issuing a session. The backend team owns durable storage. Local development keeps preview applications in memory for the current page session.

| Operation | Access | Request and expected response |
| --- | --- | --- |
| POST /api/v1/job-applications | Public | JSON body with name (required, max 150), email (required, max 254), position (Worker or Engineer), phone (nullable, max 20), skills (nullable, max 500) and experience (nullable integer, 0–60). Return 201 with a JSON object containing id after the application is stored. |
| GET /api/v1/admin/job-applications | Active Administrator with People access | Return 200 with an items array, newest first. Each item contains the submission fields, id, and submittedAt (ISO 8601 UTC). Deny unauthenticated or unauthorized reads. |

Validate application fields and position on the server. Return a non-success HTTP status with Problem Details on failure. Each successful submission is an application only. Hiring and staff provisioning are separate administrative actions.

## Self-service profile updates · pending backend implementation

The profile form sends `PATCH /api/v1/auth/me/profile` in API mode. Resolve the active user from the authenticated session. Accept only changed fields and validate the role and field allowlists server-side.

| Role | Editable fields |
| --- | --- |
| All five roles | name, email, phone, avatar |
| Client | address |
| Supplier | address, taxRegNo |
| Engineer | specialization, yearsOfExp |
| Worker | skills |

Return HTTP 200 with the updated current-user DTO in the same format as GET /api/v1/auth/me. Include the saved avatar there as well. The UI sends a resized 192 × 192 JPEG data URL, or null to remove it. Return field validation errors or email conflicts as non-success responses and apply the account email verification policy on the server. Role, account status, salary, assignments, ratings and administrative department stay server-managed. Password recovery uses the existing forgot/reset endpoints.

In development preview, editable display data and the overview preference are isolated per role and account in this browser tab. Preview credentials remain in the development auth fixtures.
