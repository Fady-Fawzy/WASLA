# WASLA Frontend-to-Backend Integration Handoff

**Document Status:** API-Ready Frontend Handoff (Authoritative `schema.txt`, 29 SQL Server Tables in `WASLA_DB`)
**Schema SHA-256:** `7914FF5E0A699FC5BC8514E0E70C2429AE59FC10222E9D8FA1A885642C11662A`
**Frontend Root:** `frontend/` (React `19.3.1`, Vite `8.3.8`, JavaScript/JSX)
**Backend Current State:** `backend/src/WASLA.API/Program.cs` (`GET /health` ONLY; all `/api/v1/*` operational endpoints are **`Pending Backend`**)

> [!IMPORTANT]
> The WASLA React Frontend is **architecturally API-ready and schema-aligned**, **NOT** live-connected to SQL Server. Until the ASP.NET Core Backend team implements `/api/v1/*`, production builds (`PROD === true`) and `?mode=api` fail closed cleanly with `<WorkspaceGate />` (`Authentication required` / `Pending Backend`) and NEVER simulate persistence or fall back to development preview data.

---

## 1. Backend Verification Matrix (Verified vs Proposed)

| Capability / Surface | HTTP Method & Route | Current Status | Notes |
|---|---|---|---|
| API Process Health Check | `GET /health` | **Verified Implemented in Backend** | Mapped in `backend/src/WASLA.API/Program.cs` on `http://localhost:5080`. |
| Authentication & Session | `/api/v1/auth/*` | **Pending Backend (Proposed)** | `POST /sign-in`, `POST /register/client`, `POST /register/supplier`, `GET /me`, `POST /sign-out`, `POST /forgot-password`. |
| Account Lifecycle & Directory | `/api/v1/accounts/*` | **Pending Backend (Proposed)** | `GET /accounts`, `POST /accounts/staff`, `PATCH /accounts/{userId}/status`. |
| Work Requests & Quotations | `/api/v1/work-requests/*`, `/api/v1/quotations/*` | **Pending Backend (Proposed)** | CRUD, Admin WR decision, Client CQ decision (`Accepted`/`Rejected`). |
| Projects & Official Progress | `/api/v1/projects/*` | **Pending Backend (Proposed)** | Project creation from unused `Accepted` `ClientQuotation`, list/detail, status/completion update. |
| Project Tasks & Worker Assignment | `/api/v1/tasks/*`, `/api/v1/workers/{workerId}/assignment` | **Pending Backend (Proposed)** | Enforces `Worker.Task_ID` (`0..1`) and `Supervisor_eng_id` vs `Leader_eng_id`. |
| Site Inspections | `/api/v1/inspections/*` | **Pending Backend (Proposed)** | Enforces `SiteInspection.P_ID NOT NULL`, `SIestimated_cost >= 0`, and `WorkRequestSiteInspection`. |
| Warehouses, Stock, PMRs & Transfers | `/api/v1/warehouses`, `/materials`, `/inventory/*`, `/project-material-requests`, `/material-transfers` | **Pending Backend (Proposed)** | Atomic balance transitions without `Reserved_Quantity` or surplus tables. |
| Procurement (CMRs & Supplier Offers) | `/api/v1/company-material-requests`, `/api/v1/supplier-offers` | **Pending Backend (Proposed)** | `CompanyRequestContainsMaterial` stores `Target_unit_price` ONLY (no requested `Qty`). |
| Supplier Offer Payments | `/api/v1/payments/*` | **Pending Backend (Proposed)** | Strictly `SupplierOffer` payments verified by `Administrator`, optionally linked via `PaymentProject`. |
| Direct Messages & Complaints | `/api/v1/messages`, `/api/v1/complaints` | **Pending Backend (Proposed)** | Flat `Message` (`Msubject NOT NULL`) and `Complaint` (`Open`/`Resolved`). |

---

## 2. Shared Frontend Architecture, Transport & Security Standards

- **Configuration (`frontend/src/services/demoConfig.js`, `frontend/.env.example`):**
  - `VITE_API_BASE_URL` defaults to `http://localhost:5080`.
  - `resolveRuntimeDataMode` **ALWAYS returns `"api"` when `import.meta.env.PROD === true`**, regardless of URL params or dev switcher flags. Dev switches (`engineerDemoEnabled`, `workerDemoEnabled`, `supplierDemoEnabled`, `isDevPreviewEnabled`) fail closed in production.
