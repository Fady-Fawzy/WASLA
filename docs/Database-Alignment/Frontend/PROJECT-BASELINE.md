# WASLA Frontend Database Alignment — Project Baseline (Phase 0 Audit)

**Audit Date:** 27 November 2026 (Africa/Cairo)
**Repository Root:** `C:\Users\PC\Desktop\data-base-wasla`
**Active Branch:** `frontend-fady-fawzy`
**Baseline Commit (HEAD):** `c8ace2f25277a83b720ae1237b7266c624653516` (`feat(worker): add worker dashboard and completion review workflow`)
**Authoritative Schema:** `schema.txt` (29 SQL Server tables in `WASLA_DB`)
**Schema SHA-256:** `7914FF5E0A699FC5BC8514E0E70C2429AE59FC10222E9D8FA1A885642C11662A`
**Scope:** Strictly Frontend Read-Only Baseline (`backend/` and `database/` untouched)

---

## 1. Repository & Runtime Stack Snapshot

- **Frontend Stack:** React `19.3.1`, JavaScript / JSX (no TypeScript), Vite `8.3.8`, React Router `8.5.2`, CSS, `lucide-react` `^1.76.0`, `motion` `^14.14.0` (`frontend/package.json`).
- **Node Test Suite at Baseline:** 53 passing tests (`node --test` from `frontend/`) covering Admin `operations.test.js`, Client `clientState.test.js`, Engineer `engineerState.test.js` & `engineerRemediation.test.js`, Worker `workerState.test.js`, and `demoWorkspace.test.js`.
- **Production Build at Baseline:** `npm run build` succeeds cleanly (2693 modules transformed).
- **Backend Current State (`backend/src/WASLA.API/Program.cs`):** Scaffold exposing only `GET /health` on `http://localhost:5080`. Controllers, DTOs, services, EF Core entities, database scripts, and authentication endpoints do not exist yet.
- **Preserved Pre-Existing Local Changes (Unstaged / Untracked):**
  - 14 unstaged tracked files from prior stabilization/maintenance: `.gitignore`, `frontend/index.html`, `frontend/src/components/Conversation.css`, `frontend/src/pages/admin/{Details.jsx,Modules.jsx,OverviewPanels.jsx,admin.css,operations.js,operations.test.js,overview.css}`, `frontend/src/pages/client/{ClientDetails.jsx,client.css,clientState.js,clientState.test.js}`.
  - 1 untracked authoritative schema file: `schema.txt`.

---

## 2. Current Frontend Architecture Inventory

### 2.1 Entry Point & Routing (`frontend/src/App.jsx`, `frontend/src/routes/plannedAreas.js`)
- **`/` & `/auth/*` (`AuthEntry`):** Renders `<AuthLayout />` with optional `<LogoIntro />` overlay (3-hour `localStorage` cooldown under `wasla.intro.lastShown`, skipped under `prefers-reduced-motion: reduce`).
- **`/admin/*` (`AdminPage`):** Lazy-loaded Admin workspace (`useMatch("/admin/*")`), no auth gate.
- **`/client/*` (`ClientPage`):** Lazy-loaded Client workspace (`useMatch("/client/*")`), no auth gate.
- **`/engineer/*` (`EngineerPage`):** Lazy-loaded Engineer workspace wrapped in `<WorkerDemoSession>`.
- **`/worker/*` (`WorkerPage`):** Lazy-loaded Worker workspace wrapped in `<WorkerDemoSession>`, gated by `ENABLE_DEMO_WORKER_SWITCHER` (dev-only fail-closed).
- **`/supplier/*` (`plannedAreas` reserved placeholder):** Displays *"Supplier workspace — This role is reserved for a future implementation. Authentication and permissions require backend integration."*
- **Empty Directories:** `frontend/src/context/`, `frontend/src/hooks/`, `frontend/src/components/common/`, `frontend/src/components/layout/`, `frontend/src/layouts/`, `frontend/src/pages/supplier/` currently contain only `.gitkeep`.

