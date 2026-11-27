# WASLA Frontend — API Integration Requirements (Phase 0 & Phase 2 Boundary)

**Document Owner:** WASLA Frontend Team
**Backend Repository State Observed:** `backend/src/WASLA.API/Program.cs` currently exposes **only** `GET /health` (`/health` returning `200 OK` `Healthy`).
**Verification Status:** All `/api/v1/*` operational endpoints below are **Pending Backend**. The React frontend must NOT simulate server persistence or silently fall back to demo fixtures in production.

---

## 1. Existing Verified Backend Endpoint

| Purpose | Method & Path | Status | Verification Notes |
|---|---|---|---|
| Process health check | `GET /health` | **Implemented in Backend scaffold** | Mapped via `app.MapHealthChecks("/health")` in `backend/src/WASLA.API/Program.cs` (`http://localhost:5080/health`). Returns `200 OK` (`Healthy`). |

---

## 2. Frontend Transport & Security Expectations

1. **Base Origin:** Configured via `VITE_API_BASE_URL` (default `http://localhost:5080` from `frontend/src/services/demoConfig.js`).
2. **Error Format (ASP.NET Core `ProblemDetails`):**
   - Expected JSON envelope: `{ type?, title, status, detail?, instance?, traceId?, errors?: Record<string, string[]> }`.
   - `400` / `422`: Validation or SQL constraint failure -> map `errors` to field-level messages while preserving form inputs.
   - `401`: Unauthenticated or expired session -> emit global `SessionExpiredError` and return user cleanly to Sign In (`Uacc_status = 'Active'` check).
   - `403`: Role subtype / record ownership denied, or account `Pending` / `Inactive`.
   - `404` / `501` (or network connection error to unimplemented `/api/v1/*`): Treated honestly by `apiClient` as `PendingBackendError` or record-not-found (`404` with ProblemDetails), never masked with demo data in production.
   - `409`: Business-state or concurrency conflict (e.g., duplicate `Uemail`, accepting a quotation with an already-accepted sibling, `Worker` deactivated/unavailable).
3. **Authentication Contract (Pending Backend Confirmation):**
   - Frontend avoids hardcoding a specific token header format (`Bearer` vs HttpOnly cookie). `apiClient` sends `credentials: "include"` so cookie sessions work cleanly and remains extensible if Backend returns a session contract.
   - Passwords (`Upassword`) are NEVER stored in React global state, `localStorage`, error logs, or DTO view models.
   - `UserAccount.Uacc_status` (`Active`, `Inactive`, `Pending`) and role resolution (`Administrator`, `Engineer`, `Client`, `Supplier`, `Worker`) MUST be asserted server-side on every protected endpoint; frontend routing checks are presentation guards only.
4. **Pagination & Query Envelope:**
   - Standard list params: `{ page, pageSize, q, status, sort }`.
   - Standard response shape: `{ items: T[], total: number, page: number, pageSize: number }` (or plain array normalized cleanly by the frontend service layer).

---

## 3. Proposed Frontend API Requirements (All `Pending Backend`)

### 3.1 Authentication & Account Lifecycle (`/api/v1/auth`, `/api/v1/accounts`)

