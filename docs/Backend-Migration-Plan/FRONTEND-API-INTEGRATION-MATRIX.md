# Frontend-to-Backend API integration matrix

Date: 2026-12-01 (Africa/Cairo). Status: proposed future wiring only. No Frontend file is changed by this planning phase. Colors, Poppins, CSS, DOM/layout, animations, drawers/dialogs/tables/cards, navigation, responsive behavior, assets, routes and existing demo functionality remain protected.

## Confirmed database scope for integration

Future live API integration targets a PostgreSQL database initialized from empty through the complete approved 29-table schema and Prisma migrations. No ETL, record export/import or existing SQL Server record transfer is performed to hydrate the UI. Preserve schema.txt unchanged as the authoritative schema reference. Use approved newly created synthetic development/test fixtures; preserve all existing UI behavior and API-only edit boundaries. The schema-only decision is confirmed and requires no clarification.

## Contract inventory and terminology

The complete 66-ID catalog is preserved below: one C# health route, 39 UI-wired contracts, 13 service-only, seven required/unwired and six proposed. No /api/v1 Backend route currently exists. Category B means a client exists, not a working service. The matrix does not promote proposals to approved business behavior. Endpoint source lines are current service definitions; missing functions are explicitly marked. Owner labels A/B/C refer to the three workstreams, not implementation status.

