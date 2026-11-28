# WASLA Frontend — API Integration Contract

**Backend Status Audited:** `backend/src/WASLA.API/Program.cs` (`.NET 10`) currently exposes **`GET /health` ONLY**. All `/api/v1/*` operational endpoints below are **Pending Backend** and have not been implemented or live-tested yet.

---

## 1. Confirmed Existing Backend Endpoint

| Endpoint | HTTP Method | Status | Observed Behavior |
|---|---|---|---|
| `/health` | `GET` | **Confirmed Implemented** | Mapped by `app.MapHealthChecks("/health")` in `backend/src/WASLA.API/Program.cs` on `http://localhost:5080`. Returns `200 OK` plain text (`Healthy`). |

---

## 2. Transport, Pagination, DTO Naming & Error Conventions

Defined by [`frontend/src/services/api/apiClient.js`](../../frontend/src/services/api/apiClient.js), [`frontend/src/services/domains/serviceRuntime.js`](../../frontend/src/services/domains/serviceRuntime.js), and [`frontend/src/services/api/mappers.js`](../../frontend/src/services/api/mappers.js):

- **Base URL:** `VITE_API_BASE_URL` (default `http://localhost:5080`).
- **Headers & Credentials:**
  - `Accept: application/json, application/problem+json`
  - `Content-Type: application/json` (when sending a request body)
  - `credentials: "include"` on every `/api/v1/*` call (supports HttpOnly session cookies cleanly; requires CORS `AllowCredentials()` with explicit origin).
- **Pagination Response Shape:** Every list endpoint may return either:
  - Recommended envelope: `{ "items": [ ... ], "total": 42, "page": 1, "pageSize": 20 }`
  - Or a plain JSON array `[ ... ]` (normalized via `normalizePage()`).
- **DTO Property Naming:** `mappers.js` accepts **either** SQL column names (`User_ID`, `Uname`, `QCdecision_status`, `P_ID`, `PAY_ref`) **or** camelCase JSON properties (`userId`, `name`, `decisionStatus`, `id`/`pId`, `payRef`). Consistent camelCase JSON is recommended for ASP.NET Core DTOs.
- **Error Envelope (ASP.NET Core `ProblemDetails`):**
  ```json
  {
    "type": "https://tools.ietf.org/html/rfc9110#section-15.5.1",
    "title": "Validation failed",
    "status": 422,
    "detail": "Approved budget must be 0 or greater.",
    "traceId": "00-...",
    "errors": {
      "approvedBudget": ["Approved budget must be 0 or greater."]
    }
  }
  ```
- **HTTP Status Handling in `apiClient.js`:**
  - `200` / `201`: Parsed JSON response (or text if non-JSON).
  - `204 No Content`: Returns `null`.
  - `401 Unauthorized`: Throws `SessionExpiredError`, fires global `onSessionExpired` listeners, clears `AuthContext`, and prompts re-authentication.
  - `403 Forbidden`: Throws `ApiError` (`status: 403`) — used for role mismatch, record ownership denial, or `Pending`/`Inactive` account denial.
  - `400` / `409` / `422` / `500` / JSON `404`: Throws `ApiError` with `status`, `title`, `detail`, `fieldErrors`, `traceId`.
  - `501` / non-JSON `404` / network failure: Throws `PendingBackendError` (`isPendingBackend = true`) so UI renders an honest unavailable state without faking success or falling back to demo data.

> **Security Note on Actor Identifiers in Request Bodies:** Some existing frontend service calls include `senderId`, `compUserId`, `supplierId`, or `adminId` in JSON bodies because local preview validation shares the same input validators. **The Backend MUST derive and enforce the authenticated user ID from the server session** and never trust client-supplied actor IDs.

---

## 3. Domain Endpoint Specifications (All `/api/v1/*` Are `Pending Backend`)

Status tags used below:
- **Wired in Frontend (`Pending Backend`)**: Service method already exists in `frontend/src/services/domains/*.js` and invokes this exact path.
- **Proposed Requirement (`Pending Backend` + Frontend Wiring)**: Required by UI workflows or handoff parity, not yet wired in a domain service method.

---

### 3.1 Authentication (`authService.js`)