- **HTTP Transport & Error Normalization (`frontend/src/services/api/apiClient.js`):**
  - Sends `Accept: application/json`, `Content-Type: application/json`, and `credentials: "include"` (supports HttpOnly cookie sessions without hardcoding bearer storage; extensible if Backend adopts token auth).
  - Strips `password`, `confirmPassword`, and credential fields via `redactSensitivePayload` before any logging.
  - Parses ASP.NET Core `ProblemDetails` (`{ type, title, status, detail, instance, traceId, errors }`):
    - `400` / `422`: Surfaces validation field/detail messages while preserving form inputs.
    - `401`: Fires `onSessionExpired` listener in `AuthContext` -> resets user state cleanly to Sign In.
    - `403`: Role mismatch or `Pending` / `Inactive` `UserAccount.Uacc_status` denial.
    - `404` / `501` / unreachable host (`ERR_CONNECTION_REFUSED`): Maps to `PendingBackendError` (`isPendingBackend = true`) when an endpoint is not yet live.
    - `409`: Business rule conflict (duplicate email, already-accepted sibling quotation, `On hold`/`Completed` project mutation, insufficient stock).
- **Pagination Envelope (`frontend/src/services/domains/serviceRuntime.js`):**
  - Accepts either `{ items: T[], total, page, pageSize }` (recommended) or a plain array `T[]` via `normalizePage`.
- **SQL Check Constraints & Length Validators (`frontend/src/services/schema/waslaSchema.js`):**
  - Mirrors every `NVARCHAR(N)` length (`Uname <= 150`, `Uemail <= 254`, `Caddress <= 500`, `Stax_reg_no <= 50`, `WRtitle <= 200`, `Msubject <= 255`, `COMsubject <= 255`, `PAY_ref <= 100`, `PAYvalidation_link <= 2048`), numeric `CHECK` (`>= 0`, `> 0`, `Srating BETWEEN 0 AND 5`, `Pcompletion_percent BETWEEN 0 AND 100`), and date `CHECK` (`CQvalid_until_date >= CQissue_date`, `Ptarget_date >= Pstart_date`, `PTdeadline_date >= PTstart_date`, `PMRneeded_by_date >= PMRdate`).

---

## 3. Per-Dashboard Backend Integration Specifications

### 3.1 Authentication (`/`, `/auth/sign-up`)
- **SQL Tables & Columns:**
  - `dbo.UserAccount`: `User_ID` (PK), `Uname` (150), `Uphone_number` (20 NULL), `Uemail` (254 UNIQUE), `Upassword`, `Ucreation_date`, `Uacc_status` (`Active | Inactive | Pending`).
  - Disjoint 1:1 subtypes (`User_ID` PK/FK): `dbo.Administrator`, `dbo.Engineer`, `dbo.Client (Caddress)`, `dbo.Supplier (Stax_reg_no, Srating, Saddress)`, `dbo.Worker`.
- **Frontend Files:** `src/context/AuthContext.jsx`, `src/services/domains/authService.js`, `src/pages/auth/{SignInPage.jsx,SignUpPage.jsx}`, `src/components/auth/{LoginForm.jsx,SignUpForm.jsx}`.
- **Proposed Endpoints (`Pending Backend`):**
  - `POST /api/v1/auth/sign-in` — Request `{ email, password, rememberMe }`; Response `{ user: UserAccountDto, expiresAt? }`. Must reject `Pending`/`Inactive` with `403`.
  - `POST /api/v1/auth/register/client` — Request `{ name, email, password, phone?, address }`; sets `Uacc_status = 'Pending'`; rejects duplicate email (`409`).
  - `POST /api/v1/auth/register/supplier` — Request `{ name, email, password, phone?, taxRegNo, address }`; sets `Uacc_status = 'Pending'`; rejects duplicate email (`409`).
  - `GET /api/v1/auth/me` — Returns authenticated active `UserAccountDto` (including resolved `role` + subtype payload).
  - `POST /api/v1/auth/sign-out` — Clears session.
  - `POST /api/v1/auth/forgot-password` — Optional reset flow (returns `Pending Backend` if unimplemented).
- **Local Development Preview Accounts (`DEV === true` only, omitted from the Sign In UI and disabled in production):**
  - Active role accounts (any non-empty password in local dev preview): `nour.hassan@wasla.example` (`Administrator`), `projects@northline.example` (`Client`), `omar.sami@wasla.example` (`Engineer`), `sales@atlas.example` (`Supplier`), `tarek.zaki@wasla.example` (`Worker`).
  - Blocked status check accounts: `office@stoneworks.example` (`Pending`), `hany.samir@wasla.example` (`Inactive`).
