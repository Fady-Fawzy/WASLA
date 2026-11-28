# WASLA Frontend — Final Production Readiness & Backend Handover Specification

**Prepared For:** WASLA Backend Engineering Team & Project Review
**Frontend Stack:** React 19, JavaScript (ESM), Vite 8, React Router 8, CSS
**Authoritative Database Contract:** `schema.txt` (`WASLA_DB` — 29 SQL Server tables, strictly read-only during frontend work)
**Overall Production Readiness Classification:** **Ready with Documented Dependencies**

> The WASLA frontend application lifecycle — public authentication, password recovery, account status gates, centralized 403/404/session-expiry boundaries, and all five operational role portals — is implemented, aligned with `schema.txt`, verified in Node unit tests (64/64) and Vite production build, and verified in live Playwright browser tests across desktop, tablet, and mobile viewports. Full production activation awaits Backend implementation of the `/api/v1/*` API endpoints (currently `backend/src/WASLA.API/Program.cs` exposes `GET /health` only).

---

## Section A — Complete Route Inventory

| Route | Component / View | Access Role & Status | Runtime Status |
|---|---|---|---|
| `/` | Sign In (`AuthLayout` -> `SignInPage`) | Public (consumes safe `?redirect=`) | Implemented & verified |
| `/auth/sign-in` | Sign In alias (`AuthLayout` -> `SignInPage`) | Public | Implemented & verified |
| `/auth/sign-up` | Sign Up (`AuthLayout` -> `SignUpPage`) | Public (`Client`, `Supplier` only) | Implemented & verified |
| `/auth/forgot-password` | Forgot Password (`ForgotPasswordPage`) | Public | Implemented (awaiting Backend endpoint) |
| `/auth/reset-password` | Reset Password (`ResetPasswordPage`, `?token=`) | Public (token-gated) | Implemented (awaiting Backend endpoint) |
| `/forbidden` | 403 Access Forbidden (`SystemStatusPage`) | Public / Authenticated (role-aware CTA) | Implemented & verified |
| `/account/pending` | Pending Account Status (`SystemStatusPage`) | `Pending` account / Direct status route | Implemented & verified |
| `/account/inactive` | Inactive Account Status (`SystemStatusPage`) | `Inactive` account / Direct status route | Implemented & verified |
| `/*` (unmatched global) | 404 Page Not Found (`SystemStatusPage`) | Public / Authenticated (role-aware CTA) | Implemented & verified |
| `/admin` | Admin Overview (`AdminPage`) | `Administrator` (`Active`) | Implemented (API fail-closed + dev preview) |
| `/admin/work-requests` | Work Requests | `Administrator` (`Active`, Operations) | Implemented |
| `/admin/site-inspections` | Site Inspections | `Administrator` (`Active`, Operations) | Implemented |
| `/admin/quotations` | Quotations | `Administrator` (`Active`, Operations) | Implemented |
| `/admin/projects` | Projects | `Administrator` (`Active`, Projects) | Implemented |
| `/admin/tasks-assignments` | Tasks & Assignments | `Administrator` (`Active`, Projects) | Implemented |
| `/admin/pending-accounts` | Pending Accounts | `Administrator` (`Active`, People) | Implemented |
| `/admin/clients` | Clients Directory | `Administrator` (`Active`, People) | Implemented |
| `/admin/staff` | Staff Directory | `Administrator` (`Active`, People) | Implemented |
| `/admin/suppliers` | Suppliers Directory | `Administrator` (`Active`, People) | Implemented |
| `/admin/materials` | Materials Catalog | `Administrator` (`Active`, Inventory) | Implemented |
| `/admin/warehouses` | Warehouses & Stock | `Administrator` (`Active`, Inventory) | Implemented |
| `/admin/project-stock` | Project Stock | `Administrator` (`Active`, Inventory) | Implemented |
| `/admin/project-material-requests` | Project Material Requests | `Administrator` (`Active`, Inventory) | Implemented |
| `/admin/material-transfers` | Material Transfers | `Administrator` (`Active`, Inventory) | Implemented |
| `/admin/company-material-requests` | Company Material Requests | `Administrator` (`Active`, Procurement) | Implemented |
| `/admin/supplier-offers` | Supplier Offers | `Administrator` (`Active`, Procurement) | Implemented |
| `/admin/payments` | Supplier Payments | `Administrator` (`Active`, Finance) | Implemented |
| `/admin/complaints` | Complaints | `Administrator` (`Active`, Communication) | Implemented |
| `/admin/messages` | Messages | `Administrator` (`Active`, Communication) | Implemented |
| `/admin/reports` | Management Reports | `Administrator` (`Active`, Management) | Implemented |
| `/admin/user-accounts-permissions` | User Accounts & Permissions | `Administrator` (`Active`, Management) | Implemented |
| `/admin/job-applications` | Job applications | Active Administrator with People access | Preview queue and API reader implemented; backend storage pending |
| `/admin/material-surplus` | Legacy Unsupported Notice | `Administrator` (`Active`) | Explicitly unavailable (links to Material Transfers) |
| `/admin/*` (invalid nested) | Admin Nested 404 (`NestedNotFoundPanel`) | `Administrator` (`Active`) | Implemented & verified |
| `/client` | Client Overview (`ClientPage`) | `Client` (`Active`) | Implemented (API fail-closed + dev preview) |
| `/client/requests` | My Requests | `Client` (`Active`) | Implemented |
| `/client/inspections` | Site Inspections (read-only) | `Client` (`Active`) | Implemented |
| `/client/quotations` | Quotations | `Client` (`Active`) | Implemented |
| `/client/projects` | My Projects | `Client` (`Active`) | Implemented |
| `/client/messages` | Messages | `Client` (`Active`) | Implemented |
| `/client/complaints` | Complaints | `Client` (`Active`) | Implemented |
| `/client/profile` | My Profile | `Client` (`Active`) | Implemented |
| `/client/settings` | Settings | `Client` (`Active`) | Implemented |
| `/client/payments` | Legacy Unsupported Notice | `Client` (`Active`) | Explicitly unavailable (schema has supplier-only payments) |
| `/client/*` (invalid nested) | Client Nested 404 (`NestedNotFoundPanel`) | `Client` (`Active`) | Implemented & verified |
| `/engineer` | Engineer Overview (`EngineerPage`) | `Engineer` (`Active`) | Implemented (API fail-closed + dev preview) |
| `/engineer/projects` | Assigned Projects | `Engineer` (`Active`) | Implemented |
| `/engineer/inspections` | Site Inspections | `Engineer` (`Active`) | Implemented |
| `/engineer/tasks` | Tasks & Crew | `Engineer` (`Active`) | Implemented |
| `/engineer/materials` | Materials & Stock | `Engineer` (`Active`) | Implemented |
| `/engineer/reports` | Project Progress | `Engineer` (`Active`) | Implemented |
| `/engineer/messages` | Messages | `Engineer` (`Active`) | Implemented |
| `/engineer/profile` | My Profile | `Engineer` (`Active`) | Implemented |
| `/engineer/settings` | Settings | `Engineer` (`Active`) | Implemented |
| `/engineer/*` (invalid nested) | Engineer Nested 404 (`NestedNotFoundPanel`) | `Engineer` (`Active`) | Implemented & verified |
| `/worker` | Worker Overview (`WorkerPage`) | `Worker` (`Active`) | Implemented (API fail-closed + dev preview) |
| `/worker/tasks` | My Assigned Task (`0..1`) | `Worker` (`Active`) | Implemented |
| `/worker/messages` | Messages | `Worker` (`Active`) | Implemented |
| `/worker/profile` | My Profile | `Worker` (`Active`) | Implemented |
| `/worker/settings` | Settings | `Worker` (`Active`) | Implemented |
| `/worker/updates` | Legacy Unsupported Notice | `Worker` (`Active`) | Explicitly unavailable (directs to Messages) |
| `/worker/*` (invalid nested) | Worker Nested 404 (`NestedNotFoundPanel`) | `Worker` (`Active`) | Implemented & verified |
| `/supplier` | Supplier Overview (`SupplierPage`) | `Supplier` (`Active`) | Implemented (API fail-closed + dev preview) |
| `/supplier/requests` | Company Material Requests | `Supplier` (`Active`) | Implemented |
| `/supplier/offers` | My Offers | `Supplier` (`Active`) | Implemented |
| `/supplier/payments` | Payments (read-only) | `Supplier` (`Active`) | Implemented |
| `/supplier/messages` | Messages | `Supplier` (`Active`) | Implemented |
| `/supplier/complaints` | Complaints | `Supplier` (`Active`) | Implemented |
| `/supplier/profile` | My Profile | `Supplier` (`Active`) | Implemented |
| `/supplier/settings` | Settings | `Supplier` (`Active`) | Implemented |
| `/supplier/*` (invalid nested) | Supplier Nested 404 (`NestedNotFoundPanel`) | `Supplier` (`Active`) | Implemented & verified |