### 2.2 Authentication (`frontend/src/pages/auth/*`, `frontend/src/components/auth/*`)
- **`AuthLayout.jsx`:** Mounts `<SignInPage />` and `<SignUpPage />` inside React `<Activity>` panels with animated 2-column split swap (`data-auth-mode="sign-in" | "sign-up"`), sliding mode pill, `BrandingPanel`, and `AnimatedConstruction` crane artwork. **Currently passes zero callbacks** (`onSignIn`, `onForgotPassword`, `onSignUp` are `undefined`).
- **`LoginForm.jsx`:** Validates email format, non-empty password, optional `rememberMe` checkbox, and `onForgotPassword(email)`. Displays fallback notice `"Sign-in is currently unavailable."` when `onSubmit` is omitted.
- **`SignUpForm.jsx`:** 2-step wizard supporting 3 Step-1 role cards:
  1. `Client`: asks `clientType` (`Individual` / `Corporate`), optional `companyName` (when `Corporate`), `name`, `email`, `password` (10–128 chars, letter+digit), `confirmPassword`, and optional `phone` / `address` tucked inside collapsed `<details>`.
  2. `Supplier`: asks `companyName` (required), `name`, `email`, `password`, `confirmPassword`, and optional `phone` / `address` tucked inside `<details>`. **Missing `Stax_reg_no` (Tax Registration Number).**
  3. `Applicant` (*"Job applicant"*): asks `position` (`Engineer` / `Worker` / `Administrative`) plus optional `phone`, `skills`, `experience`, `coverLetter`. **`Applicant` does not exist in `schema.txt`.**

### 2.3 Client Dashboard (`frontend/src/pages/client/*`)
- **Routes (10):** `/client` (Overview), `/client/requests`, `/client/inspections`, `/client/quotations`, `/client/projects`, `/client/payments`, `/client/messages`, `/client/complaints`, `/client/profile`, `/client/settings`.
- **Seed Identities:** `CL-01` (`Northline Developments` / `Corporate`), `CL-02` (`Delta Industrial` / `Corporate`), `CL-03` (`Rana Adel` / `Individual`).
- **State (`clientState.js`):** Maintains client-local arrays (`requests`, `inspections`, `quotes`, `projects`, `payments`, `conversations`, `complaints`, `notifications`, `preferences`) isolated from `admin/demoData.js` and `engineer/demoData.js`.
- **Interactive Flows:** Create/edit/cancel requests, request pre-project inspection dates, confirm/reschedule inspections, accept/reject/request changes on quotations, submit client payment proofs, view 6-tab project detail drawer, send messages, submit complaints, mark notifications read, toggle preferences.

### 2.4 Engineer Dashboard (`frontend/src/pages/engineer/*`)
- **Routes (9):** `/engineer` (Overview), `/engineer/projects`, `/engineer/inspections`, `/engineer/tasks`, `/engineer/materials`, `/engineer/reports`, `/engineer/messages`, `/engineer/profile`, `/engineer/settings`.
- **Seed Identities (`demoIdentities.js`):** `ENG-01` (`Omar Sami`, Structural, 9 yrs, `available: true`, `SI-014`), `ENG-02` (`Lina Ali`, Architecture, 6 yrs, `available: false`, `SI-017`).
- **Permissions Model:** Enforces Main Engineer (`project.engineer === engineer.name`) vs Task Supervisor (`task.supervisor === engineer.name`) and read-only rules on `On hold` (`PR-103`) and `Completed` (`PR-104`) projects.
- **State (`engineerState.js`) & Review Extension (`WorkerCompletionReviews.jsx`):**
  - Supports inspection reports (allowing `projectId: null` preliminary inspections), inspection reschedule proposals (`requestedDate`), task creation/updates (assuming scalar `task.worker`), stock consumption logging (subtracting `reserved` & `surplus`), material request submission (single code, unbacked `fulfilled`), surplus declarations (`SUR-*`), daily progress report submission with `proposedCompletion` vs `officialCompletion` split, conversations, notifications, preferences, and Worker completion review approvals (`approveCompletionRequest` / `rejectCompletionRequest`).