| Operation | Method & Proposed Route | Request DTO (SQL-Aligned) | Response DTO | Auth / Role Policy | Validation & Error Expectations |
|---|---|---|---|---|---|
| Sign in | `POST /api/v1/auth/sign-in` | `{ email, password, rememberMe }` | `{ user: UserAccountDto, expiresAt? }` | Public; denies `Inactive` (`403`) & `Pending` (`403`) | Validates non-empty email/password; `401` invalid credentials; `403` Pending/Inactive |
| Register Client | `POST /api/v1/auth/register/client` | `{ name, email, password, phone?, address }` (`Caddress` required) | `{ userId, accStatus: "Pending" \| "Active" }` | Public | `Uname <= 150`, `Uemail <= 254`, `Uphone_number <= 20`, `Caddress <= 500`; `409` duplicate email |
| Register Supplier | `POST /api/v1/auth/register/supplier` | `{ name, email, password, phone?, taxRegNo, address }` | `{ userId, accStatus: "Pending" }` | Public | Requires `Stax_reg_no <= 50`, `Saddress <= 500`; `409` duplicate email |
| Current session | `GET /api/v1/auth/me` | — | `UserAccountDto` (includes resolved `role` + subtype summary) | Authenticated (`Active`) | `401` if unauthenticated/expired |
| Sign out | `POST /api/v1/auth/sign-out` | — | `204 No Content` | Authenticated | Clears server session/cookie |
| List accounts | `GET /api/v1/accounts` | Query: `role?`, `status?`, `q?`, `page`, `pageSize` | `Page<UserAccountDto>` | `Administrator` | Supports filtering by `Active \| Pending \| Inactive` and subtype |
| Create staff/admin user | `POST /api/v1/accounts/staff` | `{ role: "Administrator" \| "Engineer" \| "Worker", name, email, phone?, password, ...subtypeFields }` | `UserAccountDto` | `Administrator` | Enforces subtype NOT NULL fields (`Atitle/Adepartment/Asalary`, `ENGspecialization/ENGyear_of_exp/ENGsalary`, `Wsalary/Wskills/Wavailability`) |
| Update account status | `PATCH /api/v1/accounts/{userId}/status` | `{ status: "Active" \| "Inactive" \| "Pending" }` | `UserAccountDto` | `Administrator` | **Termination rule:** Staff termination sets `Inactive` (if `Worker`, clears `Task_ID`/`Assignment_date` & `Wavailability=0`) without hard-deleting FKs |

### 3.2 Work Requests, Client Quotations & Projects (`/api/v1/work-requests`, `/quotations`, `/projects`)