---

## Section B — Authentication Contract Requirements

1. **Session Transport & Cookie Policy:**
   - `frontend/src/services/api/apiClient.js` sends `credentials: "include"` on all `/api/v1/*` requests.
   - Backend must issue `HttpOnly`, `Secure` (in HTTPS production), `SameSite` session cookies and configure CORS with `AllowCredentials()` and explicit frontend origin(s).
   - The frontend never stores tokens or passwords in `localStorage` or `sessionStorage`.
2. **Account Status Enforcement (`UserAccount.Acc_status`):**
   - Only `Active` accounts may authenticate and access operational workspaces.
   - New `Client` and `Supplier` sign-ups must be created in `Pending` status until activated by an Administrator.
   - When a `Pending` or `Inactive` user attempts to sign in, Backend should return HTTP `403` with `application/problem+json` containing `code: "ACCOUNT_PENDING"` or `"ACCOUNT_INACTIVE"` and `accStatus: "Pending" | "Inactive"`. The frontend routes these directly to `/account/pending` or `/account/inactive` without exposing internal admin details.
3. **Session Expiration (`401`):**
   - Any `401 Unauthorized` response from `/api/v1/*` triggers `apiClient`'s `onSessionExpired` listeners, clearing `AuthContext` state, setting `sessionExpired = true`, and rendering the `"Your session has expired"` gate with a safe `/?redirect=<encoded-path>` link.
   - Open redirects (`https://...`, `//...`, backslashes, CRLF), auth/system paths (`/`, `/auth/*`, `/forbidden`, `/account/*`), and non-owned role paths are strictly stripped by `frontend/src/routes/routeAccess.js` to prevent redirect loops and unauthorized landings.
