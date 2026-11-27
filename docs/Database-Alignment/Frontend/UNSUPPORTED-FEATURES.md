# WASLA Frontend — Unsupported Features & Disposition Plan

**Authoritative Schema:** `schema.txt` (29 SQL Server tables in `WASLA_DB`)

This document inventories every feature present in the baseline WASLA frontend that has no supporting table or column in `schema.txt`, along with the mandatory frontend disposition (adapt / derive / remove / mark as Pending Schema Extension) so production UI never simulates fake persistence.

---

## 1. Unsupported Feature Registry

### 1.1 `Applicant` Subtype & Public Job Applications
- **Current Frontend Behavior:** `SignUpForm.jsx` offers a third account card `"Applicant"` (*Job applicant*, `position`: Engineer / Worker / Administrative, `skills`, `experience`, `coverLetter`); Admin has `/admin/job-applications` (`JOB-017`, `kind: "job"`).
- **Missing DB Capability:** `schema.txt` has **no `Applicant` or `JobApplication` table** and no `coverLetter` column. Staff (`Administrator`, `Engineer`, `Worker`) are subtypes of `UserAccount` with required internal columns (`Asalary`, `Atitle`, `Adepartment`, `ENGsalary`, `ENGspecialization`, `Wsalary`).
- **Derived Representation:** Pending registrations can only exist if a real `UserAccount` (`Uacc_status = 'Pending'`) + subtype row exists in DB; Admin `"Pending Accounts"` handles activation (`Pending -> Active`) or rejection (`Pending -> Inactive`).
- **Frontend Disposition:** **Remove** `Applicant` signup from `SignUpForm.jsx` and remove fabricated `JOB-*` queue records from Admin; replace with `UserAccount` pending registration review. **Document** public recruitment as a future schema extension.

### 1.2 Client Payments & Client Payment Proof Uploads
- **Current Frontend Behavior:** Client has `/client/payments`, Overview `"Payments awaiting confirmation"` KPI, `paymentForm` modal (`amount`, `date`, `reference`, proof file), and Project `"Payments"` tab. Admin has `PAY-084` & `PAY-073` attributed to Clients (`Northline Developments`, `Delta Industrial`).
- **Missing DB Capability:** `dbo.Payment` has `Supplier_offer_id INT NOT NULL` and `Admin_id INT NOT NULL`, with `PaymentProject(PAY_ref, Project_ID)`. There is **no Client payment table, FK to `Client`, or FK to `ClientQuotation`**.
- **Derived Representation:** None for clients. For Admin and Supplier, `Payment` accurately represents verified/pending payments for accepted `SupplierOffer`s (optionally linked to a `Project` via `PaymentProject`).
- **Frontend Disposition:** **Remove** client payments from Client Dashboard completely; **re-align** Admin Finance and Supplier Finance strictly to `SupplierOffer` + `PaymentProject` records.

### 1.3 Worker Daily Work Updates (`WU-*`)
- **Current Frontend Behavior:** Worker has `/worker/updates`, `submitWorkUpdate`, work update modal, `TaskDetail` embedded updates table, and Overview *"Recent work updates & obstacles"*.
- **Missing DB Capability:** No daily work log table or work update columns exist on `ProjectTask` or `Worker`.
- **Derived Representation:** None.
- **Frontend Disposition:** **Remove** fake persistence forms and `/worker/updates`; workers communicate progress notes directly to their supervisor via `dbo.[Message]` (`Msubject`, `Mbody`).

### 1.4 Reported Site Obstacles (`OBS-*`)
- **Current Frontend Behavior:** Worker has `obstacleForm`, `obstacleCategories`, `obstacleSeverities`, `reportObstacle`, and embedded obstacles table in `TaskDetail`.
- **Missing DB Capability:** No `Obstacle` table exists. (`dbo.Complaint` only stores `(COM_ID, COMsubject, COMbody, COMsent_date, COMstatus, Comp_User_ID)` with no `Task_ID`, `Project_ID`, `Category`, `Severity`, or `Supervisor`.)
- **Derived Representation:** Urgent issues can be communicated directly via `Message` to `ProjectTask.Supervisor_eng_id` or `Project.Leader_eng_id`, or raised as a general `UserAccount` `Complaint` if user-level complaint access is desired.
- **Frontend Disposition:** **Remove** fake `OBS-*` persistence from Worker Dashboard; do not disguise `Complaint` as task-linked obstacles unless `Complaint` schema is extended.

### 1.5 Worker Completion Requests & Engineer Review History (`CRQ-*`)
- **Current Frontend Behavior:** Worker submits `submitCompletionRequest` (`Pending review` while `task.status` stays `"In progress"`), shared via `WorkerDemoSession` to `WorkerCompletionReviews.jsx` inside `/engineer/tasks`.
- **Missing DB Capability:** `schema.txt` contains **no completion request or approval history table**; `ProjectTask` has only scalar `PTtask_status NVARCHAR(50)`.
- **Derived Representation:** Workers can notify their `Supervisor_eng_id` via direct `Message` that work is ready; only `Supervisor_eng_id` / authorized Engineer updates `ProjectTask.PTtask_status` to `'Completed'`.
- **Frontend Disposition:** **Remove** `WorkerCompletionReviews.jsx`, `WorkerDemoSession.jsx` cross-portal memory bridge, and fake `CRQ-*` request table from aligned dashboards. Mark dedicated multi-step worker completion request workflow as **Pending Schema Extension**.