| Operation | Method & Path | Status | Auth / Role | SQL Entities |
|---|---|---|---|---|
| Sign in | `POST /api/v1/auth/sign-in` | Wired in Frontend (`Pending Backend`) | Public; reject `Pending`/`Inactive` (`403`) | `UserAccount` + subtype (`Administrator`/`Engineer`/`Client`/`Supplier`/`Worker`) |
| Register Client | `POST /api/v1/auth/register/client` | Wired in Frontend (`Pending Backend`) | Public | `UserAccount` (`Uacc_status='Pending'`), `Client` |
| Register Supplier | `POST /api/v1/auth/register/supplier` | Wired in Frontend (`Pending Backend`) | Public | `UserAccount` (`Uacc_status='Pending'`), `Supplier` |
| Current session | `GET /api/v1/auth/me` | Wired in Frontend (`Pending Backend`) | Authenticated (`Active`) | `UserAccount` + 1:1 subtype |
| Sign out | `POST /api/v1/auth/sign-out` | Wired in Frontend (`Pending Backend`) | Authenticated | Session store / cookie |
| Password recovery | `POST /api/v1/auth/forgot-password` | Proposed (Schema/Auth decision needed) | Public | Requires Backend reset mechanism (no token table in `schema.txt`) |
| Change password | `POST /api/v1/auth/change-password` | Proposed (Settings UI currently informational) | Authenticated (`Active`) | `UserAccount.Upassword` |

- **Sign In Request:** `{ "email": "string (<=254)", "password": "string (non-empty)", "rememberMe": true }`
- **Sign In Response (`200`):** `{ "user": UserAccountDto, "expiresAt": "ISO-8601 | null" }` (or bare `UserAccountDto`). Return `401` for invalid credentials and `403` with clear `detail` when `Uacc_status` is `Pending` or `Inactive`.
- **Register Client Request:** `{ "name": "string (<=150)", "email": "string (<=254)", "password": "string (10-128, >=1 letter & >=1 digit)", "phone": "string (<=20) | null", "address": "string (<=500)" }` -> Response (`201`): `{ "userId": int, "accStatus": "Pending", "role": "Client" }`. Return `409` on duplicate `Uemail`.
- **Register Supplier Request:** `{ "name": "string (<=150)", "email": "string (<=254)", "password": "string (10-128, >=1 letter & >=1 digit)", "phone": "string (<=20) | null", "taxRegNo": "string (<=50)", "address": "string (<=500)" }` -> Response (`201`): `{ "userId": int, "accStatus": "Pending", "role": "Supplier" }`. Return `409` on duplicate `Uemail`.
- **Canonical `UserAccountDto`:**
  ```json
  {
    "userId": 3,
    "name": "Omar Sami",
    "phone": "+201001110003",
    "email": "omar.sami@wasla.example",
    "createdAt": "2026-09-10T09:00:00Z",
    "accStatus": "Active",
    "role": "Engineer",
    "administrator": null,
    "engineer": { "specialization": "Structural", "yearsOfExp": 9, "salary": 28000 },
    "client": null,
    "supplier": null,
    "worker": null
  }
  ```

---

### 3.2 Accounts (`accountService.js`)

| Operation | Method & Path | Status | Query / Body | Auth / Role | SQL Entities |
|---|---|---|---|---|---|
| List accounts | `GET /api/v1/accounts` | Wired in Frontend (`Pending Backend`) | Query: `role?`, `status?`, `q?`, `page=1`, `pageSize=20` | `Administrator` (full directory); scoped lookups for `Engineer` (`Worker`/`Engineer` contacts) and `Supplier` (`Administrator` contacts) | `UserAccount` + 5 subtypes |
| Update account status | `PATCH /api/v1/accounts/{userId}/status` | Wired in Frontend (`Pending Backend`) | Body: `{ "status": "Active" \| "Inactive" \| "Pending" }` | `Administrator` | `UserAccount`, `Worker` |
| Provision internal staff | `POST /api/v1/accounts/staff` | Proposed Requirement | Body: `{ role: "Administrator"\|"Engineer"\|"Worker", name, email, phone?, password, ...subtypeFields }` | `Administrator` | `UserAccount` + `Administrator` / `Engineer` / `Worker` |