4. **Sign Out Lifecycle:**
   - Clicking **Sign out** in any of the 5 dashboards calls `POST /api/v1/auth/sign-out`, clears client auth state even if the network fails, and navigates cleanly to `/` with `{ replace: true }`.
5. **Password Recovery & Reset:**
   - `POST /api/v1/auth/forgot-password` must always return a generic `200 OK` / `202 Accepted` response regardless of whether the email exists, preventing account enumeration.
   - `POST /api/v1/auth/reset-password` must validate single-use time-limited reset tokens, enforce password strength (`10`–`128` chars, letter + digit), return `410 Gone` or `400 Bad Request` with `code: "EXPIRED_RESET_TOKEN" | "INVALID_RESET_TOKEN"` when invalid/expired, and invalidate existing sessions on password update.

---

## Section C — Authorization Requirements

1. **Five Schema Role Subtypes (`UserAccount` specializations):**
   - `Administrator` -> `/admin`
   - `Engineer` -> `/engineer`
   - `Client` -> `/client`
   - `Supplier` -> `/supplier`
   - `Worker` -> `/worker`
2. **Fail-Closed Role Handling:**
   - `frontend/src/routes/routeAccess.js` (`isValidRole`, `resolveRouteAccess`) strictly validates roles against `ROLE_SUBTYPES`.
   - Unknown, missing, or unsupported roles (e.g., `"Applicant"`, `""`, `null`) fail closed to the `"Account role could not be verified"` screen and **never** default to Client or any other dashboard.
3. **Cross-Role Isolation (403 Forbidden):**
   - Any signed-in user navigating to a portal owned by another role receives the branded **403 Access Forbidden** screen with a safe `"Go to <Role> Dashboard"` button and a `"Sign out"` button.
   - `App.jsx` wraps lazy-loaded portal chunks inside `<ProtectedRoute>`, preventing unauthorized users from even triggering chunk download.
   - Within `/admin/*`, section-level permissions (e.g., Finance Administrator visiting `/admin/projects`) show `"403 · Section restricted"`, distinct from unknown URLs which show `"404 · Page not found"`.