| Operation | Method & Proposed Route | Request DTO (SQL-Aligned) | Response DTO | Auth / Role Policy | Validation & Error Expectations |
|---|---|---|---|---|---|
| List work requests | `GET /api/v1/work-requests` | Query: `status?`, `clientId?`, `q?`, `page`, `pageSize` | `Page<WorkRequestDto>` | `Client` (own), `Administrator` (all) | Scoped by server session `Client_id` for Clients |
| Create work request | `POST /api/v1/work-requests` | `{ title, description, siteAddress }` | `WorkRequestDto` | `Client` (`Active`) | `WRtitle <= 200`, `WRsite_address <= 500`, `WRdescription` required |
| Update / cancel request | `PATCH /api/v1/work-requests/{id}` / `POST .../cancel` | `{ title?, description?, siteAddress? }` | `WorkRequestDto` | `Client` (own, `WRstatus = 'Pending'`) | `409` if already quoted or decided |
| Decide work request | `POST /api/v1/work-requests/{id}/decision` | `{ status: "Approved" \| "Rejected" }` | `WorkRequestDto` | `Administrator` | `409` if not `Pending` |
| List quotations | `GET /api/v1/quotations` | Query: `workRequestId?`, `status?`, `page`, `pageSize` | `Page<ClientQuotationDto>` | `Client` (own requests), `Administrator` | `QCsummary`, `QCdecision_status`, `CQproposed_total_amount` |
| Create quotation | `POST /api/v1/quotations` | `{ workRequestId, issueDate, validUntilDate, proposedTotalAmount, summary? }` | `ClientQuotationDto` | `Administrator` | Checks `validUntilDate >= issueDate`, `amount >= 0`, approved `WorkRequest` |
| Client decide quote | `POST /api/v1/quotations/{id}/decision` | `{ decision: "Accepted" \| "Rejected" }` | `ClientQuotationDto` | `Client` (owner of `WorkRequest`) | `409` if expired (`CQvalid_until_date < today`) or sibling already `Accepted` |
| List / detail projects | `GET /api/v1/projects`, `GET /api/v1/projects/{id}` | Query: `status?`, `q?`, `page`, `pageSize` | `Page<ProjectDto>` / `ProjectDetailDto` | `Administrator` (all), `Client` (own quotes), `Engineer` (`Leader_eng_id` or task supervisor), `Worker` (assigned task's project) | Role-scoped visibility on server |
| Create project | `POST /api/v1/projects` | `{ clientQuotationId, name, location, approvedBudget, startDate, targetDate, leaderEngId, assignmentDate }` | `ProjectDto` | `Administrator` | Requires `ClientQuotation.QCdecision_status = 'Accepted'` not yet linked to a `Project`; `targetDate >= startDate` |
| Update project status / % | `PATCH /api/v1/projects/{id}` | `{ status?, completionPercent?, actualEndDate? }` | `ProjectDto` | `Administrator` (or authorized `Leader_eng_id` for completion if policy grants) | `completionPercent` `0..100`; `actualEndDate >= startDate` |

### 3.3 Project Tasks, Worker Assignments & Site Inspections (`/api/v1/tasks`, `/inspections`)

| Operation | Method & Proposed Route | Request DTO (SQL-Aligned) | Response DTO | Auth / Role Policy | Validation & Error Expectations |
|---|---|---|---|---|---|
| List project tasks | `GET /api/v1/tasks` | Query: `projectId?`, `supervisorEngId?`, `status?` | `Page<ProjectTaskDto>` (with assigned `Workers[]` via `Worker.Task_ID`) | `Administrator`, `Engineer` (`Leader_eng_id` / `Supervisor_eng_id`), `Client` (own project read-only), `Worker` (own `Task_ID` only) | Enforces `Worker.Task_ID` (`0..1`) & Main vs Supervisor isolation |
| Create / update task | `POST /api/v1/tasks`, `PATCH /api/v1/tasks/{id}` | `{ projectId, name, description?, startDate, deadlineDate, taskStatus?, supervisorEngId }` | `ProjectTaskDto` | `Administrator`, Project `Leader_eng_id` (`Pstatus = 'In progress'`); `Supervisor_eng_id` may update status/description on own task | `PTdeadline_date >= PTstart_date`; `409` if project `On hold` or `Completed` |
| Assign/unassign worker task | `PATCH /api/v1/workers/{workerId}/assignment` | `{ taskId: number \| null, assignmentDate: string \| null }` | `WorkerDto` | `Administrator`, Project `Leader_eng_id` | Checks Worker `Active` & (`Wavailability = 1` when assigning non-null `taskId` unless reassigning policy applies) |
| Worker task status transition | `PATCH /api/v1/tasks/{id}/status` | `{ taskStatus }` | `ProjectTaskDto` | Assigned `Worker` (optional start `Pending -> In progress` if enabled by Backend policy) or `Supervisor_eng_id` | Rejects if Project is `On hold` or `Completed` |
| List / detail inspections | `GET /api/v1/inspections`, `GET /api/v1/inspections/{id}` | Query: `projectId?`, `workRequestId?`, `status?` | `Page<SiteInspectionDto>` (with linked `workRequestIds`) | `Administrator`, `Engineer` (`Cond_Engineer_ID` or `Leader_eng_id`), `Client` (read-only via `WorkRequestSiteInspection`) | All rows must carry valid `P_ID` |
| Create / update inspection | `POST /api/v1/inspections`, `PATCH /api/v1/inspections/{id}` | `{ projectId, condEngineerId, assignmentDate, date, description, notes?, estimatedCost, status, workRequestIds? }` | `SiteInspectionDto` | `Administrator` (create/assign), assigned `Cond_Engineer_ID` (complete/update findings when `Project` active) | **`P_ID NOT NULL`**, `SIestimated_cost >= 0`, `409` on `On hold`/`Completed` project |

### 3.4 Warehouses, Inventory, Procurement, Transfers & Supplier Payments

| Operation | Method & Proposed Route | Request DTO (SQL-Aligned) | Response DTO | Auth / Role Policy | Validation & Error Expectations |
|---|---|---|---|---|---|
| Warehouses & materials | `GET /api/v1/warehouses`, `GET /api/v1/materials` | List query | `Page<WarehouseDto>`, `Page<MaterialDto>` | `Administrator`, `Engineer` (materials ref) | — |
| Warehouse & Project stock | `GET /api/v1/inventory/warehouse-stock`, `GET /api/v1/inventory/project-stock` | Query: `warehouseId?`, `projectId?`, `materialCode?` | `Page<WarehouseStockDto>`, `Page<ProjectStockDto>` | `Administrator` (both), `Engineer` (`Leader_eng_id` on project), `Client` (own project read-only) | Exact columns only (`Available_Quantity`; `Allocated_Quantity`, `Consumed_Quantity`) |
| Log project stock consumption | `PATCH /api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | `{ consumedQuantity }` (or delta) | `ProjectStockDto` | Project `Leader_eng_id` (`In progress` project) | `0 <= Consumed_Quantity <= Allocated_Quantity` |
| Project material requests | `GET/POST /api/v1/project-material-requests`, `PATCH .../{id}/status` | `{ projectId, priority, date, neededByDate, notes?, items: [{ materialCode, quantity }] }` | `ProjectMaterialRequestDto` | `Engineer` (`Leader_eng_id`), `Administrator` (read + status review) | `PMRneeded_by_date >= PMRdate`; `items[].quantity > 0` |
| Company material requests | `GET/POST /api/v1/company-material-requests` | `{ warehouseId, issueDate, closingDate?, items: [{ materialCode, targetUnitPrice }] }` | `CompanyMaterialRequestDto` | `Administrator` (create/manage), `Supplier` (read open requests) | **`Target_unit_price >= 0` ONLY (NO qty)**; `closingDate >= issueDate` |
| Supplier offers | `GET/POST /api/v1/supplier-offers`, `POST .../decision` | Create: `{ companyMaterialRequestId, validityDays, items: [{ materialCode, qty, unitPrice }] }` | `SupplierOfferDto` | `Supplier` (create/view own), `Administrator` (view/decide `SOstatus`) | `validityDays >= 0`, `qty > 0`, `unitPrice >= 0` |
| Material transfers | `GET/POST /api/v1/material-transfers`, `PATCH .../{id}/status` | `{ type, sourceProjectId?, destinationProjectId?, involvedWarehouseId?, items: [{ materialCode, quantity }] }` | `MaterialTransferDto` | `Administrator` (create/execute), `Engineer` (read own project transfers) | Atomic balance validation on warehouse/project stock; no `PMR_ID` column |
| Supplier payments | `GET/POST /api/v1/payments`, `PATCH .../{payRef}/verify` | `{ payRef, amount, date, validationLink?, supplierOfferId, projectId? }` | `PaymentDto` | `Administrator` (record/verify), `Supplier` (read own offers' payments) | `PAY_ref <= 100`, `PAYamount >= 0`, `Supplier_offer_id NOT NULL`, `Admin_id NOT NULL` |

### 3.5 Direct Messaging & Complaints (`/api/v1/messages`, `/complaints`)

| Operation | Method & Proposed Route | Request DTO (SQL-Aligned) | Response DTO | Auth / Role Policy | Validation & Error Expectations |
|---|---|---|---|---|---|
| List direct messages | `GET /api/v1/messages` | Query: `counterpartyUserId?`, `page`, `pageSize` | `Page<MessageDto>` | Authenticated (`Sender_ID == me || Recipient_ID == me`) | Frontend groups flat messages into virtual threads |
| Send direct message | `POST /api/v1/messages` | `{ recipientId, subject, body }` | `MessageDto` | Authenticated; UI restricts to valid operational counterparts | **`Msubject` required (`<= 255`)**, `Mbody` required |
| List / submit complaints | `GET/POST /api/v1/complaints`, `PATCH .../{id}/status` | Create: `{ subject, body }` | `ComplaintDto` | Any authenticated user (own); `Administrator` (all + status resolution) | `COMsubject <= 255`, `COMbody` required; statuses e.g. `Open`, `Resolved` |