- **Unsupported Features & Dependencies:** `Applicant` public sign-up is blocked in UI and validator because `schema.txt` has no `Applicant` or `JobApplication` table; internal staff are created by Administration.

### 3.2 Client Dashboard (`/client/*`)
- **SQL Tables & Columns:**
  - `UserAccount`, `Client (User_ID PK/FK, Caddress)`
  - `WorkRequest (WR_ID PK, WRtitle, WRdescription, WRsite_address, WRsubmission_date, WRstatus, Client_id FK)`
  - `ClientQuotation (CQ_ID PK, CQissue_date, CQvalid_until_date, CQproposed_total_amount, QCsummary, QCdecision_status, Admin_id FK, Work_request_id FK)` *(Note exact SQL spellings `QCsummary` and `QCdecision_status`)*
  - `Project (P_ID PK, Pname, Plocation, Papproved_budget, Pstatus, Pcompletion_percent, Pactual_end_date, Ptarget_date, Pstart_date, Leader_eng_id FK, Assignment_date, Client_quotation_id FK)`
  - `ProjectTask (PT_ID..Project_ID)`, `ProjectStock (Project_ID, Material_code, Allocated_Quantity, Consumed_Quantity)`
  - `SiteInspection (SI_ID..P_ID NOT NULL)`, `WorkRequestSiteInspection (SI_ID, WR_ID PK)`
  - `Message (M_ID, Msubject, Mbody, Msent_time, Sender_ID, Recipient_ID)`
  - `Complaint (COM_ID, COMsubject, COMbody, COMsent_date, COMstatus, Comp_User_ID)`
- **Frontend Files:** `src/pages/client/*`, `src/services/domains/{projectService.js,inspectionService.js,taskService.js,inventoryService.js,messageService.js,complaintService.js}`.
- **Required Endpoints (`Pending Backend`):**
  - `GET/POST /api/v1/work-requests`, `PATCH /api/v1/work-requests/{id}`, `POST /api/v1/work-requests/{id}/cancel`
  - `GET /api/v1/quotations`, `POST /api/v1/quotations/{id}/decision` (`{ decision: "Accepted" | "Rejected" }`)
  - `GET /api/v1/projects`, `GET /api/v1/tasks?projectId=...`, `GET /api/v1/inspections?workRequestId=...`, `GET /api/v1/inventory/project-stock?projectId=...`
  - `GET/POST /api/v1/messages`, `GET/POST /api/v1/complaints`
- **Authorization & Validation:** Scope strictly to `Client_id == session.userId`. Quotation acceptance fails (`409`) if expired (`CQvalid_until_date < today`) or if another quotation for the same `Work_request_id` is already `Accepted`. Requests can only be edited/cancelled while `WRstatus = 'Pending'`.
- **Unsupported Features Removed:** Client payments (`/client/payments` shows explicit unsupported notice), pre-project inspection creation (`P_ID = NULL`), inspection confirmation/reschedules, quotation line breakdowns/`revisionNote`/`Changes requested`, `Individual`/`Corporate` client type.

### 3.3 Engineer Dashboard (`/engineer/*`)
- **SQL Tables & Columns:**
  - `UserAccount`, `Engineer (User_ID PK/FK, ENGspecialization, ENGyear_of_exp, ENGsalary)`
  - `Project`, `ProjectTask (PT_ID..Supervisor_eng_id, Project_ID)`, `Worker (User_ID, Wsalary, Wskills, Wavailability, Task_ID NULL, Assignment_date NULL)`
  - `SiteInspection (SI_ID, SIdate, SIdescription, SInotes, SIestimated_cost, SIstatus, Cond_Engineer_ID, Assignment_date, P_ID NOT NULL)`
  - `ProjectStock (Project_ID, Material_code, Allocated_Quantity, Consumed_Quantity)`
  - `ProjectMaterialRequest (PMR_ID, PMRstatus, PMRpriority, PMRdate, PMRnotes, PMRneeded_by_date, Project_ID)` + `ProjectMaterialRequestsMaterial (Project_material_request_id, Material_code, Quantity)`
  - `MaterialTransfer`, `TransferringDetails`, `TransferredMaterials` (read-only incoming/outbound visibility for managed projects)
  - `Message`