4. **Backend Enforcement Mandate:**
   - Frontend guards are UX and presentation boundaries only. Every `/api/v1/*` endpoint **must** independently enforce authentication, `Acc_status = 'Active'`, role ownership, project/task/supplier record scoping, and read-only constraints (`On hold` / `Completed` projects).

---

## Section D — Missing Backend Dependencies

Inspection of `backend/src/WASLA.API/Program.cs` confirms that the Backend currently exposes **`GET /health` only**. Every application endpoint below is required before switching the frontend from local development preview (`vite dev`) to live API operation (`vite build` / `?mode=api`):

1. **Authentication & Recovery (`/api/v1/auth/*`):** `sign-in`, `sign-out`, `me`, `register/client`, `register/supplier`, `forgot-password`, `reset-password`.
2. **Account Lifecycle (`/api/v1/accounts/*`):** list accounts, create internal staff accounts, activate/deactivate `Acc_status`, deactivate workers while clearing `Worker.Task_ID`.
3. **Projects & Pre-Project Flow (`/api/v1/work-requests/*`, `/api/v1/quotations/*`, `/api/v1/projects/*`, `/api/v1/site-inspections/*`):** client work requests, quotation decisions, admin project creation from accepted quotations, project completion updates, scheduled/completed inspections (`P_ID NOT NULL`, `Cost >= 0`).
4. **Tasks & Crew (`/api/v1/tasks/*`, `/api/v1/workers/*/assignment`):** Main Engineer / Task Supervisor task CRUD, single `0..1` `Worker.Task_ID` assignment, worker `Pending -> In progress` transitions.
5. **Inventory & Procurement (`/api/v1/materials/*`, `/api/v1/warehouses/*`, `/api/v1/project-stock/*`, `/api/v1/project-material-requests/*`, `/api/v1/material-transfers/*`, `/api/v1/company-material-requests/*`, `/api/v1/supplier-offers/*`):** stock balances (`Allocated - Consumed`), direct transfer approval/dispatch/receipt (no reservation columns), CMR target unit price only, multi-line supplier offers.
6. **Supplier Payments, Messaging & Complaints (`/api/v1/payments/*`, `/api/v1/messages/*`, `/api/v1/complaints/*`):** Finance Admin verification of supplier payments, direct messages requiring `Msubject`, client/supplier complaints.
7. **Admin Full API Shell Hydration:** `AdminApiShell` (`frontend/src/pages/admin/AdminPage.jsx`) fetches all admin collections in parallel and intentionally holds behind `WorkspaceGate kind="pending-backend"` until the Backend admin mutation endpoints are live so no partial/fake writes occur.

---

## Section E — Required API Contracts