| Endpoint ID | Existing method / route | Current Frontend category | Existing service source | Backend owner | Decision / integration condition |
| --- | --- | --- | --- | --- | --- |
| `AUTH-001` | `POST` `/api/v1/auth/sign-in` | B (UI-Wired) | `frontend/src/services/domains/authService.js:7` (`signIn`) | A | BD-07/10 |
| `AUTH-002` | `POST` `/api/v1/auth/register/client` | B (UI-Wired) | `frontend/src/services/domains/authService.js:54` (`registerClient`) | A | BD-07/12/13 |
| `AUTH-003` | `POST` `/api/v1/auth/register/supplier` | B (UI-Wired) | `frontend/src/services/domains/authService.js:66` (`registerSupplier`) | A | BD-07/12/13 |
| `AUTH-004` | `GET` `/api/v1/auth/me` | B (UI-Wired) | `frontend/src/services/domains/authService.js:78` (`getCurrentUser`) | A | BD-07/10 |
| `AUTH-005` | `POST` `/api/v1/auth/sign-out` | B (UI-Wired) | `frontend/src/services/domains/authService.js:93` (`signOut`) | A | BD-07 |
| `AUTH-006` | `POST` `/api/v1/auth/forgot-password` | B (UI-Wired) | `frontend/src/services/domains/authService.js:101` (`requestPasswordRecovery`) | A | BD-07 |
| `AUTH-007` | `POST` `/api/v1/auth/reset-password` | B (UI-Wired) | `frontend/src/services/domains/authService.js:119` (`resetPassword`) | A | BD-07 |
| `AUTH-008` | `GET` `/health` | A (Backend Implemented) | `frontend/src/services/domains/authService.js:143` (`checkBackendHealth`) | A | Public plain-text process liveness contract (unauthenticated, non-paged); preserve `/health` compatibility in PERN replacement |
| `AUTH-009` | `POST` `/api/v1/auth/change-password` | D (Proposed) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:68` | A | BD-07/18; proposal |
| `AUTH-010` | `PATCH` `/api/v1/auth/me/profile` | B (UI-Wired) | `frontend/src/services/domains/profileService.js:39` (`updateMyProfile`) | A | BD-08 for photos; text independent |
| `CLIENT-001` | `GET` `/api/v1/work-requests` | B (UI-Wired) | `frontend/src/services/domains/projectService.js:6` (`listWorkRequests`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `CLIENT-002` | `POST` `/api/v1/work-requests` | B (UI-Wired) | `frontend/src/services/domains/projectService.js:30` (`createWorkRequest`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `CLIENT-003` | `GET` `/api/v1/quotations` | B (UI-Wired) | `frontend/src/services/domains/projectService.js:53` (`listQuotations`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `CLIENT-004` | `POST` `/api/v1/quotations/{cqId}/decision` | B (UI-Wired) | `frontend/src/services/domains/projectService.js:90` (`decideQuotation`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `CLIENT-005` | `GET` `/api/v1/projects` | B (UI-Wired) | `frontend/src/services/domains/projectService.js:101` (`listProjects`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `CLIENT-006` | `PATCH` `/api/v1/work-requests/{wrId}` | C (Required — Not Implemented) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:84` | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `CLIENT-007` | `POST` `/api/v1/work-requests/{wrId}/cancel` | C (Required — Not Implemented) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:85` | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `CLIENT-008` | `GET` `/api/v1/projects/{projectId}` | C (Required — Not Implemented) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:86` | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-001` | `PATCH` `/api/v1/projects/{projectId}` | B (UI-Wired) | `frontend/src/services/domains/projectService.js:141` (`updateProject`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-002` | `GET` `/api/v1/tasks` | B (UI-Wired) | `frontend/src/services/domains/taskService.js:6` (`listTasks`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-003` | `POST` `/api/v1/tasks` | B (UI-Wired) | `frontend/src/services/domains/taskService.js:28` (`createTask`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-004` | `PATCH` `/api/v1/tasks/{taskId}/status` | B (UI-Wired) | `frontend/src/services/domains/taskService.js:41` (`updateTaskStatus`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-005` | `PATCH` `/api/v1/workers/{workerUserId}/assignment` | B (UI-Wired) | `frontend/src/services/domains/taskService.js:53` (`assignWorkerTask`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-006` | `GET` `/api/v1/inspections` | B (UI-Wired) | `frontend/src/services/domains/inspectionService.js:6` (`listInspections`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-007` | `PATCH` `/api/v1/inspections/{siId}` | B (UI-Wired) | `frontend/src/services/domains/inspectionService.js:44` (`updateInspection`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-008` | `GET` `/api/v1/inventory/project-stock` | B (UI-Wired) | `frontend/src/services/domains/inventoryService.js:41` (`listProjectStock`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-009` | `PATCH` `/api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | B (UI-Wired) | `frontend/src/services/domains/inventoryService.js:54` (`logProjectStockConsumption`) | C | BD-04/13 |
| `ENG-010` | `GET` `/api/v1/project-material-requests` | B (UI-Wired) | `frontend/src/services/domains/inventoryService.js:66` (`listProjectMaterialRequests`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-011` | `POST` `/api/v1/project-material-requests` | B (UI-Wired) | `frontend/src/services/domains/inventoryService.js:80` (`createProjectMaterialRequest`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-012` | `GET` `/api/v1/material-transfers` | B (UI-Wired) | `frontend/src/services/domains/inventoryService.js:92` (`listMaterialTransfers`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ENG-013` | `PATCH` `/api/v1/tasks/{taskId}` | C (Required — Not Implemented) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:109` | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `WRK-001` | `GET` `/api/v1/tasks?workerUserId={workerUserId}` | B (UI-Wired) | `frontend/src/services/domains/taskService.js:65` (`getWorkerAssignment`) | B | BD-18; supersede with dedicated route |
| `WRK-002` | `GET` `/api/v1/workers/me/assignment` | D (Proposed) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:121` | B | BD-18; recommended, still proposed |
| `SUP-001` | `GET` `/api/v1/company-material-requests` | B (UI-Wired) | `frontend/src/services/domains/procurementService.js:6` (`listCompanyMaterialRequests`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `SUP-002` | `GET` `/api/v1/supplier-offers` | B (UI-Wired) | `frontend/src/services/domains/procurementService.js:32` (`listSupplierOffers`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `SUP-003` | `POST` `/api/v1/supplier-offers` | B (UI-Wired) | `frontend/src/services/domains/procurementService.js:46` (`createSupplierOffer`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `SUP-004` | `GET` `/api/v1/payments` | B (UI-Wired) | `frontend/src/services/domains/paymentService.js:6` (`listPayments`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `SUP-005` | `PATCH` `/api/v1/supplier-offers/{soId}` | D (Proposed) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:136` | C | BD-16/18; proposal |
| `ADM-001` | `GET` `/api/v1/accounts` | B (UI-Wired) | `frontend/src/services/domains/accountService.js:6` (`listAccounts`) | A | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ADM-002` | `PATCH` `/api/v1/accounts/{userId}/status` | B (Service-Only) | `frontend/src/services/domains/accountService.js:30` (`updateAccountStatus`) | A | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ADM-003` | `POST` `/api/v1/work-requests/{wrId}/decision` | B (Service-Only) | `frontend/src/services/domains/projectService.js:42` (`decideWorkRequest`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ADM-004` | `POST` `/api/v1/quotations` | B (Service-Only) | `frontend/src/services/domains/projectService.js:78` (`createQuotation`) | B | BD-15 |
| `ADM-005` | `POST` `/api/v1/projects` | B (Service-Only) | `frontend/src/services/domains/projectService.js:129` (`createProject`) | B | BD-15 |
| `ADM-006` | `POST` `/api/v1/inspections` | B (Service-Only) | `frontend/src/services/domains/inspectionService.js:32` (`createInspection`) | B | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ADM-007` | `GET` `/api/v1/warehouses` | B (UI-Wired) | `frontend/src/services/domains/inventoryService.js:6` (`listWarehouses`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ADM-008` | `GET` `/api/v1/materials` | B (UI-Wired) | `frontend/src/services/domains/inventoryService.js:17` (`listMaterials`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ADM-009` | `GET` `/api/v1/inventory/warehouse-stock` | B (Service-Only) | `frontend/src/services/domains/inventoryService.js:28` (`listWarehouseStock`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ADM-010` | `POST` `/api/v1/material-transfers` | B (Service-Only) | `frontend/src/services/domains/inventoryService.js:106` (`createMaterialTransfer`) | C | BD-02/03 |
| `ADM-011` | `PATCH` `/api/v1/material-transfers/{mtId}/status` | B (Service-Only) | `frontend/src/services/domains/inventoryService.js:119` (`updateMaterialTransferStatus`) | C | BD-02/03 |
| `ADM-012` | `POST` `/api/v1/company-material-requests` | B (Service-Only) | `frontend/src/services/domains/procurementService.js:20` (`createCompanyMaterialRequest`) | C | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ADM-013` | `POST` `/api/v1/supplier-offers/{soId}/decision` | B (Service-Only) | `frontend/src/services/domains/procurementService.js:58` (`decideSupplierOffer`) | C | BD-16 |
| `ADM-014` | `POST` `/api/v1/payments` | B (Service-Only) | `frontend/src/services/domains/paymentService.js:28` (`createPayment`) | C | BD-01; blocked write |
| `ADM-015` | `PATCH` `/api/v1/payments/{payRef}/verify` | B (Service-Only) | `frontend/src/services/domains/paymentService.js:41` (`verifyPayment`) | C | BD-01; blocked complete flow |
| `ADM-016` | `PATCH` `/api/v1/complaints/{comId}/status` | B (Service-Only) | `frontend/src/services/domains/complaintService.js:28` (`updateComplaintStatus`) | A | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `ADM-017` | `PATCH` `/api/v1/project-material-requests/{pmrId}/status` | C (Required — Not Implemented) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:162` | C | BD-14 |
| `ADM-018` | `POST` `/api/v1/accounts/staff` | C (Required — Not Implemented) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:163` | A | BD-10/18 |
| `ADM-019` | `POST` / `PATCH` `/api/v1/warehouses` / `/api/v1/warehouses/{warId}` | D (Proposed) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:164` | C | BD-18; proposal |
| `ADM-020` | `POST` `/api/v1/materials` | D (Proposed) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:165` | C | BD-18; proposal |
| `ADM-021` | `GET` `/api/v1/reports/summary` | D (Proposed) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:166` | C | BD-09/18; proposal |
| `COMM-001` | `GET` `/api/v1/messages` | B (UI-Wired) | `frontend/src/services/domains/messageService.js:20` (`listThreadsForUser`) | A | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `COMM-002` | `POST` `/api/v1/messages` | B (UI-Wired) | `frontend/src/services/domains/messageService.js:34` (`sendMessage`) | A | BD-17 |
| `COMM-003` | `GET` `/api/v1/complaints` | B (UI-Wired) | `frontend/src/services/domains/complaintService.js:6` (`listComplaints`) | A | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `COMM-004` | `POST` `/api/v1/complaints` | B (UI-Wired) | `frontend/src/services/domains/complaintService.js:19` (`createComplaint`) | A | Session-scoped confirmed contract; BD-09 paging/BD-11 dates/BD-13 precision where applicable |
| `COMM-005` | `GET` `/api/v1/messages/recipients` | C (Required — Not Implemented) | No current service; proposed/required contract at `FINAL-REVISED/API-ENDPOINTS.md:178` | A | BD-17/18 |
| `REC-001` | `POST` `/api/v1/job-applications` | B (UI-Wired) | `frontend/src/services/domains/jobApplicationService.js:4` (`submitJobApplication`) | A | BD-06 |
| `REC-002` | `GET` `/api/v1/admin/job-applications` | B (UI-Wired) | `frontend/src/services/domains/jobApplicationService.js:28` (`listJobApplications`) | A | BD-06 |

## Six application areas: current data flow and future correction

### Authentication and shared transport

`frontend/src/services/api/apiClient.js` currently sends credentials=include, JSON/ProblemDetails headers, special 401 events and 501/network unavailable errors. `AuthContext.jsx:24–54` restores the session; `:64–104` handles expiry/signout; `:137–145` profile/register/recovery. Keep sign-in `{ user, expiresAt }`, bare `/auth/me` and bare updated profile DTOs; registration returns userId/accStatus/role. Pending/Inactive sign-in is 403 with a stable code and accStatus; protected access requires Active.

Future integration: add CSRF bootstrap/header handling for the proposed `/api/v1/auth/csrf` transport contract; distinguish anonymous bootstrap/invalid credentials from an established-session 401; propagate ACCOUNT_PENDING/ACCOUNT_INACTIVE into the existing gates. Do not treat generic 403/CSRF as logout. Clear cached user, directory, paging and CSRF state on logout or account change. Server logout revocation must be tested separately from AuthContext’s finally cleanup. No tokens in localStorage or VITE secrets. CORS must permit only configured origins and required headers with credentials.

### Admin: preserve the workspace while replacing its data/command adapter

Why the gate exists: `AdminPage.jsx:138–174` loads nine reads into a partial DTO-shaped resource but never supplies the presentation workspace. It deliberately returns pending-backend unconditionally after successful hydration. The UI is in AdminPreviewShell, which initializes createDemoWorkspace, assumes Finance-or-CEO sample profiles, and executes executeDemoCommand (`:279–343,497–500`). Rendering that function unchanged in API mode would silently create demo state and fake persistence.

Current nine reads: ADM-001 accounts, CLIENT-005 projects, ENG-006 inspections, ADM-008 materials, ADM-007 warehouses, SUP-001 CMRs, SUP-004 payments, COMM-003 complaints and COMM-001 messages. To populate all existing authorized Admin sections, also integrate CLIENT-001 requests, CLIENT-003 quotations, ENG-002 tasks, ENG-008 project stock, ADM-009 warehouse stock, ENG-010 PMRs, ENG-012 transfers and SUP-002 offers, plus COMM-005 contacts when approved. Recruitment/profile stay separate. Fetch only data allowed for the actual Admin department; do not broaden permissions merely so all nine calls succeed. Distinguish a forbidden/unavailable section from an empty successful dataset.

Introduce a proposed data-only `frontend/src/services/api/adminApiAdapter.js`. It maps canonical DTOs into the existing presentation contract: users, warehouses, projects, tasks, inspections, companyRequests, supplierOffers, messages, quotations, stocks and derived review records. Keep numeric/entity primary keys separately from display refs and UI review-card IDs; never parse a name or assume display prefixes are IDs. Derive only factual events; no invented audit/reviewer/history persistence, hardcoded warehouse identity, Finance Admin verifier name or sample compensation.

Parameterize/extract the existing presentation inside AdminPage.jsx with db, authenticated profile, permissions and asynchronous command callbacks. Reuse the same presentational JSX/components and preview path. Map Activate/Deactivate/status→ADM-002, WR approve/reject→ADM-003, quote→ADM-004, create project→ADM-005, schedule inspection→ADM-006, transfer create/stages→ADM-010/011, CMR→ADM-012, offer decision→ADM-013, payment create/verify→ADM-014/015 only after BD-01, complaint Resolve→ADM-016, PMR status→ADM-017 after BD-14, send message→COMM-002. Keep read/unread as local UI state; no fake database success. Each command awaits the server and reloads relevant collections or replaces the returned confirmed DTO. No local executeDemoCommand in API mode.

Additional directly verified gap: several Admin children and helpers still read sample collections independently of root state. Modules.jsx:2,40,74; operations.js:3,20,42–56,283–305; OverviewPanels.jsx:20,234,482; Reports.jsx:3,38–40; Details.jsx:6,24; SiteSchedule.jsx:5; OperationsBriefing.jsx:14. These must consume injected live collections/mode-aware pure helpers and treat a successful empty array as empty, not a reason to fall back to a seed. FocusedModules.jsx:5 and Details.jsx:20 use demoWorkspace procurement/filter helpers that infer demo review state; move live normalization into the data adapter while retaining preview behavior. Static UI labels/day/kinds constants can remain; business sample rows cannot enter the API state.

### Client

ClientPage.jsx:106–135 loads six collections and then replaces project tasks/team/stocks with empty arrays, plus empty recipients/activity. Add projectService.getProjectDetails(projectId, options) for CLIENT-008 and a detail mapper preserving the agreed tasks/team/stocks projections, loaded on existing drawer open with user-scoped caching/abort handling. Map material labels/engineer names from the detail response, not global unauthorized account lists. Map project lists independently of details to avoid N+1 full-workspace loading.

Add updateWorkRequest(wrId, patch, options) for CLIENT-006 and cancelWorkRequest(wrId, options) for CLIENT-007; replace only the local throws at ClientPage.jsx:153,157. Preserve Pending/unquoted ownership guards on the server and existing confirmations/errors. Keep `{ decision }` for quote decisions. Fill recipients from COMM-005 and pass an authorized directory to message grouping. Derive activity only from real loaded data. Keep genuine empty projects/requests as current empty states.

### Engineer

EngineerPage.jsx:110–160 loads ten collections. Use all authorized projects to build `taskContextProjects` keyed by project ID; do not build it from leader-only assignedProjects, because a Task Supervisor still needs scoped parent context. Use CLIENT-008 only when richer details are opened. mapProjectTaskDto currently ignores inline assignedWorkers and derives workers only from a separate argument (mappers.js:144–169). Agree a minimal inline worker projection and update its mapper to consume it or explicitly join the authorized Worker collection. Do not merge unrelated projects/workers into a supervisor view.

Fill recipients from COMM-005 and use directoryById for conversation labels. Introduce taskService.updateTask(taskId, { taskStatus?, description? }, options) for ENG-013 and replace the status-only call at EngineerPage.jsx:185. Keep Worker start on the status endpoint with its stricter policy. Consumption adopts BD-04 expected values and exact raw decimals. Task creation currently POSTs first and assigns a worker in a second PATCH (:175–182); if assignment fails, retain/report the created task and offer deliberate assignment retry through existing controls. Do not claim cross-request atomicity or blindly recreate the task.

### Worker

WorkerPage.jsx:89–132 consumes the assignment composite and threads, but its account fields use stale auth.user.worker values instead of assignment.worker.worker. Refresh the display/current assignment from the confirmed composite and update self-cache after assignment/lifecycle changes without changing the UI. Preserve null-task empty state, contextual readOnly flags and assigned supervisor/leader contacts. Profile/preferences are separate existing flows, not additional task mutations.

| Worker capability | Schema support | Current source | Planning disposition |
| --- | --- | --- | --- |
| View current task/project/authorized contacts | Worker.Task_ID → ProjectTask → Project and Engineer | WorkerPage.jsx:89–132 | Implement self-derived assignment projection |
| Start own Pending task | ProjectTask.PTtask_status, scoped through current Worker.Task_ID | WorkerPage.jsx:147–148; WorkerDetails.jsx:124 | Keep ENG-004 Pending→In progress only; reject others |
| Send message to assigned Engineer contacts | Message sender/recipient/body/subject/time | WorkerPage.jsx:149–156 | COMM-002 server recipient policy |
| Text profile edits | UserAccount and Worker.Wskills | profileService.js, useAccountProfile.js:33–38 | Self-only AUTH-010; no pay/status/assignment edits |
| Home preference | No SQL preference table; sessionStorage exists | useAccountProfile.js:12–32 | Keep local-only, not a claimed backend feature |
| Mark Completed | Status column exists, Worker permission explicitly prohibited | workerState.js:186–187 | Authorized scoped Engineer/Admin only; Worker 403 |
| Structured completion submission/review | No request/review storage | workerState.js:189–192 | BD-05 blocked; messages are not a request ledger |
| Attendance, work updates, obstacles, multiple current tasks | No backing tables/single nullable Task_ID | WorkerSections.jsx:257; workerState.js:189–192 | Unsupported; no invented persistence or new controls |

### Supplier

SupplierPage.jsx:108–167 already joins CMR/offer/material/warehouse data, but hardcodes requested-by/verifier names and groups only one page of messages. Supply truthful authorized contact/verifier projections where available; do not label an unverified payment as verified by the recording actor. Keep target-price-only CMR lines, Supplier-owned offer/payment reads, and server-side scope even when the service omits supplierId. Submit offers, send messages and complaints through existing handlers; offer editing stays proposed, payment writes stay BD-01 blocked. Add no inbound stock credit as a side effect.

## Task API recommendation and alternatives

| Option | Effect | Evaluation |
| --- | --- | --- |
| Dedicated self-assignment GET /api/v1/workers/me/assignment | taskService.getWorkerAssignment changes URL; composite shape stays | Recommended. No workerUserId selector, least ambiguity, scoped from session; WRK-002 still needs contract adoption |
| Query-sensitive GET /tasks?workerUserId | Different response type for a query | Avoid as final design; if explicitly adopted temporarily, only self Worker may use it and no broader ID access |
| One paged task contract for every caller | Worker client reconstructs task/project/contact view via other endpoints | More calls and permission surface; no benefit over the existing composite |

After approval, keep GET /tasks paged only. Do not implement an old-route shim unless a real deployed caller needs it; currently the legacy Backend implements neither path. If a shim is approved, document its temporary compatibility window and test it separately. Preserve the worker composite null contract and numeric IDs.

## Exact future Frontend edit scope

The following file list is a proposal for implementation, not authorization to change source now. CSS, assets, package/lock changes and unrelated UI files are excluded. A new dependency or visual control needs its own review.

| Existing/proposed file | API-only change | Evidence / condition |
| --- | --- | --- |
| frontend/src/pages/admin/AdminPage.jsx | Inject live db/actions/profile into identical existing workspace; remove unconditional successful-load gate | :138–174,279–343,497–500 |
| frontend/src/services/api/adminApiAdapter.js (new, proposed) | Pure live-to-existing-view normalization, stable entity refs and command dispatch mapping | Existing state shape demoData.js:365 onward; never seed live state |
| frontend/src/pages/admin/Modules.jsx | Inject catalog/client/task/warehouse collections; remove API-mode seed fallbacks | :2,40,74 |
| frontend/src/pages/admin/OverviewPanels.jsx | Inject stock/location/staff/offer data; true empty results | :20,234,482 |
| frontend/src/pages/admin/Details.jsx | Use live material/task/procurement details and async results; no markup redesign | :6,20,24 |
| frontend/src/pages/admin/FocusedModules.jsx | Replace demo procurement/filter dependency in API path with pure live adapter | :5 |
| frontend/src/pages/admin/Reports.jsx | Use scoped complete/approved aggregate data, not static materials or one page | :3,38–40; BD-09/18 |
| frontend/src/pages/admin/SiteSchedule.jsx | Use db.tasks on API path; no defaultTasks fallback | :5 |
| frontend/src/pages/admin/OperationsBriefing.jsx | Use injected tasks for live summary | :14 |
| frontend/src/pages/admin/operations.js | Mode-safe catalog/detail/search helpers; numeric identity and actual permissions | :3,20,42–56,283–305; preserve demo commands |
| frontend/src/pages/client/ClientPage.jsx | Wire edit/cancel/detail/recipients and reload confirmed state | :130,134,150–177 |
| frontend/src/pages/engineer/EngineerPage.jsx | Populate task contexts/workers/recipients; persist descriptions; handle create+assign partial result | :135,158,175–191 |
| frontend/src/pages/worker/WorkerPage.jsx | Dedicated self-assignment service and authoritative refreshed account fields | :91–132; no new completion control |
| frontend/src/pages/supplier/SupplierPage.jsx | Truthful contact/verifier joins, complete page handling | :124,160,164 |
| frontend/src/services/domains/projectService.js | Add CLIENT-006/007/008 helpers and explicit detail projection | No such current functions; existing :6–145 |
| frontend/src/services/domains/taskService.js | Dedicated Worker URL, ENG-013 helper and worker projection mapping | :6,65; updateTask currently absent |
| frontend/src/services/domains/inventoryService.js | Paging and BD-04 expected-consumption values; later ADM-017 when approved | :54–60,66–88 |
| frontend/src/services/domains/messageService.js | COMM-005 recipients, authorized history directory and page-aware grouping | :20–25 |
| frontend/src/services/domains/serviceRuntime.js | Tested bounded pagination helper, preserving array/page compatibility and mode isolation | normalizePage :51 |
| frontend/src/services/api/mappers.js | Preserve project/task/worker/contact projections and exact raw decimals without dropping nested fields | :122–169,235–253,364–413; BD-13 |
| frontend/src/services/api/apiClient.js | CSRF token lifecycle, auth-event distinction, explicit blocked errors; no silent mutation retries | :104 onward |
| frontend/src/context/AuthContext.jsx | Bootstrap/status/CSRF/cache synchronization and confirmed profile identity | :24–104,137–145 |
| frontend/src/services/domains/authService.js | Coordinate rotated CSRF/session lifecycle, recovery only after BD-07 | Existing auth functions |
| frontend/src/services/domains/profileService.js | Preserve text field allowlist/DTO validation; durable avatars only after BD-08 | :15–46 |
| frontend/src/services/domains/jobApplicationService.js | Receipt/paging/idempotency mapping only after BD-06 | :4–43; no volatile success fallback |
| frontend/src/services/schema/waslaSchema.js | Approved request additions and exact decimal/expected-value validation; preserve preview contract tests | BD-04/13; no SQL model changes |
| frontend/src/services/domains/procurementService.js | Bounded paging and exact scalars; approved offer/CMR policy only | Existing :6 onward; BD-16 |
| frontend/src/services/domains/paymentService.js | Approved lifecycle/precision/verification projection only | Existing :6,30,43; BD-01 |
| frontend/src/services/domains/accountService.js | Approved scoped paging/lifecycle/staff request helpers | :6,30; BD-10 |
| frontend/src/services/domains/inspectionService.js | Complete paging and approved date/precision representation | Existing list/create/update functions |
| frontend/src/services/domains/complaintService.js | Scoped page handling; reopening only after policy approval | Existing list/create/status helpers |
| frontend/vite.config.js and frontend/.env.example | Optional local API proxy/base URL only, if chosen hosting requires it | Current config has React plugin only; no changes now |
| frontend/src/services/api/apiFoundation.test.js and frontend/src/services/domains/profileService.test.js | Update meaningful contract tests and add paging/CSRF/projection regressions | Preserve all existing tests |
| frontend/scripts/verify-ui.browser.js, verify-ui-keyboard.browser.js, verify-ui-edgecases.browser.js | Extend existing browser checks for live fixtures without deleting coverage | Future test-only edits if needed |

The existing domain index already exports module namespaces, so adding functions to existing service files requires no barrel edit. `useAsyncResource.js:14–36` already aborts stale loads and reloads; prefer reusing it unchanged. `useAccountProfile.js:10–38` already distinguishes local preview/text API persistence; no change is assumed unless an approved DTO requires it. ProtectedRoute, dashboard visual sections, DashboardUI, AccountPage, all CSS/styles/assets/App routes remain unchanged unless an explicitly reviewed nonvisual data/prop fix is necessary. Do not broadly rewrite React architecture.

## Shared integration acceptance

- Empty 200 arrays stay empty, with existing empty states; never fill them from sample collections. Failed/unavailable requests use current error/retry patterns, never fabricated data.
- Keep cancelation via AbortSignal, disable/reject duplicate pending commands using current interaction patterns, and announce errors through existing handlers. A reload failure after a successful mutation must not reissue that mutation.
- Pagination is authorization-scoped, deterministic and tested above one page. Unknown shape fails explicitly rather than silently becoming an empty successful collection. No unbounded auto-fetch loop.
- Development preview remains available only under existing DEV guards. Tests must prove PROD plus query flags cannot load demo stores or identity switchers. Admin helper fallbacks require additional live-empty-state regression coverage.
- Existing visual identity requires browser comparison against baseline at desktop/mobile, relevant light/dark and RTL states already supported, with the same fixture content. No visual-completion claim is possible from unit tests alone.

Freeze every required/proposed contract and affected BD decision before enabling it. See [TESTING-AND-ACCEPTANCE-PLAN.md](TESTING-AND-ACCEPTANCE-PLAN.md) for exact release gates. Neither this matrix nor the future-integration authorization permits code edits during planning.