- **Validation & Business Rules:**
  - `PATCH /api/v1/accounts/{userId}/status`: Never hard-delete `UserAccount` on termination. When deactivating (`Inactive`) a `Worker`, atomically clear `Worker.Task_ID = NULL`, `Worker.Assignment_date = NULL`, and set `Worker.Wavailability = 0`.
  - Never return `Upassword` in any response DTO.

---

### 3.3 Clients — Work Requests & Quotations (`projectService.js`)

| Operation | Method & Path | Status | Query / Body | Response | Auth / Role | SQL Entities |
|---|---|---|---|---|---|---|
| List work requests | `GET /api/v1/work-requests` | Wired in Frontend (`Pending Backend`) | Query: `clientId?`, `status?`, `q?`, `page=1`, `pageSize=20` | `Page<WorkRequestDto>` | `Client` (own only), `Administrator` (all) | `WorkRequest`, `Client` |
| Create work request | `POST /api/v1/work-requests` | Wired in Frontend (`Pending Backend`) | Body: `{ "title", "description", "siteAddress" }` | `WorkRequestDto` | `Client` (`Active`) | `WorkRequest` |
| Update work request | `PATCH /api/v1/work-requests/{id}` | Proposed Requirement | Body: `{ "title?", "description?", "siteAddress?" }` | `WorkRequestDto` | `Client` (own, `Pending` & unquoted) | `WorkRequest` |
| Cancel work request | `POST /api/v1/work-requests/{id}/cancel` | Proposed Requirement | Body: `{}` | `WorkRequestDto` (`WRstatus="Cancelled"`) | `Client` (own, `Pending` & unquoted) | `WorkRequest` |
| Decide work request | `POST /api/v1/work-requests/{wrId}/decision` | Wired in Frontend (`Pending Backend`) | Body: `{ "status": "Approved" \| "Rejected" }` | `WorkRequestDto` | `Administrator` | `WorkRequest` |
| List client quotations | `GET /api/v1/quotations` | Wired in Frontend (`Pending Backend`) | Query: `workRequestId?`, `status?`, `page=1`, `pageSize=20` | `Page<ClientQuotationDto>` | `Client` (own requests), `Administrator` | `ClientQuotation`, `WorkRequest` |
| Create quotation | `POST /api/v1/quotations` | Wired in Frontend (`Pending Backend`) | Body: `{ "workRequestId", "issueDate", "validUntilDate", "proposedTotalAmount", "summary" }` | `ClientQuotationDto` | `Administrator` | `ClientQuotation` |
| Client decide quotation | `POST /api/v1/quotations/{cqId}/decision` | Wired in Frontend (`Pending Backend`) | Body: `{ "decision": "Accepted" \| "Rejected" }` | `ClientQuotationDto` | `Client` (owner of `WorkRequest`) | `ClientQuotation` |

- **Validation & Business Rules:**
  - `WRtitle <= 200`, `WRsite_address <= 500`, `WRdescription` required.
  - `CQvalid_until_date >= CQissue_date`, `CQproposed_total_amount >= 0`.
  - Accepting a quotation MUST fail with `409` if `CQvalid_until_date < today`, if `QCdecision_status != 'Pending'`, or if another quotation for the same `Work_request_id` is already `Accepted`.
  - Note: Client edit/cancel actions are explicitly rejected in `ClientApiShell` with `PendingBackendError` until `PATCH /api/v1/work-requests/{id}` and `POST /api/v1/work-requests/{id}/cancel` exist.

---

### 3.4 Projects (`projectService.js`)

