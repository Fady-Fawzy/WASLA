# WASLA Frontend — Complete Route Inventory (Phase Zero Audit)

**Audit Scope:** Full source-code inspection of `frontend/src/App.jsx`, `frontend/src/pages/auth/*`, `frontend/src/pages/admin/*`, `frontend/src/pages/client/*`, `frontend/src/pages/engineer/*`, `frontend/src/pages/worker/*`, `frontend/src/pages/supplier/*`, `frontend/src/context/AuthContext.jsx`, and `frontend/src/components/common/WorkspaceGate.jsx`.
**Authoritative Schema:** `schema.txt` (`WASLA_DB`, 29 SQL Server tables, strictly read-only).

---

## 1. Master Route Inventory Table

| Route | Page | Access Role | Current Status | Missing Requirements | Action |
|---|---|---|---|---|---|
| `/` | Sign In (`AuthLayout` -> `SignInPage`) | Public | Implemented (`LoginForm` + `LogoIntro`) | Preserve & consume safe `returnTo` (`?redirect=`) after sign-in; route "Forgot password?" to dedicated recovery page; show session-expired banner cleanly. | Enhance `SignInPage.jsx` & `LoginForm.jsx` |
| `/auth/sign-in` | Sign In alias (`AuthLayout` -> `SignInPage`) | Public | Accidental catch-all only (no explicit route match) | Explicit route match in `App.jsx` so valid auth routes are distinct from 404 fallback. | Match explicitly in `App.jsx` |
| `/auth/sign-up` | Sign Up | Public | Client and Supplier registration, Worker and Engineer applications | Applications use the dedicated recruitment endpoint | Verify both flows |
| `/auth/forgot-password` | Forgot Password (`PasswordRecoveryPage`) | Public | **Missing** (currently inline `PendingBackendError` button in `LoginForm`) | Dedicated email entry, validation, loading, generic non-enumerating confirmation, honest Pending Backend handling without faking reset. | **Implement** |
| `/auth/reset-password` | Reset Password (`ResetPasswordPage`) | Public (token query param) | **Missing** | Invalid/missing/expired token state, password + confirm password form, validation, loading, honest Pending Backend / error handling without faking reset. | **Implement** |
| `/account/pending` | Pending Account Status Screen | `Pending` account / Public status route | **Partially implemented** (inline `<WorkspaceGate kind="pending-account" />` only, no route or sign-out action) | Dedicated route + reusable polished status screen with Sign Out & Return to Sign In. | **Implement** |
| `/account/inactive` | Inactive Account Status Screen | `Inactive` account / Public status route | **Partially implemented** (inline `<WorkspaceGate kind="inactive-account" />` only, no route or sign-out action) | Dedicated route + reusable polished unavailable-account screen without exposing sensitive admin details. | **Implement** |
| `/forbidden` | 403 Forbidden Page | Authenticated (wrong role) / Direct route | **Partially implemented** (`<WorkspaceGate kind="role-restricted" />` lacks authorized-dashboard return button & Sign Out) | Proper 403 screen + `/forbidden` route with clear title, short explanation, `"Go to <Role> Dashboard"` button, and `"Sign out"` action. | **Implement** |
| `/*` (any unmatched global URL) | 404 Not Found Page | Public / Authenticated | **Missing** (`App.jsx` silently renders `SignInPage` for invalid URLs!) | Global 404 Not Found fallback with role-aware `"Return to <Role> Dashboard"` (when authenticated) and `"Go to Sign In"`. | **Implement** |
| `/admin` | Admin Overview (`AdminPage`) | `Administrator` (`Active`) | Implemented (Preview shell + API fail-closed gate) | Use centralized `ProtectedRoute` (enforcing role isolation even when signed in under dev preview, `session-expired`, `unknown-role`, `returnTo`); navigate to `/` on Sign Out; add missing empty states in `Communication` & `Reports`. | Harden guard, sign-out & empty states |
| `/admin/work-requests` | Admin Work Requests (`Module`) | `Administrator` (`Active`, Operations) | Implemented | Inherit centralized route guard & sign-out redirect. | Verify via guard |
| `/admin/site-inspections` | Admin Site Inspections (`Module`) | `Administrator` (`Active`, Operations) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/quotations` | Admin Quotations (`Module`) | `Administrator` (`Active`, Operations) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/projects` | Admin Projects (`Projects`) | `Administrator` (`Active`, Projects) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/tasks-assignments` | Admin Tasks & Assignments (`Module`) | `Administrator` (`Active`, Projects) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/pending-accounts` | Admin Pending Accounts (`ReviewQueue`) | `Administrator` (`Active`, People) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/clients` | Admin Clients Directory (`Module`) | `Administrator` (`Active`, People) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/staff` | Admin Staff Directory (`StaffDirectory`) | `Administrator` (`Active`, People) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/suppliers` | Admin Suppliers Directory (`Module`) | `Administrator` (`Active`, People) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/materials` | Admin Materials Catalog (`Module`) | `Administrator` (`Active`, Inventory) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/warehouses` | Admin Warehouses & Stock (`Module`) | `Administrator` (`Active`, Inventory) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/project-stock` | Admin Project Stock (`Module`) | `Administrator` (`Active`, Inventory) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/project-material-requests` | Admin PMRs (`Inventory` tab) | `Administrator` (`Active`, Inventory) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/material-transfers` | Admin Material Transfers (`ReviewQueue`) | `Administrator` (`Active`, Inventory) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/company-material-requests` | Admin CMRs (`CompanyRequests`) | `Administrator` (`Active`, Procurement) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/supplier-offers` | Admin Supplier Offers (`SupplierOffers`) | `Administrator` (`Active`, Procurement) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/payments` | Admin Supplier Payments (`Finance`) | `Administrator` (`Active`, Finance) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/complaints` | Admin Complaints (`Complaints`) | `Administrator` (`Active`, Communication) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/messages` | Admin Messages (`MessageInbox`) | `Administrator` (`Active`, Communication) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/admin/reports` | Admin Management Reports (`Reports`) | `Administrator` (`Active`, Management) | Implemented | Add empty-state guard in `ReportChart` when a series has zero rows. | Harden empty state |
| `/admin/user-accounts-permissions` | Admin User Accounts & Permissions (`Module`) | `Administrator` (`Active`, Management) | Implemented | Inherit centralized route guard; employee deactivation sets `Inactive` cleanly. | Verify via guard |
| `/admin/job-applications` | Job applications | Active Administrator with People access | Preview queue and API reader implemented; backend storage pending | Direct entry is guarded | Verify server authorization |
| `/admin/material-surplus` | Legacy Unsupported Notice | `Administrator` (`Active`) | Implemented (redirects to Material Transfers) | Inherit centralized route guard. | Preserve notice |
| `/admin/*` (unknown nested path) | Admin Nested 404 | `Administrator` (`Active`) | Bare `"Unknown page"` text + `"This page is unavailable for your current administrator permissions."` (misleading permission error on invalid URL!) | Distinguish unknown nested URL (404 Not Found panel with `"Return to overview"`) from permission-restricted valid Admin route. | **Fix** in `AdminPage.jsx` |
| `/client` | Client Overview (`ClientPage`) | `Client` (`Active`) | Implemented | Use centralized `ProtectedRoute` + navigate `/` on Sign Out. | Harden guard & sign-out |
| `/client/requests` | Client Work Requests (`Records`) | `Client` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/client/inspections` | Client Site Inspections (`Records`) | `Client` (`Active`) | Implemented (read-only) | Inherit centralized route guard. | Verify via guard |
| `/client/quotations` | Client Quotations (`Records`) | `Client` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/client/projects` | Client Projects (`Records`) | `Client` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/client/messages` | Client Messages (`Messages`) | `Client` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/client/complaints` | Client Complaints (`Records`) | `Client` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/client/profile` | Client Profile (`Account`) | `Client` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/client/settings` | Client Settings (`Account`) | `Client` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/client/payments` | Legacy Unsupported Notice | `Client` (`Active`) | Implemented (honest unavailable notice) | Inherit centralized route guard. | Preserve notice |
| `/client/*` (unknown nested path) | Client Nested 404 | `Client` (`Active`) | Minimal `<h1>Page unavailable</h1><Link>` | Consistent 404 panel with explanation and `"Return to Client Overview"` button. | **Polish** in `ClientPage.jsx` |
| `/engineer` | Engineer Overview (`EngineerPage`) | `Engineer` (`Active`) | Implemented | Use centralized `ProtectedRoute` + navigate `/` on Sign Out. | Harden guard & sign-out |
| `/engineer/projects` | Assigned Projects (`Projects`) | `Engineer` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/engineer/inspections` | Site Inspections (`Inspections`) | `Engineer` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/engineer/tasks` | Tasks & Crew (`TasksAndCrew`) | `Engineer` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/engineer/materials` | Materials & Stock (`Materials`) | `Engineer` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/engineer/reports` | Project Progress (`Reports`) | `Engineer` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/engineer/messages` | Engineer Messages (`Messages`) | `Engineer` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/engineer/profile` | Engineer Profile (`Account`) | `Engineer` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/engineer/settings` | Engineer Settings (`Account`) | `Engineer` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/engineer/*` (unknown nested path) | Engineer Nested 404 | `Engineer` (`Active`) | Minimal `<Panel title="Page unavailable">` | Consistent 404 panel with explanation and `"Return to Engineer Overview"` button. | **Polish** in `EngineerPage.jsx` |
| `/worker` | Worker Overview (`WorkerPage`) | `Worker` (`Active`) | Implemented | Use centralized `ProtectedRoute` + navigate `/` on Sign Out. | Harden guard & sign-out |
| `/worker/tasks` | Worker Assigned Task (`Tasks`) | `Worker` (`Active`) | Implemented (`0..1` `Worker.Task_ID`) | Inherit centralized route guard. | Verify via guard |
| `/worker/messages` | Worker Messages (`Messages`) | `Worker` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/worker/profile` | Worker Profile (`Account`) | `Worker` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/worker/settings` | Worker Settings (`Account`) | `Worker` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/worker/updates` | Legacy Unsupported Notice | `Worker` (`Active`) | Implemented (directs to Messages) | Inherit centralized route guard. | Preserve notice |
| `/worker/*` (unknown nested path) | Worker Nested 404 | `Worker` (`Active`) | Minimal `<Panel title="Page unavailable">` | Consistent 404 panel with explanation and `"Return to Worker Overview"` button. | **Polish** in `WorkerPage.jsx` |
| `/supplier` | Supplier Overview (`SupplierPage`) | `Supplier` (`Active`) | Implemented | Use centralized `ProtectedRoute` + navigate `/` on Sign Out. | Harden guard & sign-out |
| `/supplier/requests` | Company Material Requests (`CompanyRequests`) | `Supplier` (`Active`) | Implemented (`Target_unit_price` only) | Inherit centralized route guard. | Verify via guard |
| `/supplier/offers` | Supplier Offers (`Offers`) | `Supplier` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/supplier/payments` | Supplier Payments (`Payments`) | `Supplier` (`Active`) | Implemented (read-only) | Inherit centralized route guard. | Verify via guard |
| `/supplier/messages` | Supplier Messages (`Messages`) | `Supplier` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/supplier/complaints` | Supplier Complaints (`Complaints`) | `Supplier` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/supplier/profile` | Supplier Profile (`Account`) | `Supplier` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/supplier/settings` | Supplier Settings (`Account`) | `Supplier` (`Active`) | Implemented | Inherit centralized route guard. | Verify via guard |
| `/supplier/*` (unknown nested path) | Supplier Nested 404 | `Supplier` (`Active`) | Minimal `<Panel title="Page unavailable">` | Consistent 404 panel with explanation and `"Return to Supplier Overview"` button. | **Polish** in `SupplierPage.jsx` |

---

## 2. Phase Zero Discovery Summary — Critical Findings

1. **Missing Global 404 Fallback:** `App.jsx` routed all unmatched paths to `<AuthEntry />` (`SignInPage`) instead of a 404 Not Found screen.
2. **Missing Forgot Password & Reset Password Pages:** Clicking `"Forgot password?"` on Sign In had no dedicated page flow (`/auth/forgot-password` and `/auth/reset-password`).
3. **Incomplete 403 Forbidden & Role Isolation:**
   - Signed-in users in local preview mode could open another role's URL (`/admin`, `/client`, `/engineer`) without hitting a 403 guard.
   - `WorkspaceGate` (`role-restricted`) lacked both a safe `"Return to <Role> Dashboard"` button and a `"Sign out"` button.
   - Unknown/invalid roles had no dedicated fail-closed screen.
4. **Incomplete Session Expiration & Return-to-Page Flow:**
   - `AuthContext` lacked an explicit `sessionExpired` state and loop-free return-to-page (`?redirect=`) handling across protected routes and `SignInPage`.
   - Clicking **Sign out** cleared auth state without navigating back to `/` (leaving users stranded on the dashboard URL).
5. **Misleading Admin Unknown Nested Route Message:** Navigating to `/admin/nonexistent` previously displayed `"This page is unavailable for your current administrator permissions."` instead of a 404 page-not-found panel.
6. **Minor Empty-State Gaps:** Admin `Communication` (`OverviewPanels.jsx`) and `ReportChart` (`Reports.jsx`) lacked explicit empty-state paragraphs when arrays were empty.

---

## 3. Post-Implementation Resolution Status

All six Phase Zero findings have been resolved and verified in Node unit tests (64/64), Vite production build (`vite build`), and live Playwright QA (46 functional/security assertions + 78 responsive viewport checks):

- **Global 404 Fallback (`/*`):** Implemented via `SystemStatusPage kind="not-found"` in `frontend/src/App.jsx`.
- **Forgot Password & Reset Password:** Implemented at `/auth/forgot-password` and `/auth/reset-password` (`frontend/src/pages/auth/PasswordRecoveryPages.jsx`), linked from `LoginForm`, wired to `/api/v1/auth/forgot-password` and `/api/v1/auth/reset-password`, with honest `PendingBackendError` behavior when Backend is absent.
- **Centralized Route Guards & System Screens:** Implemented in `frontend/src/routes/routeAccess.js` and `frontend/src/components/common/ProtectedRoute.jsx` covering `/forbidden`, `/account/pending`, `/account/inactive`, `session-expired` (`401`), fail-closed `unknown-role`, and safe `?redirect=` preservation.
- **Sign-Out Redirects:** All five dashboards (`Admin`, `Client`, `Engineer`, `Worker`, `Supplier`) now await `auth.signOut()` and redirect cleanly to `/`.
- **Nested 404 Separation:** All five dashboards render `NestedNotFoundPanel` for unknown nested routes; `AdminPage.jsx` cleanly separates unknown nested routes (`404 · Page not found`) from permission-restricted Admin sections (`403 · Section restricted`).
- **Empty States:** Added explicit empty-state feedback in Admin `Communication` (`OverviewPanels.jsx`) and `ReportChart` (`Reports.jsx`).
- **Full Production Readiness Specification:** See [FINAL-PRODUCTION-READINESS.md](file:///c:/Users/PC/Desktop/data-base-wasla/docs/Frontend-Backend-Handover/FINAL-PRODUCTION-READINESS.md).