### 1.6 Worker Multi-Task Assignments & Assignment History
- **Current Frontend Behavior:** Seed data & tests assign 2 tasks to `Tarek Zaki` (`TSK-101`, `TSK-102`) and 3 tasks to `Mona Galal` (`TSK-103`, `TSK-104`, `TSK-105`), including multi-task KPIs and tables.
- **Missing DB Capability:** `dbo.Worker` holds **one nullable `Task_ID INT NULL REFERENCES dbo.ProjectTask(PT_ID)`** plus `Assignment_date DATE NULL`. There is **no `WorkerTask` junction or assignment history table**.
- **Derived Representation:** Exact `0..1` current task representation (`assignedTask | null`) on Worker Dashboard; `0..N` assigned `Worker` list on each `ProjectTask` in Engineer and Admin views.
- **Frontend Disposition:** **Adapt** Worker, Engineer, and Admin models to enforce the strict `Worker.Task_ID` (`0..1`) FK. Assigning a `Worker` to a new task replaces/updates their single `Task_ID` (and requires `Wavailability = 1` and `Uacc_status = 'Active'`).

### 1.7 Attendance, Working Hours & Task-Level Material Usage
- **Current Frontend Behavior:** Absent or partially conflated in Worker summaries; no schema tables exist.
- **Missing DB Capability:** No `Attendance`, `Timesheet`, or `TaskMaterialUsage` tables exist in `schema.txt`. (`ProjectStock` tracks material allocation and consumption at **`Project_ID` level**, not `PT_ID`.)
- **Frontend Disposition:** **Do not introduce** attendance, working hours, or task-level material forms anywhere. Keep material consumption strictly at `(Project_ID, Material_code)` on `ProjectStock`.

### 1.8 Engineer Progress Report History (`PRG-*`) & `proposedCompletion` Split
- **Current Frontend Behavior:** Engineer has `/engineer/reports`, `progressReportForm`, `submitProgressReport` saving `PRG-*` snapshots (`proposedCompletion`, `officialCompletionAtSubmission`, `crewCount`, `notes`, `attachment`) while leaving `officialCompletion` unchanged.
- **Missing DB Capability:** Only `Project.Pcompletion_percent DECIMAL(5,2)` exists on `dbo.Project`. There is **no progress report history table**, no pending completion proposal column, and no crew-count/attachment columns.
- **Frontend Disposition:** **Remove** fake `/engineer/reports` report history and `PRG-*` snapshots. Expose `Project.Pcompletion_percent` accurately as an official `Project` attribute (`0..100`), editable only if Backend exposes an authorized project completion endpoint (`Pending Backend`).

### 1.9 Material Surplus Declarations (`SUR-*`) & `ProjectStock.surplus`
- **Current Frontend Behavior:** Admin (`/admin/material-surplus`, `SUR-012`), Engineer (`declareSurplus`, `surplusForm`, `Surplus & transfers` tab), and Reports render surplus declarations and deduct `stock.surplus` from available balances.
- **Missing DB Capability:** `schema.txt` has **no surplus declaration table** and `dbo.ProjectStock` only has `(Project_ID, Material_code, Allocated_Quantity, Consumed_Quantity)`.
- **Derived Representation:** Remaining site stock is `Allocated_Quantity - Consumed_Quantity`. Returning unused stock from a project back to a warehouse or another project is modeled natively via `MaterialTransfer` + `TransferringDetails (Source_project, Destination_project, Involved_warehouse_id)` + `TransferredMaterials`.
- **Frontend Disposition:** **Remove** `SUR-*` surplus declaration queue, `surplusForm`, and `stock.surplus`; represent inter-site/return movements solely via `MaterialTransfer`.

### 1.10 Inventory Reservations (`Reserved_Quantity`) & Transaction Logs
- **Current Frontend Behavior:** `admin/demoData.js`, `operations.js`, `engineer/demoData.js`, `Modules.jsx`, and `Reports.jsx` store and compute `reserved`, deducting `reserved` when calculating `available = allocated - consumed - reserved`, and reserve stock on transfer approval.
- **Missing DB Capability:** Neither `WarehouseMaterial` (`Available_Quantity` only) nor `ProjectStock` (`Allocated_Quantity`, `Consumed_Quantity` only) has a `Reserved_Quantity` column, nor is there an inventory ledger/history table.
- **Frontend Disposition:** **Remove** `Reserved` columns and math from Warehouse and Project Stock views. Display exact `Available_Quantity` for Warehouses and `Allocated_Quantity` / `Consumed_Quantity` / derived remaining (`Allocated - Consumed`) for Projects. Document concurrency-safe transfer fulfillment as a Backend transaction requirement.

