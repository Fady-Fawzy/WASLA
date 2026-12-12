# WASLA — Complete API Endpoint Catalog (`API-ENDPOINTS.md`)

**Document Role:** Official Frontend-to-Backend API Endpoint Inventory
**Prepared From:** Direct read-only source audit of `frontend/src/**`, `backend/**`, and `schema.txt` (`WASLA_DB`, 29 SQL Server tables)
**Companion Documents:**
- [`API-DATA-CONTRACTS.md`](./API-DATA-CONTRACTS.md) — Detailed request/response payloads, validation, error contracts, frontend behavior, and SQL mappings per Endpoint ID
- [`API-INTEGRATION-STATUS.md`](./API-INTEGRATION-STATUS.md) — Backend implementation tracker, contract mismatch register, security dependencies, priority roadmap, and OpenAPI preparation guide

---

## 1. Executive Summary

The source audit covers WASLA at commit `daca453`. The Fetch wrapper in `frontend/src/services/api/apiClient.js` defaults to `http://localhost:5080` and includes credentials and JSON/ProblemDetails headers for domain requests. The health utility uses a separate plain-text request.

- **Backend.** `backend/src/WASLA.API/Program.cs:8` maps `GET /health` as process health. There are no application controllers or `/api/v1/*` routes in this checkout. The EF Core provider reference, preview fixtures and mocked tests do not establish Backend implementation.
- **Frontend.** Twelve domain modules contain **53** `/api/v1` HTTP call sites for **52** contracts and **51** distinct method/path pairs. `COMM-001` has two wrappers for one contract. `ENG-002` and `WRK-001` share a method/path with different query and response shapes. The health utility is counted separately.
- **Inventory.** **66** API IDs comprise 1 Backend route, 39 Frontend UI-wired contracts, 13 Frontend service-only contracts, 7 required contracts without a current HTTP call and 6 proposals. The six `LOCAL-*` IDs track browser and development workflows.

---

## 2. Endpoint Status Legend

The catalog separates Backend implementation from Frontend readiness. The tracker records dependencies and verification per ID.

| Code | Classification | Definition |
|---|---|---|
| **A** | **BACKEND IMPLEMENTED** | A route exists in current Backend source. For `AUTH-008`, the Frontend utility is mock-tested and has no automatic mounted UI caller. |
| **B (UI-Wired)** | **FRONTEND UI-WIRED, BACKEND MISSING** | A Frontend HTTP contract has a mounted API-mode caller. No Backend route exists in this checkout. The workflow can still depend on authentication or other contracts. |
| **B (Service-Only)** | **FRONTEND SERVICE ONLY, BACKEND MISSING** | The HTTP contract exists in a Frontend service. The live workflow has no mounted caller for that operation. |
| **C** | **REQUIRED, HTTP IMPLEMENTATION PENDING** | An existing or declared workflow requires the capability. Both the Frontend HTTP call and Backend route are pending. Listed methods and URLs are handoff contracts. |
| **D** | **PROPOSED, REQUIRES AGREEMENT** | An existing proposal awaiting owner or team approval. Both implementations are pending. |
| **E** | **LOCAL-ONLY / DEMO** | Browser state, browser storage or dev-only fixtures. No corresponding Backend API contract. |

---

## 3. Domain Summary Counts

| Domain | ID Prefix | Backend Implemented | B (UI-Wired) | B (Service-Only) | C (Required) | D (Proposed) | API IDs |
|---|---|---:|---:|---:|---:|---:|---:|
| Authentication & System | `AUTH-*` | 1 | 8 | 0 | 0 | 1 | 10 |
| Client | `CLIENT-*` | 0 | 5 | 0 | 3 | 0 | 8 |
| Engineer | `ENG-*` | 0 | 12 | 0 | 1 | 0 | 13 |
| Worker | `WRK-*` | 0 | 1 | 0 | 0 | 1 | 2 |
| Supplier | `SUP-*` | 0 | 4 | 0 | 0 | 1 | 5 |
| Administrator | `ADM-*` | 0 | 3 | 13 | 2 | 3 | 21 |
| Shared Communication | `COMM-*` | 0 | 4 | 0 | 1 | 0 | 5 |
| Recruitment | `REC-*` | 0 | 2 | 0 | 0 | 0 | 2 |
| **Total** | | **1** | **39** | **13** | **7** | **6** | **66** |