Full request/response payloads and DTO field mappings are documented in [FRONTEND-API-CONTRACT.md](file:///c:/Users/PC/Desktop/data-base-wasla/docs/Frontend-Backend-Handover/FRONTEND-API-CONTRACT.md) and [DATABASE-FRONTEND-MAPPING.md](file:///c:/Users/PC/Desktop/data-base-wasla/docs/Frontend-Backend-Handover/DATABASE-FRONTEND-MAPPING.md). Key authentication & recovery contracts added/confirmed during production readiness hardening:

| Method & Endpoint | Request Body | Success Response | Error Contract (`application/problem+json`) |
|---|---|---|---|
| `POST /api/v1/auth/sign-in` | `{ email, password, rememberMe }` | `200 OK` `{ user: UserAccountDto, expiresAt }` + `Set-Cookie` | `401` invalid credentials; `403` `{ title, detail, code: "ACCOUNT_PENDING" \| "ACCOUNT_INACTIVE", accStatus }` |
| `GET /api/v1/auth/me` | — (cookie) | `200 OK` `UserAccountDto` | `401` expired/missing session |
| `POST /api/v1/auth/sign-out` | — (cookie) | `204 No Content` or `200 OK` + expire cookie | — |
| `POST /api/v1/auth/register/client` | `{ name, email, password, phone?, clientType, address }` | `201 Created` `{ userId, role: "Client", accStatus: "Pending" }` | `400`/`409`/`422` validation or duplicate email |
| `POST /api/v1/auth/register/supplier` | `{ name, email, password, phone?, taxRegNo, address }` | `201 Created` `{ userId, role: "Supplier", accStatus: "Pending" }` | `400`/`409`/`422` validation or duplicate email/taxRegNo |
| `POST /api/v1/auth/forgot-password` | `{ email }` | `200 OK` `{ accepted: true }` (always non-enumerating) | `400`/`422` invalid email format; `429` rate limited |
| `POST /api/v1/auth/reset-password` | `{ token, password }` | `200 OK` `{ updated: true }` | `410` or `400` `{ code: "EXPIRED_RESET_TOKEN" \| "INVALID_RESET_TOKEN" }`; `422` weak password |
| `GET /health` | — | `200 OK` `"Healthy"` | Currently the only live Backend endpoint |

---

## Section F — Unsupported Features (Intentionally Excluded per `schema.txt`)

The following features are **not supported** by the approved 29-table SQL schema (`schema.txt`) and are intentionally omitted or guarded by explicit unavailable screens (never faked):

1. **Job applications.** Public Worker and Engineer applications are available in preview. Production intake and review require the recruitment endpoints.
2. **Client Payment Submissions:** `Payment` in `schema.txt` models WASLA-to-Supplier payments (`Pay_supplier_id`, `SO_id`) only; `/client/payments` displays an explicit unavailable notice.
3. **Inventory Reservations & Material Surplus:** No reservation or surplus tables/columns exist; stock balances compute strictly `Allocated - Consumed` and `/admin/material-surplus` directs to Material Transfers.
4. **Worker Direct Completion & Daily Work Logs:** Workers hold `0..1` `Worker.Task_ID`, may transition `Pending -> In progress` on active projects, and cannot mark tasks `Completed` or submit fabricated daily log tables (`/worker/updates` directs to Messages).
5. **Pre-Project Site Inspections:** `SiteInspection.P_ID` is `NOT NULL`; inspections always link to an existing project (`WorkRequestSiteInspection` links optional work-request context).
6. **Self-Service Signed-In Password Change & Profile Mutation Endpoints:** Settings panels across portals honestly indicate that password updates require Backend support rather than faking local saves.

---

## Section G — Production Readiness Status

| Area / Capability | Status | Evidence & Notes |
|---|---|---|
| Public Sign In & Sign Up (Client / Supplier) | **Implemented and tested** | Validated in `authAlignment.test.js`, production build, and Playwright across 6 viewports. |
| Forgot Password & Reset Password UI + Client Contracts | **Implemented but awaiting Backend** | Full validation, loading, non-enumerating confirmation, missing/expired token recovery, and honest `PendingBackendError` handling verified via Node tests & mocked Playwright API routes. |
| 403 Forbidden, Global 404, Nested 404s, Pending/Inactive Screens | **Implemented and tested** | Centralized in `routeAccess.js`, `ProtectedRoute.jsx`, and `WorkspaceGate.jsx`; verified across all 5 portals in Playwright. |
| Session Expiration (`401`), Fail-Closed Unknown Roles & Safe `?redirect=` | **Implemented and tested** | Loop-free return-to-page sanitization, open-redirect blocking, and fail-closed role verification proven in `routeAccess.test.js` and Playwright mocked API tests. |
| Complete Sign-Out Navigation Flow (All 5 Portals) | **Implemented and tested** | All 5 role portals clear session state and navigate cleanly to `/` on Sign Out. |
| Client, Engineer, Worker & Supplier Operational Portals | **Implemented but awaiting Backend** | Schema-aligned UI, permissions, empty states, and API shells ready; fail closed in production build until Backend `/api/v1/*` endpoints are deployed. |
| Admin Operational Portal (Preview & API Shell) | **Implemented but awaiting Backend** | Preview shell verified across all Admin routes & Finance/Operations permissions; `AdminApiShell` awaits live Backend admin CRUD endpoints before enabling production writes. |
| Responsive Design (`1920×1080` down to `360×800`) | **Implemented and tested** | 78/78 Playwright viewport checks passed with 0 horizontal overflow, 0 uncaught page errors, and 0 unexpected console errors. |
| Live End-to-End Persistence with ASP.NET Core & SQL Server | **Blocked** | Blocked on Backend team implementing `/api/v1/*` endpoints (currently only `GET /health` exists in `backend/src/WASLA.API/Program.cs`). |
| Applicant Workflows, Client Payments, Inventory Reservations, Worker Daily Logs | **Not applicable** | Explicitly out of scope per authoritative `schema.txt`. |