### 1.11 Company Material Request Quantities (`CMR.qty`)
- **Current Frontend Behavior:** `db.companyRequests` and Admin/Supplier procurement specs assume `CMR-036` has `qty: 20`.
- **Missing DB Capability:** `dbo.CompanyRequestContainsMaterial` has `(Company_material_request_id, Material_code, Target_unit_price)` ONLY — **no requested quantity column** (`Qty` only exists on `OfferContainsMaterial`!).
- **Frontend Disposition:** **Remove** requested quantity fields/columns from `CompanyMaterialRequest` forms and views in Admin & Supplier Dashboards; display `Target_unit_price` (`EGP` / unit of measure) only.

### 1.12 Pre-Project Site Inspections (`P_ID = NULL`), Reschedules & Visit Confirmations
- **Current Frontend Behavior:** Client creates `"Pending"` inspections with `desiredDate`, confirms visits (`confirmInspection`), and requests date changes; Engineer creates reports on `"preliminary"` inspections with `projectId: null` and submits `requestedDate` reschedules.
- **Missing DB Capability:**
  - `SiteInspection.P_ID INT NOT NULL` **forbids inspections without an existing `Project`** (even though `WorkRequestSiteInspection` links `(SI_ID, WR_ID)`).
  - `SiteInspection` requires `Cond_Engineer_ID NOT NULL`, `Assignment_date NOT NULL`, `SIdate NOT NULL`, `SIestimated_cost NOT NULL`.
  - No columns exist for `desiredDate`, `requestedDate`, `needsConfirmation`, `confirmed`, or `result`.
- **Frontend Disposition:** **Adapt** Engineer & Admin inspections to require valid `P_ID`, `Cond_Engineer_ID`, `Assignment_date`, `SIdate`, and `SIestimated_cost`; Client sees read-only linked `SiteInspection` records for its work requests (`WorkRequestSiteInspection`) once attached to a Project. **Disable/Remove** client inspection creation, reschedule requests, and visit confirmation UI.

### 1.13 Quotation Line Items, Scope Lists & Revision Notes
- **Current Frontend Behavior:** Client Quotation Detail shows `scope[]` bullet list, `breakdown[]` price breakdown, `attachment`, and `"Request changes"` dialog storing `revisionNote`.
- **Missing DB Capability:** `dbo.ClientQuotation` only has `(CQ_ID, CQissue_date, CQvalid_until_date, CQproposed_total_amount, QCsummary, QCdecision_status, Admin_id, Work_request_id)`.
- **Frontend Disposition:** Render `QCsummary`, `CQproposed_total_amount`, `CQissue_date`, `CQvalid_until_date`, and `QCdecision_status`. **Remove** fabricated line-item breakdowns, `scope[]`, attachments, and `revisionNote`; clients can use direct `Message` to ask Admin for quotation edits before deciding `Accepted` / `Rejected`.

### 1.14 Conversations, Unread Flags, Notifications & Workspace Preferences
- **Current Frontend Behavior:** Persistent `Conversation` objects with `unread` flags (`readMessage` / `readConversation`), global bell `notifications` drawers with `mark all read`, and saved `preferences` (`home`, `activity`).
- **Missing DB Capability:** `dbo.[Message]` has `(M_ID, Mbody, Msubject NOT NULL, Msent_time, Sender_ID, Recipient_ID)` only; **no `Conversation`, no `Notification`, no `Preference` tables exist**.
- **Frontend Disposition:**
  - Derive conversation groupings in React's presentation layer from flat `Message` rows grouped by `(otherUserId, Msubject?)`, and add required `Msubject` to message composition.
  - Keep any UI-only read hints or display preferences strictly ephemeral/local (`localStorage` UI state) and **never claim server-persisted notifications or unread state**. Remove fake notification feed persistence.

### 1.15 File Attachments, Audit Logs & Minor Metadata Fields
- **Missing DB Capability:**
  - **File Attachments:** No binary/attachment metadata table or column exists (aside from `Payment.PAYvalidation_link NVARCHAR(2048) NULL` URL/link for supplier payment proof!). Remove unbacked upload/attachment controls on `WorkRequest`, `ClientQuotation`, `ProgressReport`, `WorkUpdate`, `Obstacle`, and `Message`.
  - **PMR Link on Transfer / PMR Fulfilled:** `MaterialTransfer` has no `PMR_ID` FK; `ProjectMaterialRequestsMaterial` has no `fulfilled` column. Remove mandatory request-matching on transfers.
  - **Minor Non-Schema Fields:** Client `type` (`Individual`/`Corporate`) & company fields; WorkRequest `type`/`area`/`notes`; Project `summary`/`updates`/`milestones`; Engineer `available` & scalar `inspection`; Worker `years`; Task `priority`/`done`; Complaint `category`/`priority`/`resolution`/`history`; Admin `records[].history[]` audit trail; Staff `Available/Assigned` ambiguity vs `UserAccount.Uacc_status`.
- **Frontend Disposition:** Remove fabricated columns from canonical DTOs and forms; use exact SQL columns and derived UI calculations clearly documented as derived (`overdue`, `Remaining = Allocated - Consumed`, `validUntilDate = SOsubmission_date + SOvalidity_days`).