| Operation | Method & Path | Status | Query / Body | Response | Auth / Role | SQL Entities |
|---|---|---|---|---|---|---|
| List projects | `GET /api/v1/projects` | Wired in Frontend (`Pending Backend`) | Query: `status?`, `page=1`, `pageSize=20` | `Page<ProjectDto>` | `Administrator` (all), `Client` (own accepted quote), `Engineer` (`Leader_eng_id` or task supervisor), `Worker` (assigned task's project) | `Project`, `ClientQuotation`, `WorkRequest` |
| Get project detail | `GET /api/v1/projects/{id}` | Proposed Requirement | — | `ProjectDto` (+ optional tasks/stock/team) | Role-scoped | `Project`, `ProjectTask`, `ProjectStock` |
| Create project | `POST /api/v1/projects` | Wired in Frontend (`Pending Backend`) | Body: `{ "clientQuotationId", "name", "location", "approvedBudget", "status", "completionPercent", "startDate", "targetDate", "actualEndDate", "leaderEngId", "assignmentDate" }` | `ProjectDto` | `Administrator` | `Project`, `ClientQuotation`, `Engineer` |
| Update project | `PATCH /api/v1/projects/{projectId}` | Wired in Frontend (`Pending Backend`) | Body: `{ "status?", "completionPercent?", "actualEndDate?" }` | `ProjectDto` | `Administrator` (full), `Engineer` (`Leader_eng_id` on `In progress` project for `completionPercent` if enabled by Backend policy) | `Project` |

- **Validation & Business Rules:**
  - `Pname <= 200`, `Plocation <= 500`, `Papproved_budget >= 0`, `0 <= Pcompletion_percent <= 100`, `Ptarget_date >= Pstart_date`, `Pactual_end_date IS NULL OR Pactual_end_date >= Pstart_date`.
  - Creating a project requires an `Accepted` `ClientQuotation` not already linked to another `Project` (`409` otherwise).
  - `On hold` and `Completed` projects are read-only for operational mutations (`409` / `403`).

---

### 3.5 Tasks & Worker Assignments (`taskService.js`)

| Operation | Method & Path | Status | Query / Body | Response | Auth / Role | SQL Entities |
|---|---|---|---|---|---|---|
| List project tasks | `GET /api/v1/tasks` | Wired in Frontend (`Pending Backend`) | Query: `projectId?`, `supervisorEngId?`, `status?`, `page=1`, `pageSize=20` | `Page<ProjectTaskDto>` (include assigned `workers` derived from `Worker.Task_ID`) | `Administrator`, `Engineer` (`Leader_eng_id` / `Supervisor_eng_id`), `Client` (own project read-only) | `ProjectTask`, `Worker`, `Project` |
| Get worker single assignment | `GET /api/v1/tasks?workerUserId={id}` *(see Contract Note below)* | Wired in Frontend (`Pending Backend`) | Query: `workerUserId` | `{ worker, assignedTask, project, supervisor, mainEngineer, isReadOnly }` | `Worker` (own session only) | `Worker`, `ProjectTask`, `Project`, `Engineer` |
| Create task | `POST /api/v1/tasks` | Wired in Frontend (`Pending Backend`) | Body: `{ "projectId", "name", "description", "startDate", "deadlineDate", "taskStatus", "supervisorEngId" }` | `ProjectTaskDto` | `Administrator`, Project `Leader_eng_id` (`Pstatus = 'In progress'`) | `ProjectTask` |
| Update task status | `PATCH /api/v1/tasks/{taskId}/status` | Wired in Frontend (`Pending Backend`) | Body: `{ "taskStatus": "Pending" \| "In progress" \| "Completed" }` | `ProjectTaskDto` | `Administrator`, `Leader_eng_id`, `Supervisor_eng_id`, or assigned `Worker` (**Worker only allowed `Pending -> In progress`; NEVER `Completed`**) | `ProjectTask`, `Project` |
| Update task details | `PATCH /api/v1/tasks/{taskId}` | Proposed Requirement | Body: `{ "taskStatus?", "description?", "deadlineDate?", "supervisorEngId?" }` | `ProjectTaskDto` | `Administrator`, `Leader_eng_id`, `Supervisor_eng_id` (status/description only) | `ProjectTask` |
| Assign / release worker | `PATCH /api/v1/workers/{workerUserId}/assignment` | Wired in Frontend (`Pending Backend`) | Body: `{ "taskId": int \| null, "assignmentDate": "YYYY-MM-DD" \| null }` | `UserAccountDto` (`Worker`) | `Administrator`, Project `Leader_eng_id` (`Pstatus = 'In progress'`) | `Worker`, `ProjectTask` |

- **Contract Alignment Note (`GET /api/v1/tasks?workerUserId=`):** `WorkerApiShell` currently expects `taskService.getWorkerAssignment` to return a composite assignment object `{ worker, assignedTask, project, supervisor, mainEngineer, isReadOnly }` from `GET /api/v1/tasks?workerUserId={id}`, while `listTasks` expects `Page<ProjectTaskDto>` from `GET /api/v1/tasks`. Backend and Frontend should align on either returning the composite payload when `workerUserId` is queried or introducing a dedicated `GET /api/v1/workers/me/assignment` route.
- **Validation & Business Rules:** `PTname <= 200`, `PTdeadline_date >= PTstart_date`. Assigning a non-null `taskId` requires `Worker` `Uacc_status = 'Active'` and `Wavailability = 1` (unless releasing with `taskId: null`, which sets `Assignment_date = NULL` and `Wavailability = 1`). Reject task mutations on `On hold` or `Completed` projects (`409`).

---

### 3.6 Site Inspections (`inspectionService.js`)

| Operation | Method & Path | Status | Query / Body | Response | Auth / Role | SQL Entities |
|---|---|---|---|---|---|---|
| List inspections | `GET /api/v1/inspections` | Wired in Frontend (`Pending Backend`) | Query: `projectId?`, `workRequestId?`, `condEngineerId?`, `status?`, `page=1`, `pageSize=20` | `Page<SiteInspectionDto>` (with `workRequestIds: int[]`) | `Administrator`, `Engineer` (`Cond_Engineer_ID` or `Leader_eng_id`), `Client` (own requests read-only) | `SiteInspection`, `WorkRequestSiteInspection`, `Project` |
| Create inspection | `POST /api/v1/inspections` | Wired in Frontend (`Pending Backend`) | Body: `{ "projectId", "condEngineerId", "assignmentDate", "date", "description", "notes", "estimatedCost", "status", "workRequestIds": [] }` | `SiteInspectionDto` | `Administrator` | `SiteInspection`, `WorkRequestSiteInspection` |
| Update / complete inspection | `PATCH /api/v1/inspections/{siId}` | Wired in Frontend (`Pending Backend`) | Body: `{ "notes?", "estimatedCost?", "status?" }` | `SiteInspectionDto` | `Administrator`, assigned `Cond_Engineer_ID` (on `In progress` project) | `SiteInspection`, `Project` |

- **Validation & Business Rules:** `SiteInspection.P_ID` is **`NOT NULL`** — pre-project inspections without an existing `Project` are invalid (`400`/`422`). `SIestimated_cost >= 0`. Reject mutations if linked `Project` is `On hold` or `Completed` (`409`).

---

### 3.7 Inventory — Warehouses, Materials, Stock, PMRs & Transfers (`inventoryService.js`)

| Operation | Method & Path | Status | Query / Body | Response | Auth / Role | SQL Entities |
|---|---|---|---|---|---|---|
| List warehouses | `GET /api/v1/warehouses` | Wired in Frontend (`Pending Backend`) | — | `Page<WarehouseDto>` | `Administrator`, `Supplier`, `Engineer` | `Warehouse` |
| List materials | `GET /api/v1/materials` | Wired in Frontend (`Pending Backend`) | — | `Page<MaterialDto>` | `Administrator`, `Engineer`, `Supplier` | `Material` |
| List warehouse stock | `GET /api/v1/inventory/warehouse-stock` | Wired in Frontend (`Pending Backend`) | Query: `warehouseId?`, `materialCode?` | `Page<WarehouseStockDto>` | `Administrator` | `WarehouseMaterial` |
| List project stock | `GET /api/v1/inventory/project-stock` | Wired in Frontend (`Pending Backend`) | Query: `projectId?`, `materialCode?` | `Page<ProjectStockDto>` | `Administrator`, `Engineer` (`Leader_eng_id`), `Client` (own project read-only) | `ProjectStock` |
| Log stock consumption | `PATCH /api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | Wired in Frontend (`Pending Backend`) | Body: `{ "consumedQuantity": decimal }` | `ProjectStockDto` | Project `Leader_eng_id` (`In progress` project), `Administrator` | `ProjectStock`, `Project` |
| List project material requests | `GET /api/v1/project-material-requests` | Wired in Frontend (`Pending Backend`) | Query: `projectId?`, `status?` | `Page<ProjectMaterialRequestDto>` (with inline `items`) | `Administrator`, `Engineer` (`Leader_eng_id`) | `ProjectMaterialRequest`, `ProjectMaterialRequestsMaterial` |
| Create PMR | `POST /api/v1/project-material-requests` | Wired in Frontend (`Pending Backend`) | Body: `{ "projectId", "priority", "date", "neededByDate", "notes", "items": [{ "materialCode", "quantity" }] }` | `ProjectMaterialRequestDto` | `Engineer` (`Leader_eng_id`, `In progress` project) | `ProjectMaterialRequest`, `ProjectMaterialRequestsMaterial` |
| Update PMR status | `PATCH /api/v1/project-material-requests/{pmrId}/status` | Proposed Requirement | Body: `{ "status" }` | `ProjectMaterialRequestDto` | `Administrator` | `ProjectMaterialRequest` |
| List material transfers | `GET /api/v1/material-transfers` | Wired in Frontend (`Pending Backend`) | Query: `projectId?`, `warehouseId?`, `status?` | `Page<MaterialTransferDto>` (with inline `details` & `items`) | `Administrator`, `Engineer` (own projects read-only) | `MaterialTransfer`, `TransferringDetails`, `TransferredMaterials` |
| Create material transfer | `POST /api/v1/material-transfers` | Wired in Frontend (`Pending Backend`) | Body: `{ "type", "adminId", "sourceProjectId", "destinationProjectId", "involvedWarehouseId", "items": [{ "materialCode", "quantity" }] }` | `MaterialTransferDto` | `Administrator` | `MaterialTransfer`, `TransferringDetails`, `TransferredMaterials` |
| Update transfer status | `PATCH /api/v1/material-transfers/{mtId}/status` | Wired in Frontend (`Pending Backend`) | Body: `{ "status": "Approved" \| "Dispatched" \| "Received" \| "Rejected" }` | `MaterialTransferDto` | `Administrator` | `MaterialTransfer`, `WarehouseMaterial`, `ProjectStock` |

- **Validation & Business Rules:**
  - **No `Reserved_Quantity` or `Surplus` columns exist.**
  - `ProjectStock`: `0 <= Consumed_Quantity <= Allocated_Quantity` (`DECIMAL(18,3)`).
  - `PMRneeded_by_date >= PMRdate`; `items` non-empty, unique `Material_code`, `Quantity > 0`.
  - Material transfer fulfillment MUST update `WarehouseMaterial.Available_Quantity` and `ProjectStock.Allocated_Quantity` inside an atomic SQL transaction (never allowing negative balance or `Allocated < Consumed`).

---

### 3.8 Procurement — Company Material Requests (`procurementService.js`)

| Operation | Method & Path | Status | Query / Body | Response | Auth / Role | SQL Entities |
|---|---|---|---|---|---|---|
| List CMRs | `GET /api/v1/company-material-requests` | Wired in Frontend (`Pending Backend`) | Query: `status?`, `warehouseId?` | `Page<CompanyMaterialRequestDto>` (with inline `items`) | `Administrator`, `Supplier` | `CompanyMaterialRequest`, `CompanyRequestContainsMaterial` |
| Create CMR | `POST /api/v1/company-material-requests` | Wired in Frontend (`Pending Backend`) | Body: `{ "warehouseId", "adminId", "issueDate", "closingDate", "items": [{ "materialCode", "targetUnitPrice" }] }` | `CompanyMaterialRequestDto` | `Administrator` | `CompanyMaterialRequest`, `CompanyRequestContainsMaterial` |

- **Critical Schema Rule:** `CompanyRequestContainsMaterial` stores `Target_unit_price >= 0` **ONLY**. Do **NOT** require or accept requested quantities (`Qty`) on CMR lines. `CMRclosing_date IS NULL OR CMRclosing_date >= CMRissue_date`.

---

### 3.9 Supplier Offers (`procurementService.js`)

| Operation | Method & Path | Status | Query / Body | Response | Auth / Role | SQL Entities |
|---|---|---|---|---|---|---|
| List supplier offers | `GET /api/v1/supplier-offers` | Wired in Frontend (`Pending Backend`) | Query: `companyMaterialRequestId?`, `supplierId?`, `status?` | `Page<SupplierOfferDto>` (with inline `items`) | `Administrator` (all), `Supplier` (own only) | `SupplierOffer`, `OfferContainsMaterial` |
| Submit supplier offer | `POST /api/v1/supplier-offers` | Wired in Frontend (`Pending Backend`) | Body: `{ "supplierId", "companyMaterialRequestId", "validityDays", "items": [{ "materialCode", "qty", "unitPrice" }] }` | `SupplierOfferDto` | `Supplier` (`Active`) | `SupplierOffer`, `OfferContainsMaterial` |
| Decide supplier offer | `POST /api/v1/supplier-offers/{soId}/decision` | Wired in Frontend (`Pending Backend`) | Body: `{ "status": "Accepted" \| "Rejected" }` | `SupplierOfferDto` | `Administrator` | `SupplierOffer`, `CompanyMaterialRequest` |

- **Validation & Business Rules:** `SOvalidity_days` integer `>= 0`; unique `Material_code` per offer; every line must exist on the parent CMR; `Qty > 0`; `Unit_Price >= 0`. Reject offers against closed/expired CMRs (`409`). Suppliers cannot decide their own offers (`403`).

---

### 3.10 Payments (`paymentService.js`)

| Operation | Method & Path | Status | Query / Body | Response | Auth / Role | SQL Entities |
|---|---|---|---|---|---|---|
| List payments | `GET /api/v1/payments` | Wired in Frontend (`Pending Backend`) | Query: `supplierOfferId?`, `projectId?`, `status?` | `Page<PaymentDto>` (with optional `projectId`) | `Administrator` (all), `Supplier` (own offers only) | `Payment`, `PaymentProject`, `SupplierOffer` |
| Record payment | `POST /api/v1/payments` | Wired in Frontend (`Pending Backend`) | Body: `{ "payRef", "amount", "date", "supplierOfferId", "adminId", "validationLink", "projectId" }` | `PaymentDto` | `Administrator` | `Payment`, `PaymentProject` |
| Verify / reject payment | `PATCH /api/v1/payments/{payRef}/verify` | Wired in Frontend (`Pending Backend`) | Body: `{ "status": "Verified" \| "Rejected" }` | `PaymentDto` | `Administrator` | `Payment` |

- **Critical Schema Rule:** `Payment` is strictly for **`SupplierOffer` payments** (`Supplier_offer_id NOT NULL`, `Admin_id NOT NULL`). `PAY_ref` (`<= 100`) is the primary key (URL-encoded in path); `PAYamount >= 0`; `PAYvalidation_link <= 2048` (optional URL); `PaymentProject` links `0..1` `Project_ID`. Client payments do not exist in `schema.txt`.

---

### 3.11 Messages (`messageService.js`)

| Operation | Method & Path | Status | Query / Body | Response | Auth / Role | SQL Entities |
|---|---|---|---|---|---|---|
| List messages | `GET /api/v1/messages` | Wired in Frontend (`Pending Backend`) | Query: `counterpartyUserId?` | `Page<MessageDto>` | Authenticated (`Sender_ID == me OR Recipient_ID == me`) | `dbo.[Message]` |
| Send message | `POST /api/v1/messages` | Wired in Frontend (`Pending Backend`) | Body: `{ "senderId", "recipientId", "subject", "body" }` | `MessageDto` | Authenticated (`Active`) | `dbo.[Message]` |

- **Validation & Business Rules:** `Msubject` is **`NOT NULL`** (`<= 255`); `Mbody` required; `Sender_ID !== Recipient_ID`. Frontend groups flat `Message` rows into virtual counterparty threads via `groupMessagesIntoThreads()`. Returning sender/recipient display names (or exposing a lightweight contacts endpoint) avoids `USR-{id}` fallback labels in thread headers.

---

### 3.12 Complaints (`complaintService.js`)

| Operation | Method & Path | Status | Query / Body | Response | Auth / Role | SQL Entities |
|---|---|---|---|---|---|---|
| List complaints | `GET /api/v1/complaints` | Wired in Frontend (`Pending Backend`) | Query: `status?` | `Page<ComplaintDto>` | Authenticated (own only), `Administrator` (all) | `Complaint` |
| Submit complaint | `POST /api/v1/complaints` | Wired in Frontend (`Pending Backend`) | Body: `{ "compUserId", "subject", "body" }` | `ComplaintDto` | Authenticated (`Active`) | `Complaint` |
| Update complaint status | `PATCH /api/v1/complaints/{comId}/status` | Wired in Frontend (`Pending Backend`) | Body: `{ "status": "Open" \| "Resolved" }` | `ComplaintDto` | `Administrator` | `Complaint` |

- **Validation & Business Rules:** `COMsubject <= 255`, `COMbody` required. `Complaint` has no `category`, `priority`, or `resolution` columns in `schema.txt`.