- **Frontend Files:** `src/pages/engineer/*`, `src/services/domains/{projectService.js,taskService.js,inspectionService.js,inventoryService.js,messageService.js}`.
- **Required Endpoints (`Pending Backend`):**
  - `GET /api/v1/projects`, `PATCH /api/v1/projects/{id}` (`completionPercent` if authorized by Backend policy)
  - `GET/POST /api/v1/tasks`, `PATCH /api/v1/tasks/{id}/status`, `PATCH /api/v1/workers/{workerId}/assignment` (`{ taskId: int|null, assignmentDate }`)
  - `GET /api/v1/inspections`, `PATCH /api/v1/inspections/{id}` (`notes`, `estimatedCost`, `status`)
  - `GET /api/v1/inventory/project-stock`, `PATCH /api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption`
  - `GET/POST /api/v1/project-material-requests` (multi-line `items`), `GET /api/v1/material-transfers`, `GET/POST /api/v1/messages`
- **Authorization & Validation:**
  - Main Engineer (`Project.Leader_eng_id == me` on `In progress` project) manages project tasks, single-task Worker assignment/release, stock consumption (`0 <= Consumed <= Allocated`), multi-line PMRs (`Needed_by >= Date`), and completion update (`0..100`).
  - Task Supervisor (`ProjectTask.Supervisor_eng_id == me` when NOT Main Engineer) can view task context and update status/description ONLY on their supervised tasks (`403` on project stock/crew/PMR).
  - **`On hold` (`PR-103`) and `Completed` (`PR-104`) projects stay visible but read-only** (`409`/`403` on mutations).
- **Unsupported Features Removed:** `WorkerCompletionReviews`, daily progress report snapshots (`PRG-*` / `proposedCompletion`), material surplus (`SUR-*`), `Reserved_Quantity`, inspection reschedules, `P_ID = NULL` preliminary inspections.

### 3.4 Worker Dashboard (`/worker/*`)
- **SQL Tables & Columns:**
  - `UserAccount`, `Worker (User_ID PK/FK, Wsalary, Wskills, Wavailability, Task_ID NULL FK -> ProjectTask, Assignment_date NULL)`
  - Read-only context from `ProjectTask`, `Project`, `Engineer` (`Supervisor_eng_id`, `Leader_eng_id`)
  - `Message`
- **Frontend Files:** `src/pages/worker/*`, `src/services/domains/{taskService.js,messageService.js}`.
- **Required Endpoints (`Pending Backend`):**
  - `GET /api/v1/tasks?workerUserId={me}` (mapped by `mapWorkerAssignmentView` to `0..1` `assignedTask` + `project` + `supervisor` + `mainEngineer`)
  - `PATCH /api/v1/tasks/{id}/status` (optional `Pending -> In progress` start transition; Workers forbidden from marking `Completed`)
  - `GET/POST /api/v1/messages` (`Msubject` required; Worker UI scopes recipients to assigned `Supervisor_eng_id` and `Leader_eng_id`)
- **Authorization & Validation:** `Worker.Wavailability = 0` (`false`) represents assignment eligibility only and MUST NOT block a worker from viewing or working on their currently assigned task (`Task_ID != null` on an `In progress` project). `On hold` and `Completed` project tasks are strictly read-only.
- **Unsupported Features Removed:** `WorkerDemoSession` cross-portal memory bridge, `demoIdentities.js`, multi-task worker arrays, `WU-*` daily work updates (`/worker/updates` renders schema boundary notice), `OBS-*` obstacles, `CRQ-*` completion review workflow, photo blob attachments, `Worker.years`.

### 3.5 Supplier Dashboard (`/supplier/*`)
- **SQL Tables & Columns:**
  - `UserAccount`, `Supplier (User_ID PK/FK, Stax_reg_no, Srating, Saddress)`
  - `CompanyMaterialRequest (CMR_ID, CMRclosing_date, CMRissue_date, CMR_status, Admin_id, Warehouse_id)` + `CompanyRequestContainsMaterial (CMR_ID, Material_code, Target_unit_price)` + `Warehouse` + `Material`
  - `SupplierOffer (SO_ID, SOsubmission_date, SOstatus, SOvalidity_days, Supplier_id, Company_material_request_id)` + `OfferContainsMaterial (Supplier_offer_id, Material_code, Qty, Unit_Price)`
  - `Payment (PAY_ref PK, PAYamount, PAYdate, PAYstatus, PAYvalidation_link, Supplier_offer_id NOT NULL, Admin_id NOT NULL, Verification_date)` + `PaymentProject (PAY_ref, Project_ID)` (read-only for Supplier)
  - `Message`, `Complaint`
