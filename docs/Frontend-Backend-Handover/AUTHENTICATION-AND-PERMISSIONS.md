# WASLA Authentication, Session Lifecycle & Permissions

> **Security Ownership Statement:** Frontend route checks, disabled controls, and `<WorkspaceGate />` screens exist strictly for user experience and presentation clarity. **Hiding a UI control does not provide security.** Actual credential verification, password hashing, session issuance/revocation, status gating, role resolution, and row-level authorization MUST be enforced server-side on every ASP.NET Core endpoint.

---

## 1. Account Lifecycle (`UserAccount.Uacc_status`)

`dbo.UserAccount.Uacc_status` defaults to `'Pending'` and governs platform access across all five roles:

| Status | Can Sign In? | Can Access Dashboard / API? | Expected Backend Behavior | Expected Frontend Presentation |
|---|---|---|---|---|
| **`Active`** | Yes | Yes (role-scoped) | Issue session on valid credentials; authorize per subtype and record ownership. | Routes user to their role workspace (`/admin`, `/client`, `/engineer`, `/supplier`, `/worker`). |
| **`Pending`** | **No** | **No** | Reject `POST /api/v1/auth/sign-in` with `403 Forbidden` (clear `ProblemDetails.detail` noting pending approval). Reject protected endpoints with `403`. | Displays error on Sign In or `<WorkspaceGate kind="pending-account" />`. |
| **`Inactive`** | **No** | **No** | Reject `POST /api/v1/auth/sign-in` with `403 Forbidden`. Invalidate any existing session immediately on deactivation (`401`/`403`). | Displays error on Sign In or `<WorkspaceGate kind="inactive-account" />`. |

---

## 2. Subtype-Based Role Resolution

`dbo.UserAccount` has no `Role` column. The Backend resolves each user's single disjoint subtype by checking `User_ID` across the 5 subtype tables:

| Subtype Table | `role` Claim Value | Frontend Route Prefix | Registration / Creation Path |
|---|---|---|---|
| `dbo.Administrator` | `"Administrator"` | `/admin` | Created internally by Administration (never via public Sign Up). |
| `dbo.Engineer` | `"Engineer"` | `/engineer` | Created internally by Administration. |
| `dbo.Worker` | `"Worker"` | `/worker` | Created internally by Administration. |
| `dbo.Client` | `"Client"` | `/client` | Public Sign Up (`POST /api/v1/auth/register/client`) -> starts as `Pending`. |
| `dbo.Supplier` | `"Supplier"` | `/supplier` | Public Sign Up (`POST /api/v1/auth/register/supplier`) -> starts as `Pending`. |

- Public account registration supports Client and Supplier. The separate Job applicant flow collects Worker or Engineer applications without creating login credentials or granting workspace access.

---

## 3. Authentication & Session Flow

### 3.1 Sign In (`/`)
1. User enters email (`<= 254`) and non-empty password in `LoginForm.jsx`.
2. `AuthContext.signIn` calls `POST /api/v1/auth/sign-in` with `{ email, password, rememberMe }`.
3. Backend verifies password hash (never plaintext), verifies `Uacc_status = 'Active'`, resolves subtype role, sets session (recommended: `HttpOnly`, `SameSite`, `Secure` cookie matching `credentials: "include"`), and returns `{ user: UserAccountDto, expiresAt? }`.
4. `AuthContext` verifies `canAccountAuthenticate(user)` before marking `status = "authenticated"`, clears the password input, and `SignInPage` navigates to `ROLE_ROUTES[user.role]`.

### 3.2 Session Restore & Expiration
- On application load in API mode (`PROD === true`, `?mode=api`, or `VITE_FORCE_API_MODE=true`), `AuthContext` calls `GET /api/v1/auth/me`.
  - `200 OK` with `Active` user -> `status = "authenticated"`.
  - `200 OK` with `Pending` / `Inactive` user -> `status = "unauthenticated"` with `user` retained so role portals show the exact `pending-account` / `inactive-account` gate.
  - `401` or network error -> fails closed to `status = "unauthenticated"`.
- Any `401 Unauthorized` response on any `apiClient.request()` call triggers `onSessionExpired` listeners in `AuthContext`, immediately clearing `user`, resetting `status = "unauthenticated"`, and surfacing the session-expired notice.
- `signOut()` calls `POST /api/v1/auth/sign-out` and clears client auth state in a `finally` block.
- Passwords are never written to `localStorage`, `sessionStorage`, React context, or error logs (`redactSensitivePayload` strips sensitive keys). Switching between Sign In and Sign Up clears any typed password from `LoginForm` state.

---

## 4. Role & Row-Level Authorization Matrix