### 2.5 Worker Dashboard (`frontend/src/pages/worker/*`)
- **Routes (6):** `/worker` (Overview), `/worker/tasks`, `/worker/updates`, `/worker/messages`, `/worker/profile`, `/worker/settings`.
- **Seed Identities (`demoIdentities.js`):** `WRK-01` (`Tarek Zaki`, `available: true`, `TSK-101` + `TSK-102`), `WRK-02` (`Mona Galal`, `available: false`, `TSK-103` + `TSK-104` + `TSK-105`).
- **Session Context (`WorkerDemoSession.jsx`):** In-memory React Context shared between `/engineer/*` and `/worker/*` in development mode.
- **State (`workerState.js`):** Multi-task assignments per worker, `startTask`, `submitCompletionRequest` (`CRQ-*`), `submitWorkUpdate` (`WU-*`) with local image `Blob`/`File` preview, `reportObstacle` (`OBS-*`), scoped conversations (`taskId`, `projectId`, `unreadBy`), notifications, and preferences.

### 2.6 Supplier Placeholder (`frontend/src/routes/plannedAreas.js`)
- `/supplier/*` renders an unimplemented notice. Supplier data exists only inside `admin/demoData.js` (`suppliers`, `db.companyRequests`, `db.supplierOffers`, `SUP-009`).

### 2.7 Admin Dashboard (`frontend/src/pages/admin/*`)
- **Routes (21 across 9 groups in `navigation.js`):** Overview, Work Requests, Site Inspections, Quotations, Projects, Tasks & Assignments, Clients, Staff, Job Applications, Suppliers, Materials, Warehouses, Project Stock, Project Material Requests, Material Surplus, Material Transfers, Company Material Requests, Supplier Offers, Payments, Complaints, Messages, Reports, User Accounts & Permissions.
- **Profiles (`operations.js`):** Dev-only switcher between `Nour Hassan` (`CEO / Super Admin`, `groups: null`) and `Dina Amin` (`Finance administrator`, `groups: ["Finance"]`).
- **State Splits:** Module-level static exports (`clients`, `staff`, `materials`, `warehouse`, `suppliers`, `tasks`, `procurement`) sit outside mutable `db` (`projects`, `quotations`, `stocks`, `requests`, `companyRequests`, `supplierOffers`, `messages`, `records`). Operations mutate a polymorphic `db.records` queue across 8 `kind` values (`transfer`, `payment`, `work`, `job`, `registration`, `surplus`, `offer`, `complaint`).

### 2.8 Shared UI Components & Styles (`frontend/src/components/*`, `frontend/src/styles/*`)
- **`DashboardUI.jsx`:** `Panel`, `Badge`, `Select`, `DataTable` (supports `rowKeys`), `OpenLink`, `Facts`, `Progress`, `Dialog` (modal & drawer).
- **`Conversation.jsx`:** Thread direction filter (`All` / `Received` / `Sent`) + message composer calling `apply({ action: "message", id, values: { text } })`. Missing `Msubject` field required by SQL `Message`, and displays hardcoded demo copy.
- **`PhoneNavigation.jsx`:** Mobile bottom bar (up to 3 links + `Menu` trigger).
- **`styles/`:** Isolated portal CSS layers (`dashboardTokens.css`, `dashboardPrimitives.css`, `portalShell.css`) shared cleanly by Engineer and Worker; Admin and Client retain their scoped CSS (`admin.css`, `overview.css`, `client.css`).

---

## 3. Systemic Discrepancies & Anti-Schema Patterns Identified

1. **String Display IDs & Person Names Used as Primary/Foreign Keys:**
   - Frontend uses strings (`PR-101`, `ENG-01`, `WRK-01`, `TSK-101`, `MR-031`, `CMR-036`) and raw names (`"Omar Sami"`, `"Tarek Zaki"`, `"Northline Developments"`) as join keys. SQL Server uses integer identities (`User_ID`, `P_ID`, `PT_ID`, `WR_ID`, `CQ_ID`, `SI_ID`, `CMR_ID`, `SO_ID`, `PMR_ID`, `MT_ID`, `WAR_ID`, `M_ID`, `COM_ID`) plus `NVARCHAR` natural keys (`MAT_code`, `PAY_ref`).