- **Frontend Files:** `src/pages/supplier/*`, `src/services/domains/{procurementService.js,paymentService.js,inventoryService.js,messageService.js,complaintService.js}`.
- **Required Endpoints (`Pending Backend`):**
  - `GET /api/v1/company-material-requests`, `GET/POST /api/v1/supplier-offers?supplierId={me}`
  - `GET /api/v1/payments?supplierId={me}`
  - `GET /api/v1/warehouses`, `GET /api/v1/materials`, `GET/POST /api/v1/messages`, `GET/POST /api/v1/complaints?compUserId={me}`
- **Authorization & Validation:** Server must scope `SupplierOffer`, `Payment`, and `Complaint` strictly to authenticated `Supplier.User_ID`. Suppliers cannot decide offers (`SOstatus`), alter CMRs, or create/verify payments. **`CompanyRequestContainsMaterial` has NO requested `Qty` column** — `Qty > 0` and `Unit_Price >= 0` live on `OfferContainsMaterial` only.

### 3.6 Admin Dashboard (`/admin/*`)
- **SQL Tables & Columns:** All 29 tables across `UserAccount` + 5 subtypes, `WorkRequest`, `SiteInspection`, `WorkRequestSiteInspection`, `ClientQuotation`, `Project`, `ProjectTask`, `Warehouse`, `Material`, `WarehouseMaterial`, `ProjectStock`, `ProjectMaterialRequest`, `ProjectMaterialRequestsMaterial`, `CompanyMaterialRequest`, `CompanyRequestContainsMaterial`, `SupplierOffer`, `OfferContainsMaterial`, `MaterialTransfer`, `TransferringDetails`, `TransferredMaterials`, `Payment`, `PaymentProject`, `Message`, `Complaint`.
- **Frontend Files:** `src/pages/admin/*`, `src/services/domains/*`.
- **Required Endpoints (`Pending Backend`):** Full Admin query & mutation endpoints (`PATCH /api/v1/accounts/{id}/status`, `POST /api/v1/projects`, `POST /api/v1/quotations`, `POST /api/v1/company-material-requests`, `POST /api/v1/supplier-offers/{id}/decision`, `POST /api/v1/material-transfers`, `PATCH /api/v1/material-transfers/{id}/status`, `POST /api/v1/payments`, `PATCH /api/v1/payments/{payRef}/verify`, `PATCH /api/v1/complaints/{id}/status`).
- **Authorization & Business Rules:**
  - Account activation (`Pending -> Active`) and deactivation (`Active -> Inactive`). **Employee termination sets `Uacc_status = 'Inactive'` and NEVER deletes `UserAccount` or historical records**; if the deactivated user is a `Worker`, Backend must atomically set `Task_ID = NULL`, `Assignment_date = NULL`, `Wavailability = 0`.
  - Material transfer execution must update `WarehouseMaterial.Available_Quantity` / `ProjectStock.Allocated_Quantity` atomically inside a DB transaction (never allowing negative balance or `Consumed > Allocated`), with NO `Reserved_Quantity` or `Surplus` columns.
  - Project creation requires an unused `Accepted` `ClientQuotation`.
- **Unsupported Features Removed / Adapted:** `/admin/job-applications` and `/admin/material-surplus` replaced in navigation with `/admin/pending-accounts` and `/admin/material-transfers` (legacy URLs render explicit schema-boundary notices); `Client` payments removed from Finance; `Requested quantity` removed from `CompanyMaterialRequest`; `Category`/`Priority` removed from `Complaints`.

---

## 4. Backend Cutover Verification Checklist

1. Enable CORS for the frontend origin on `http://localhost:5173` / production origin with `AllowCredentials()` matching `credentials: "include"`.
2. Return `ProblemDetails` JSON (`400/422` field dictionary `errors`, `401`, `403`, `404`, `409`) and `MapGet("/api/v1/auth/me", ...)` using the exact `UserAccountDto` shape in `src/services/api/mappers.js`.
3. Point `frontend/.env` `VITE_API_BASE_URL` to ASP.NET Core and launch the app with `?mode=api` or `npm run build && npm run preview` — all six portals will immediately transition from `<WorkspaceGate />` to live API queries without modifying frontend page components.