The six `LOCAL-*` workflows are outside the API total.

---

## 4. Complete Endpoint Inventory by Domain

### 4.1 Authentication & System (`AUTH-001` – `AUTH-010`)

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `AUTH-001` | Sign in | `POST` | `/api/v1/auth/sign-in` | B (UI-Wired) | Public | Active accounts only (`Pending`/`Inactive` rejected `403`) | `authService.js:signIn` <- `AuthContext.jsx` <- `SignInPage.jsx` | Not implemented |
| `AUTH-002` | Register Client | `POST` | `/api/v1/auth/register/client` | B (UI-Wired) | Public | Public (`Client` only; starts `Pending`) | `authService.js:registerClient` <- `AuthContext.jsx` <- `SignUpPage.jsx` | Not implemented |
| `AUTH-003` | Register Supplier | `POST` | `/api/v1/auth/register/supplier` | B (UI-Wired) | Public | Public (`Supplier` only; starts `Pending`) | `authService.js:registerSupplier` <- `AuthContext.jsx` <- `SignUpPage.jsx` | Not implemented |
| `AUTH-004` | Get current user / restore session | `GET` | `/api/v1/auth/me` | B (UI-Wired) | Cookie session | Any authenticated user (UI requires `Active`) | `authService.js:getCurrentUser` <- `AuthContext.jsx:refreshSession` | Not implemented |
| `AUTH-005` | Sign out | `POST` | `/api/v1/auth/sign-out` | B (UI-Wired) | Cookie session | Authenticated | `authService.js:signOut` <- `AuthContext.jsx` <- all 5 portals + `ProtectedRoute.jsx` | Not implemented |
| `AUTH-006` | Request password recovery | `POST` | `/api/v1/auth/forgot-password` | B (UI-Wired) | Public | Public (non-enumerating) | `authService.js:requestPasswordRecovery` <- `AuthContext.jsx` <- `PasswordRecoveryPages.jsx` | Not implemented *(Blocked on recovery token and email design)* |
| `AUTH-007` | Reset password with token | `POST` | `/api/v1/auth/reset-password` | B (UI-Wired) | Public (reset token) | Token holder | `authService.js:resetPassword` <- `AuthContext.jsx` <- `PasswordRecoveryPages.jsx` | Not implemented *(Blocked on token and session invalidation design)* |
| `AUTH-008` | Backend health check | `GET` | `/health` | A (Backend Implemented) | Public | Public | `authService.js:checkBackendHealth` -> `apiClient.js:checkHealth` (tested in `apiFoundation.test.js`, no UI trigger) | Implemented in `Program.cs:8` (source-confirmed) |
| `AUTH-009` | Change password (signed-in) | `POST` | `/api/v1/auth/change-password` | D (Proposed) | Cookie session | Authenticated (`Active`) | None — Settings panels currently show informational notice | Proposed — requires agreement |
| `AUTH-010` | Update own profile | `PATCH` | `/api/v1/auth/me/profile` | B (UI-Wired) | Cookie session | Any authenticated `Active` user (own account, role-specific writable fields) | `profileService.js:updateMyProfile` <- `AuthContext.jsx:saveMyProfile` and `useAccountProfile.js` | Not implemented (avatar persistence open) |

---

### 4.2 Client Domain (`CLIENT-001` – `CLIENT-008`)