2. **Inverted & Violated Relationship Cardinalities:**
   - **`Worker.Task_ID` (`0..1`) vs Multi-Task Arrays:** `schema.txt` puts a single nullable `Task_ID` on `dbo.Worker`. Demo code assigns `Tarek Zaki` to 2 tasks and `Mona Galal` to 3 tasks concurrently and puts `worker` on `Task`.
   - **`SiteInspection.P_ID NOT NULL`:** `schema.txt` forbids `SiteInspection` without a valid `Project(P_ID)`. Both Client and Engineer dashboards assume standalone request-stage inspections with `projectId == null`.
   - **`Payment.Supplier_offer_id NOT NULL`:** `schema.txt` models `Payment` strictly as a payment linked to a `SupplierOffer` and `Administrator` (optionally attributed to a `Project` via `PaymentProject`). Client and Admin dashboards model incoming client payments instead.
3. **Fabricated Columns & Tables (15+ categories):**
   - `Applicant` subtype / `JOB-017` job applications; Client `Individual`/`Corporate` split & company sub-fields; Engineer `available` & Worker `years`; Warehouse & Project `Reserved_Quantity` & `surplus` columns; `SurplusDeclarations`; `CompanyRequestContainsMaterial.qty`; `MaterialTransfer.request` (`PMR_ID` link); `ProjectMaterialRequestsMaterial.fulfilled`; Engineer `progressReports` / `proposedCompletion`; Worker `workUpdates`, `obstacles`, `completionRequests`, `WorkerCompletionReviews`, `LocalAttachment`; persistent `conversations` / `unread` / `M_ID` thread objects; `notifications` table; `preferences` storage; `Complaint.category` / `priority` / `resolution`; audit `history[]`.
4. **Omitted Mandatory SQL Columns (`NOT NULL` in `schema.txt`):**
   - `SignUp`: missing `Client.Caddress` (hidden optional), `Supplier.Stax_reg_no` & `Supplier.Saddress` (missing/optional), `UserAccount.Uacc_status` lifecycle (`Active | Pending | Inactive`), employee deactivation vs deletion.
   - `Project`: missing `Assignment_date`, `Pactual_end_date`.
   - `ProjectTask`: missing `PTstart_date`, `PTdescription`.
   - `SiteInspection`: missing `SIestimated_cost`, `Assignment_date`, `WorkRequestSiteInspection` links.
   - `ProjectMaterialRequest`: missing `PMRpriority`, `PMRneeded_by_date`, multi-line `ProjectMaterialRequestsMaterial`.
   - `CompanyMaterialRequest`: missing `Warehouse_id`, `CMRclosing_date`, multi-line `CompanyRequestContainsMaterial`.
   - `SupplierOffer`: stores `valid` date string instead of `SOvalidity_days INT`, flattens multi-line `OfferContainsMaterial`.
   - `MaterialTransfer`: missing `MTtype`, `Admin_id`, structured `TransferringDetails` (`Source_project`, `Destination_project`, `Involved_warehouse_id`), multi-line `TransferredMaterials`.
   - `Payment`: missing `Supplier_offer_id`, `PAYvalidation_link`, `Admin_id`, `Verification_date`.
   - `Message`: missing required `Msubject`.
5. **Production Isolation & Missing API Layer:**
   - No centralized HTTP `apiClient`, ProblemDetails handler, DTO mappers, or shared `AuthContext` exist.
   - Admin, Client, and Engineer render live demo data unconditionally with no production fail-closed API boundary. (Worker has a fail-closed dev guard, via `demoConfig.js`, which must be standardized across all 6 portals.)
   - Multi-store drift: `admin`, `client`, `engineer`, and `worker` maintain 4 independent state stores instead of deriving role views from a single canonical backend contract.