Backend endpoints MUST enforce all of the following rules server-side:

### Administrator (`/admin/*`)
- Manages `UserAccount` activation (`Pending -> Active`) and deactivation (`Active -> Inactive`).
- Reviews `WorkRequest`, creates `ClientQuotation`, creates `Project` from unused `Accepted` `ClientQuotation`, schedules `SiteInspection`, manages `Warehouse`/`Material`/`WarehouseMaterial`/`ProjectStock`, creates & executes `MaterialTransfer`, creates `CompanyMaterialRequest`, decides `SupplierOffer`, records & verifies `Payment` (+ `PaymentProject`), and resolves `Complaint`.
- Optional departmental scoping (`Administrator.Adepartment`, e.g., Finance vs full operations) should be confirmed and enforced server-side if Finance-only administrators are restricted from non-finance endpoints.

### Client (`/client/*`)
- Strictly scoped to `WorkRequest.Client_id == session.userId` and downstream records (`ClientQuotation`, `Project`, `ProjectTask`, `ProjectStock`, `SiteInspection` via `WorkRequestSiteInspection`).
- Can create `WorkRequest`, edit/cancel own `Pending` unquoted `WorkRequest`, accept/reject own valid `Pending` `ClientQuotation` (when no sibling quotation is already `Accepted`), send direct `Message`, and submit `Complaint`.
- Read-only on `Project`, `ProjectTask`, `ProjectStock`, and `SiteInspection`. No payment submission capability.

### Engineer (`/engineer/*`)
- **Main Engineer (`Project.Leader_eng_id == session.userId`):**
  - Full operational field scope on assigned **`In progress`** projects: create/update tasks, assign/release single-task active available workers (`Worker.Task_ID`), log `ProjectStock` consumption (`0 <= Consumed <= Allocated`), submit multi-line `ProjectMaterialRequest`, update/complete assigned `SiteInspection`, and update `Project.Pcompletion_percent` (if granted by Backend policy).
- **Task Supervisor (`ProjectTask.Supervisor_eng_id == session.userId` when NOT Main Engineer):**
  - Strictly scoped to their supervised task(s) and necessary project context only (`403` on project stock, crew assignment/release, PMR submission, or project-level completion updates).
- **`On hold` & `Completed` Project Lock:**
  - Projects with `Pstatus IN ('On hold', 'Completed')` remain visible in read-only mode. **All operational mutations MUST be rejected (`409 Conflict` or `403 Forbidden`)** until an Administrator reactivates the project.

### Worker (`/worker/*`)
- Strictly scoped to their single `Worker.Task_ID` (`0..1`), its parent `Project`, and messaging with `ProjectTask.Supervisor_eng_id` / `Project.Leader_eng_id`.
- **`Worker.Wavailability = 0` (`false`) Rule:** Availability indicates eligibility for *new* task placement ONLY. It **MUST NOT** block an active worker from viewing or starting their currently assigned `Task_ID` on an `In progress` project.
- Workers **MUST NEVER** be allowed to set `PTtask_status = 'Completed'` (`403`). Only `Supervisor_eng_id`, `Leader_eng_id`, or `Administrator` may finalize task completion.
- Tasks belonging to `On hold` or `Completed` projects are strictly read-only.

### Supplier (`/supplier/*`)
- Can view `Open` `CompanyMaterialRequest`s (`Target_unit_price` only), submit and view own `SupplierOffer`s (`Supplier_id == session.userId`), view read-only `Payment`s tied to own `SupplierOffer`s, send direct `Message`s, and submit/view own `Complaint`s.
- **Forbidden (`403`):** Deciding `SupplierOffer.SOstatus`, modifying `CompanyMaterialRequest`, or creating/verifying `Payment`.

---

## 5. Employee Deactivation / Termination Rule

- Terminating or deactivating an employee (`Administrator`, `Engineer`, or `Worker`) sets `UserAccount.Uacc_status = 'Inactive'`.
- **NEVER hard-delete `UserAccount` or subtype rows**, so historical foreign keys (`Leader_eng_id`, `Supervisor_eng_id`, `Cond_Engineer_ID`, `Admin_id`, `Sender_ID`, `Recipient_ID`) remain intact.
- When deactivating a `Worker`, Backend MUST atomically execute in a transaction:
  ```sql
  UPDATE dbo.UserAccount SET Uacc_status = 'Inactive' WHERE User_ID = @UserId;
  UPDATE dbo.Worker SET Task_ID = NULL, Assignment_date = NULL, Wavailability = 0 WHERE User_ID = @UserId;
  ```
- When deactivating an `Engineer` or `Administrator`, active project/task handoff reassignment remains an explicit administrative step; their historical records stay preserved.