> Client portal also consumes shared endpoints `ENG-006` (`GET /api/v1/inspections`), `COMM-001` (`GET /api/v1/messages`), `COMM-002` (`POST /api/v1/messages`), `COMM-003` (`GET /api/v1/complaints`), `COMM-004` (`POST /api/v1/complaints`), and needs the `COMM-005` recipient contract (pending wiring).

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `CLIENT-001` | List work requests | `GET` | `/api/v1/work-requests` | B (UI-Wired) | Cookie session | `Client` (own only), `Administrator` (all) | `projectService.js:listWorkRequests` <- `ClientPage.jsx:ClientApiShell` | Not implemented |
| `CLIENT-002` | Create work request | `POST` | `/api/v1/work-requests` | B (UI-Wired) | Cookie session | `Client` (`Active`) | `projectService.js:createWorkRequest` <- `ClientPage.jsx:applyApi` <- `ClientDetails.jsx` | Not implemented |
| `CLIENT-003` | List client quotations | `GET` | `/api/v1/quotations` | B (UI-Wired) | Cookie session | `Client` (own requests), `Administrator` (all) | `projectService.js:listQuotations` <- `ClientPage.jsx:ClientApiShell` | Not implemented |
| `CLIENT-004` | Decide client quotation | `POST` | `/api/v1/quotations/{cqId}/decision` | B (UI-Wired) | Cookie session | `Client` (`Active`, owner of parent `WorkRequest`) | `projectService.js:decideQuotation` <- `ClientPage.jsx:applyApi` <- `ClientDetails.jsx` | Not implemented |
| `CLIENT-005` | List projects | `GET` | `/api/v1/projects` | B (UI-Wired) | Cookie session | `Administrator` (all), `Client` (own accepted quote), `Engineer` (assigned/supervised), `Worker` (assigned task's project) | `projectService.js:listProjects` <- `ClientPage.jsx`, `EngineerPage.jsx`, `AdminPage.jsx` | Not implemented |
| `CLIENT-006` | Update pending work request | `PATCH` | `/api/v1/work-requests/{wrId}` | C (Required — Not Implemented) | Cookie session | `Client` (`Active`, own `Pending` unquoted request) | Button in `ClientDetails.jsx`; `ClientPage.jsx` throws `PendingBackendError` | Not implemented |
| `CLIENT-007` | Cancel pending work request | `POST` | `/api/v1/work-requests/{wrId}/cancel` | C (Required — Not Implemented) | Cookie session | `Client` (`Active`, own `Pending` unquoted request) | Button in `ClientDetails.jsx`; `ClientPage.jsx` throws `PendingBackendError` | Not implemented |
| `CLIENT-008` | Get project detail with tasks, team & stock | `GET` | `/api/v1/projects/{projectId}` | C (Required — Not Implemented) | Cookie session | `Client` (own), `Administrator`, `Engineer` (assigned/supervised) | Needed by `ClientDetails.jsx` (`tasks`, `team`, `stocks` currently `[]` in `ClientApiShell`) and `EngineerApiShell` (`taskContextProjects`) | Not implemented |

---

### 4.3 Engineer Domain (`ENG-001` – `ENG-013`)

> Engineer portal also consumes `ADM-001` (`GET /api/v1/accounts` for Worker & Engineer lists), `ADM-008` (`GET /api/v1/materials`), `CLIENT-005` (`GET /api/v1/projects`), `COMM-001`, `COMM-002`, and needs `COMM-005` (pending wiring).
> **Critical Permission Separation:** `Project.Leader_eng_id` (Main Engineer) owns project completion updates, task creation, worker assignment/release, stock consumption, and PMR creation. `ProjectTask.Supervisor_eng_id` (Task Supervisor) can view and update their supervised tasks only. The API UI sends status. Persisting descriptions requires `ENG-013`. `SiteInspection.Cond_Engineer_ID` may complete their assigned inspection on an `In progress` project.

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `ENG-001` | Update project (completion / status) | `PATCH` | `/api/v1/projects/{projectId}` | B (UI-Wired) | Cookie session | `Administrator` (listed patch fields, policy to confirm), Main Engineer `Leader_eng_id` (`completionPercent` on `In progress` project) | `projectService.js:updateProject` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-002` | List project tasks | `GET` | `/api/v1/tasks` | B (UI-Wired) | Cookie session | `Administrator`, `Engineer` (`Leader_eng_id` or `Supervisor_eng_id`), `Client` (own project read-only) | `taskService.js:listTasks` <- `EngineerPage.jsx:EngineerApiShell` | Not implemented *(Overload conflict with `WRK-001`)* |
| `ENG-003` | Create project task | `POST` | `/api/v1/tasks` | B (UI-Wired) | Cookie session | `Administrator`, Main Engineer `Leader_eng_id` (`In progress` project) | `taskService.js:createTask` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-004` | Update task status | `PATCH` | `/api/v1/tasks/{taskId}/status` | B (UI-Wired) | Cookie session | `Administrator`, `Leader_eng_id`, `Supervisor_eng_id`, assigned `Worker` (**Worker: `Pending -> In progress` ONLY**) | `taskService.js:updateTaskStatus` <- `EngineerPage.jsx:applyApi`, `WorkerPage.jsx:applyApi` | Not implemented |
| `ENG-005` | Assign or release worker single task | `PATCH` | `/api/v1/workers/{workerUserId}/assignment` | B (UI-Wired) | Cookie session | `Administrator`, Main Engineer `Leader_eng_id` (`In progress` project) | `taskService.js:assignWorkerTask` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-006` | List site inspections | `GET` | `/api/v1/inspections` | B (UI-Wired) | Cookie session | `Administrator`, `Engineer` (`Cond_Engineer_ID` or `Leader_eng_id`), `Client` (own projects/requests read-only) | `inspectionService.js:listInspections` <- `AdminPage.jsx`, `ClientPage.jsx`, `EngineerPage.jsx` | Not implemented |
| `ENG-007` | Update / complete site inspection | `PATCH` | `/api/v1/inspections/{siId}` | B (UI-Wired) | Cookie session | `Administrator`, assigned `Cond_Engineer_ID` (`In progress` project) | `inspectionService.js:updateInspection` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-008` | List project stock | `GET` | `/api/v1/inventory/project-stock` | B (UI-Wired) | Cookie session | `Administrator`, Main Engineer `Leader_eng_id`, `Client` (own project read-only) | `inventoryService.js:listProjectStock` <- `EngineerPage.jsx:EngineerApiShell` | Not implemented |
| `ENG-009` | Set cumulative project stock consumption | `PATCH` | `/api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | B (UI-Wired) | Cookie session | Main Engineer `Leader_eng_id` (`In progress` project), `Administrator` | `inventoryService.js:logProjectStockConsumption` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-010` | List project material requests | `GET` | `/api/v1/project-material-requests` | B (UI-Wired) | Cookie session | `Administrator`, Main Engineer `Leader_eng_id` | `inventoryService.js:listProjectMaterialRequests` <- `EngineerPage.jsx:EngineerApiShell` | Not implemented |
| `ENG-011` | Create project material request | `POST` | `/api/v1/project-material-requests` | B (UI-Wired) | Cookie session | Main Engineer `Leader_eng_id` (`In progress` project) | `inventoryService.js:createProjectMaterialRequest` <- `EngineerPage.jsx:applyApi` <- `EngineerDetails.jsx` | Not implemented |
| `ENG-012` | List internal material transfers | `GET` | `/api/v1/material-transfers` | B (UI-Wired) | Cookie session | `Administrator`, Main Engineer `Leader_eng_id` (own projects read-only) | `inventoryService.js:listMaterialTransfers` <- `EngineerPage.jsx:EngineerApiShell` | Not implemented |
| `ENG-013` | Update task status & description | `PATCH` | `/api/v1/tasks/{taskId}` | C (Required — Not Implemented) | Cookie session | `Administrator`, `Leader_eng_id`, `Supervisor_eng_id` (`In progress` project) | Form in `EngineerDetails.jsx` edits `taskStatus` + `description`, but `EngineerApiShell` currently drops `description` | Not implemented |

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
| `SUP-004` | List supplier payments with verification data | `GET` | `/api/v1/payments` | B (UI-Wired) | Cookie session | `Administrator` (all), `Supplier` (own offers read-only) | `paymentService.js:listPayments` <- `SupplierPage.jsx`, `AdminPage.jsx` | Not implemented |
| `SUP-005` | Update submitted supplier offer | `PATCH` | `/api/v1/supplier-offers/{soId}` | D (Proposed) | Cookie session | `Supplier` (`Active`, own `Submitted` offer before CMR closing) | Not in UI or service currently; proposed only if business allows revisions | Proposed — requires agreement |

---

### 4.6 Administrator Domain (`ADM-001` – `ADM-021`)

> `AdminApiShell` in `AdminPage.jsx` calls nine read endpoints concurrently (`ADM-001`, `CLIENT-005`, `ENG-006`, `ADM-008`, `ADM-007`, `SUP-001`, `SUP-004`, `COMM-003`, `COMM-001`). It renders `WorkspaceGate` with `kind="pending-backend"` even after all reads succeed. Twelve mutations and one warehouse-stock read are defined as service-only contracts and still need UI wiring. The Admin profile and recruitment screens are routed separately.

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `ADM-001` | List user accounts | `GET` | `/api/v1/accounts` | B (UI-Wired) | Cookie session | `Administrator` (full); scoped lookups for `Engineer` (`Worker`/`Engineer`) & `Supplier` (`Administrator`) | `accountService.js:listAccounts` <- `AdminPage.jsx`, `EngineerPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `ADM-002` | Update account status and clear a terminated Worker's current assignment | `PATCH` | `/api/v1/accounts/{userId}/status` | B (Service-Only) | Cookie session | `Administrator` (People/Management) | `accountService.js:updateAccountStatus` (tested in `apiFoundation.test.js`; UI action in `AdminPage` preview `Modules.jsx` & `Details.jsx`) | Not implemented |
| `ADM-003` | Decide work request (`Approved`/`Rejected`) | `POST` | `/api/v1/work-requests/{wrId}/decision` | B (Service-Only) | Cookie session | `Administrator` (Operations) | `projectService.js:decideWorkRequest` (preview UI in `AdminPage` `Details.jsx`) | Not implemented |
| `ADM-004` | Create client quotation | `POST` | `/api/v1/quotations` | B (Service-Only) | Cookie session | `Administrator` (Operations) | `projectService.js:createQuotation` (tested in `apiFoundation.test.js`) | Not implemented |
| `ADM-005` | Create project from accepted quotation | `POST` | `/api/v1/projects` | B (Service-Only) | Cookie session | `Administrator` (Projects) | `projectService.js:createProject` (preview UI in `AdminPage` `Details.jsx`) | Not implemented |
| `ADM-006` | Create / schedule site inspection | `POST` | `/api/v1/inspections` | B (Service-Only) | Cookie session | `Administrator` (Operations) | `inspectionService.js:createInspection` | Not implemented |
| `ADM-007` | List warehouses | `GET` | `/api/v1/warehouses` | B (UI-Wired) | Cookie session | `Administrator`, `Supplier` (current callers). Engineer access requires confirmation | `inventoryService.js:listWarehouses` <- `AdminPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `ADM-008` | List materials catalog | `GET` | `/api/v1/materials` | B (UI-Wired) | Cookie session | `Administrator`, `Engineer`, `Supplier` | `inventoryService.js:listMaterials` <- `AdminPage.jsx`, `EngineerPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `ADM-009` | List warehouse stock | `GET` | `/api/v1/inventory/warehouse-stock` | B (Service-Only) | Cookie session | `Administrator` (Inventory) | `inventoryService.js:listWarehouseStock` (preview UI in `Modules.jsx`) | Not implemented |
| `ADM-010` | Create internal material transfer | `POST` | `/api/v1/material-transfers` | B (Service-Only) | Cookie session | `Administrator` (Inventory) | `inventoryService.js:createMaterialTransfer` | Not implemented |
| `ADM-011` | Advance internal transfer status (stock timing open) | `PATCH` | `/api/v1/material-transfers/{mtId}/status` | B (Service-Only) | Cookie session | `Administrator` (Inventory) | `inventoryService.js:updateMaterialTransferStatus` (preview UI in `Details.jsx`) | Not implemented |
| `ADM-012` | Create company material request | `POST` | `/api/v1/company-material-requests` | B (Service-Only) | Cookie session | `Administrator` (Procurement) | `procurementService.js:createCompanyMaterialRequest` | Not implemented |
| `ADM-013` | Decide supplier offer (`Accepted`/`Rejected`) | `POST` | `/api/v1/supplier-offers/{soId}/decision` | B (Service-Only) | Cookie session | `Administrator` (Procurement) | `procurementService.js:decideSupplierOffer` (preview UI in `Details.jsx`) | Not implemented |
| `ADM-014` | Record supplier payment (pre-verification persistence blocked) | `POST` | `/api/v1/payments` | B (Service-Only) | Cookie session | `Administrator` (Finance) | `paymentService.js:createPayment` | Not implemented |
| `ADM-015` | Verify or reject supplier payment (rejection attribution open) | `PATCH` | `/api/v1/payments/{payRef}/verify` | B (Service-Only) | Cookie session | `Administrator` (Finance) | `paymentService.js:verifyPayment` (preview UI in `Details.jsx`) | Not implemented |
| `ADM-016` | Update complaint status (`Open`/`Resolved`) | `PATCH` | `/api/v1/complaints/{comId}/status` | B (Service-Only) | Cookie session | `Administrator` (Super Admin only; complaints are sent to them) | `complaintService.js:updateComplaintStatus` (preview UI in `Details.jsx` / `FocusedModules.jsx`) | Not implemented |
| `ADM-017` | Update PMR status independently of internal transfers | `PATCH` | `/api/v1/project-material-requests/{pmrId}/status` | C (Required — Not Implemented) | Cookie session | `Administrator` (Inventory) | Required to approve/fulfill Engineer PMRs shown in `OverviewPanels.jsx` | Not implemented |
| `ADM-018` | Provision internal staff account | `POST` | `/api/v1/accounts/staff` | C (Required — Not Implemented) | Cookie session | `Administrator` (Management) | Referenced by `SignUpForm.jsx` ("Administrator, Engineer, and Worker accounts are created directly by WASLA Administration") | Not implemented |
| `ADM-019` | Manage warehouses (create/update) | `POST` / `PATCH` | `/api/v1/warehouses` / `/api/v1/warehouses/{warId}` | D (Proposed) | Cookie session | `Administrator` (Inventory) | Not in UI currently; proposed for catalog administration | Proposed — requires agreement |
| `ADM-020` | Manage materials catalog (create) | `POST` | `/api/v1/materials` | D (Proposed) | Cookie session | `Administrator` (Inventory) | Not in UI currently; proposed for catalog administration | Proposed — requires agreement |
| `ADM-021` | Management reports aggregate summary | `GET` | `/api/v1/reports/summary` | D (Proposed) | Cookie session | `Administrator` (Management) | `Reports.jsx` currently aggregates client-side; proposed to avoid full-table fetches at scale | Proposed — requires agreement |

---

### 4.7 Shared Communication Domain (`COMM-001` – `COMM-005`)

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `COMM-001` | List direct messages | `GET` | `/api/v1/messages` | B (UI-Wired) | Cookie session | Authenticated (`Sender_ID == me OR Recipient_ID == me`) | `messageService.js:listThreadsForUser` (all 5 `*ApiShell`s) & `messageService.js:listMessages` (query `counterpartyUserId?`) | Not implemented |
| `COMM-002` | Send direct message | `POST` | `/api/v1/messages` | B (UI-Wired) | Cookie session | Authenticated (`Active`; Worker restricted to assigned Supervisor / Main Engineer; Supplier restricted to active Administrators. Client and Engineer use scoped recipients) | `messageService.js:sendMessage` <- `ClientPage.jsx`, `EngineerPage.jsx`, `WorkerPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `COMM-003` | List complaints | `GET` | `/api/v1/complaints` | B (UI-Wired) | Cookie session | Super Admin (all, they are sent to them); everyone else, General and Material Admins included (own `Comp_User_ID == me`) | `complaintService.js:listComplaints` <- `AdminPage.jsx`, `ClientPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `COMM-004` | Submit complaint | `POST` | `/api/v1/complaints` | B (UI-Wired) | Cookie session | Every `Active` user except the Super Admin, who receives them | `complaintService.js:createComplaint` <- `ClientPage.jsx`, `SupplierPage.jsx` | Not implemented |
| `COMM-005` | List authorized message recipients | `GET` | `/api/v1/messages/recipients` | C (Required — Not Implemented) | Cookie session | Authenticated (`Active`, role-scoped) | Needed because `ClientApiShell` and `EngineerApiShell` hardcode `recipients: []` and `listThreadsForUser` lacks contact names | Not implemented |

---

### 4.8 Recruitment Domain (`REC-001` – `REC-002`)

| ID | Endpoint Name | Method | URL | Category | Auth Required | Allowed Roles | Frontend Source & Caller | Backend Status |
|---|---|---|---|---|---|---|---|---|
| `REC-001` | Submit Worker or Engineer application | `POST` | `/api/v1/job-applications` | B (UI-Wired) | Public | Public applicant (no WASLA account required) | `jobApplicationService.js:submitJobApplication` <- `SignUpPage.jsx` Applicant branch | Not implemented (durable recruitment storage open) |
| `REC-002` | List recruitment applications | `GET` | `/api/v1/admin/job-applications` | B (UI-Wired) | Cookie session | Active `Administrator` with recruitment access (current UI excludes `Finance`) | `jobApplicationService.js:listJobApplications` <- `JobApplications.jsx` via `AdminPage.jsx` | Not implemented (durable recruitment storage open) |

---

## 5. Local-Only / Demo Workflows (`LOCAL-001` – `LOCAL-006`)

| ID | Workflow | Current Implementation | Schema / Backend Persistence Note |
|---|---|---|---|
| `LOCAL-001` | Portal overview activity toggle (`localPreferences`) | `useAccountProfile.js` stores Home activity preferences in role- and user-scoped `sessionStorage` | Browser-session preference. `schema.txt` has no user-preferences table. |
| `LOCAL-002` | Admin message read/unread flag (`readMessage`) | Mutates `unread: false` in `demoWorkspace.js` | `dbo.[Message]` has NO `IsRead`/`ReadAt` column in `schema.txt`; durable state would require an approved persistence design |
| `LOCAL-003` | Topbar Activity Summary drawer (`activityItems`) | Derived in-memory from SQL records in preview `*State.js`; hardcoded `[]` in all 4 `*ApiShell`s | No `Notification` table in `schema.txt`; Frontend can derive `activityItems` client-side from fetched API collections without any new table |
| `LOCAL-004` | Global / Workspace Search (`Ctrl+K`) & table filters | Client-side string filtering on loaded arrays | Search and filters use loaded arrays. The `ADM-001` and `CLIENT-001` service wrappers can pass `?q=` when supplied |
| `LOCAL-005` | Dev-only demo stores & role/account switchers | `demoWorkspace.js`, `schemaDemoStore.js`, `demoConfig.js` | Strictly disabled in `vite build` (`PROD === true`); never reachable in production |
| `LOCAL-006` | Intro animation 3-hour cooldown | `localStorage["wasla.intro.lastShown"]` in `App.jsx` | Pure client presentation preference; requires no Backend API |

---

## 6. Explicitly Unsupported Workflows (No Schema Support in `schema.txt`)

These workflows have no backing in the approved 29-table schema:
1. **Applicant account registration.** `Applicant` is a public recruitment form option. Standalone application intake and review use `REC-001` and `REC-002` with no WASLA account creation and an open persistence decision.
2. **Client payment submissions** (`dbo.Payment` requires `Supplier_offer_id NOT NULL`).
3. **Material reservations & surplus declarations** (`dbo.WarehouseMaterial` and `dbo.ProjectStock` have no `Reserved` or `Surplus` columns).
4. **Worker attendance, daily work logs, obstacle logs, completion inspection requests, or multiple simultaneous tasks** (`dbo.Worker.Task_ID` is a single nullable FK; no log/review tables exist).
5. **Pre-project Site Inspections** (`dbo.SiteInspection.P_ID` is `NOT NULL`).
6. **Daily Engineer progress report history logs** (no report table; official progress is stored on `dbo.Project.Pcompletion_percent`).

## 7. Confirmed Business Rules Used Across the Catalog

- **Supplier payments (`SUP-004`, `ADM-014`, `ADM-015`).** `Payment.Admin_id` is exclusively the Administrator who verified the payment. It is a non-null FK to `Administrator.User_ID`. `Verification_date` is nullable. The current creation service submits `adminId` and the preview inserts a Pending record with that value and a null verification date. **Requires Owner Clarification** for pre-verification storage and rejection attribution.
- **Internal material movement (`ENG-012`, `ADM-010`, `ADM-011`).** The approved directions are Warehouse → Project, Project → Warehouse and Project → Project. See their [field combinations](./API-DATA-CONTRACTS.md#internal-material-transfer-routing). Warehouse-to-warehouse movement and supplier deliveries, including supplier-to-warehouse receipts, are outside this contract. Transfer type literals and stock timing have open decisions.
- **Project material requests (`ENG-010`, `ENG-011`, `ADM-017`).** Preserve request material lines and quantities. A PMR can transition to `Fulfilled` independently, with no direct transfer FK or transfer ID in its DTO. Partial fulfillment, multiple fulfillment stages and delivery quantity tracking require owner decisions.
- **Accounts (`AUTH-001`–`AUTH-005`, `ADM-001`, `ADM-002`, `ADM-018`).** The only statuses are `Active`, `Inactive` and `Pending`. `UserAccount.Uacc_status` is `NVARCHAR(30) NOT NULL DEFAULT N'Pending'` without a SQL status `CHECK`. Backend service validation must enforce the set and Active access. The Admin preview exposes activation and deactivation. The service accepts all three literals, with transition to Pending requiring policy confirmation.
- **Worker termination (`ADM-002`).** Atomically set `UserAccount.Uacc_status = 'Inactive'`, `Worker.Task_ID = NULL`, `Worker.Assignment_date = NULL` and `Worker.Wavailability = 0`. Preserve both rows, the Worker's `User_ID` and all records containing or referencing it. Release of an active Worker under `ENG-005` is a separate operation.
