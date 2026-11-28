# WASLA — Complete API Data Contracts Specification (`API-DATA-CONTRACTS.md`)

**Document Role:** Detailed Request, Response, Validation, Error, Frontend Behavior & SQL Database Contract for All 63 Endpoint IDs
**Source Evidence:** `frontend/src/services/api/apiClient.js`, `mappers.js`, `schema/waslaSchema.js`, `domains/*.js`, `context/AuthContext.jsx`, `pages/*/*Page.jsx`, `backend/src/WASLA.API/Program.cs`, and `schema.txt`
**Companion Documents:** [`API-ENDPOINTS.md`](./API-ENDPOINTS.md) | [`API-INTEGRATION-STATUS.md`](./API-INTEGRATION-STATUS.md)

---

## 0. Global Transport, Envelope & Error Contracts

### 0.1 Base URL, Headers & Session Credentials (`frontend/src/services/api/apiClient.js`)
- **Base URL:** `VITE_API_BASE_URL` (default `http://localhost:5080`, matching `backend/src/WASLA.API/Properties/launchSettings.json`).
- **Default Request Headers:** `Accept: application/json, application/problem+json`; when a request body is present, `Content-Type: application/json`.
- **Session Transport:** `credentials: "include"` on all `/api/v1/*` requests (cookie-based session). No `Authorization: Bearer` header is sent unless Backend & Frontend agree to change the scheme.
- **Abort Handling:** Every service accepts `signal` (`AbortSignal`) from `useAsyncResource.js` / `AuthContext.jsx`.

### 0.2 Pagination Envelope (`serviceRuntime.js:51-62`)
`normalizePage()` accepts either a paged object (recommended) or a raw JSON array:
```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "pageSize": 20
}
```

### 0.3 Expected Error Envelope (`apiClient.js:78-129` — Backend Unverified)
Frontend parses RFC 7807 `application/problem+json` responses into `ApiError` / `SessionExpiredError`:
```json
{
  "title": "Validation failed",
  "status": 422,
  "detail": "Approved budget must be 0 or greater.",
  "traceId": "00-trace-id",
  "code": "API_ERROR",
  "accStatus": null,
  "errors": {
    "approvedBudget": ["Approved budget must be 0 or greater."]
  }
}
```
- **401 Unauthorized:** Always throws `SessionExpiredError`, fires global `onSessionExpired` listeners, clears `AuthContext`, and transitions protected routes to the Session Expired screen.
- **404 (non-JSON) / 501 / Network Error:** Throws `PendingBackendError` (`isPendingBackend = true`) — UI renders honest unavailable notices without faking success or falling back to demo data.
- **400 / 403 / 404 (JSON) / 409 / 422 / 500:** Throws `ApiError` preserving `status`, `title`, `detail`, `fieldErrors`, `traceId`, `code`, and optional `accountStatus` (`Pending` | `Inactive`).

### 0.4 Dual Property Mapping (`mappers.js`)
`mappers.js` accepts either camelCase JSON properties (recommended for ASP.NET Core) or exact SQL column names (`User_ID`, `Uname`, `QCdecision_status`, `PAY_ref`, etc.). All examples below show recommended camelCase JSON.

### 0.5 Canonical `UserAccountDto` (`mappers.js:30-80`)
Returned by `AUTH-001`, `AUTH-004`, `ADM-001`, `ADM-002`, `ENG-005` (never includes `Upassword`):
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
  "engineer": {
    "specialization": "Structural",
    "yearsOfExp": 9,
    "salary": 28000.00
  },
  "client": null,
  "supplier": null,
  "worker": null
}
```
Subtype nested shapes (`null` when not that subtype):
- `administrator`: `{ "title": "string(<=100)", "department": "string(<=100)", "salary": decimal(>=0) }`
- `engineer`: `{ "specialization": "string(<=150)", "yearsOfExp": int(>=0), "salary": decimal(>=0) }`
- `client`: `{ "address": "string(<=500)" }`
- `supplier`: `{ "taxRegNo": "string(<=50)", "rating": decimal(0..5)|null, "address": "string(<=500)" }`
- `worker`: `{ "salary": decimal(>=0), "skills": "string|null", "availability": boolean, "taskId": int|null, "assignmentDate": "YYYY-MM-DD|null" }`

---

## 1. Authentication & System Domain (`AUTH-001` – `AUTH-009`)

### `AUTH-001` — Sign In
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/sign-in` | Status: Category B (UI-Wired, Backend Unverified) | Source: `frontend/src/services/domains/authService.js:7` (`signIn`) | Caller: `AuthContext.jsx:71` <- `SignInPage.jsx:20` | Role: Public (Active accounts only) | Auth: None (issues session cookie)
- **Purpose:** Authenticates a WASLA user via email and password, verifies `Uacc_status = 'Active'`, resolves their single subtype role, and establishes a cookie session.
- **Request Parameters:** Headers: `Content-Type: application/json`, `Accept: application/json, application/problem+json` | Body: `email` (string, required, `<=254`, valid email), `password` (string, required, non-empty), `rememberMe` (boolean, optional, default `false`).
- **Request JSON (FRONTEND-CONFIRMED FROM `authService.js:22`):**
```json
{
  "email": "projects@northline.example",
  "password": "ExamplePassword123",
  "rememberMe": false
}
```
- **Response JSON (EXPECTED — MAPPED IN `authService.js:25-28`, BACKEND UNVERIFIED):**
```json
{
  "user": {
    "userId": 6,
    "name": "Northline Properties",
    "phone": "+201001110006",
    "email": "projects@northline.example",
    "createdAt": "2026-09-12T10:00:00Z",
    "accStatus": "Active",
    "role": "Client",
    "administrator": null,
    "engineer": null,
    "client": { "address": "New Cairo, Fifth Settlement" },
    "supplier": null,
    "worker": null
  },
  "expiresAt": "2026-12-04T10:00:00Z"
}
```
  *(Note: `authService.js:26` also accepts a bare `UserAccountDto` without a `user` wrapper; `expiresAt` is nullable string.)*
- **Error Responses (Expected by Frontend — Unverified in Backend):** `400`/`422` invalid payload; `401` invalid credentials; `403` with `ProblemDetails` `{ "code": "ACCOUNT_PENDING"|"ACCOUNT_INACTIVE", "accStatus": "Pending"|"Inactive" }` when account is not `Active`; `500` server error.
- **Database Mapping:** Main: `dbo.UserAccount` (PK `User_ID`, UNIQUE `Uemail`, columns `Uemail`, `Upassword`, `Uacc_status`, `Uname`, `Uphone_number`, `Ucreation_date`). Related (1:1 subtype lookup): `dbo.Administrator`, `dbo.Engineer`, `dbo.Client`, `dbo.Supplier`, `dbo.Worker` (FK `User_ID -> UserAccount.User_ID`).
- **Frontend Behavior:** Triggered by Sign In form submit in `SignInPage.jsx`. Shows `"Signing in..."` spinner and disables inputs. On `200` with `Active` + valid role, updates `AuthContext` and navigates to safe `?redirect=` or `ROLE_ROUTES[role]`. On `Pending`/`Inactive` error (`accountStatus`), navigates to `/account/pending` or `/account/inactive`. On other failure, displays alert banner without clearing email.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `AUTH-002` — Register Client
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/register/client` | Status: Category B (UI-Wired, Backend Unverified) | Source: `authService.js:54` (`registerClient`) | Caller: `AuthContext.jsx:136` <- `SignUpPage.jsx:14` | Role: Public | Auth: None
- **Purpose:** Publicly registers a new Client account in `Pending` status awaiting Administrator activation.
- **Request Parameters:** Body: `name` (string, required, `<=150`), `email` (string, required, `<=254`, valid email), `password` (string, required, `10–128` chars, `>=1` letter and `>=1` digit), `phone` (string|null, optional, `<=20`), `address` (string, required, `<=500`). Explicitly rejects `type: "Applicant"` and `clientType` (`waslaSchema.js:213-224`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:223` & `authService.js:58`):**
```json
{
  "name": "Salma Tarek",
  "email": "salma@example.com",
  "password": "Password123",
  "phone": "+201001119999",
  "address": "Heliopolis, Cairo"
}
```
- **Response JSON (EXPECTED — BACKEND UNVERIFIED):**
```json
{
  "userId": 42,
  "accStatus": "Pending",
  "role": "Client"
}
```
- **Error Responses (Expected):** `400`/`422` validation failure; `409` duplicate `Uemail` (`UQ_UserAccount_Email`); `500` server error.
- **Database Mapping:** Main: `dbo.UserAccount` (`User_ID`, `Uname`, `Uphone_number`, `Upassword` [hashed], `Uemail`, `Ucreation_date`, `Uacc_status='Pending'`). Related: `dbo.Client` (`User_ID` FK, `Caddress`). Must execute in one transaction.
- **Frontend Behavior:** Triggered by Step 2 submit of `SignUpForm.jsx` when `Client` is selected. Displays `"Submitting..."`, resets form on success, and displays Pending-activation confirmation message.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `AUTH-003` — Register Supplier
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/register/supplier` | Status: Category B (UI-Wired, Backend Unverified) | Source: `authService.js:66` (`registerSupplier`) | Caller: `AuthContext.jsx:137` <- `SignUpPage.jsx:20` | Role: Public | Auth: None
- **Purpose:** Publicly registers a new Supplier account in `Pending` status awaiting Administrator activation.
- **Request Parameters:** Body: `name` (string, required, `<=150`), `email` (string, required, `<=254`), `password` (string, required, `10–128` chars, letter + digit), `phone` (string|null, optional, `<=20`), `taxRegNo` (string, required, `<=50`), `address` (string, required, `<=500`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:234` & `authService.js:70`):**
```json
{
  "name": "Delta Concrete Co.",
  "email": "sales@deltaconcrete.example",
  "password": "Password123",
  "phone": "+201002223333",
  "taxRegNo": "TAX-555-001",
  "address": "Badr City Industrial Zone"
}
```
- **Response JSON (EXPECTED — BACKEND UNVERIFIED):**
```json
{
  "userId": 43,
  "accStatus": "Pending",
  "role": "Supplier"
}
```
- **Error Responses (Expected):** `400`/`422` validation error; `409` duplicate `Uemail`; `500` server error.
- **Database Mapping:** Main: `dbo.UserAccount` (`Uacc_status='Pending'`). Related: `dbo.Supplier` (`User_ID` FK, `Stax_reg_no`, `Srating=NULL`, `Saddress`). Single transaction.
- **Frontend Behavior:** Triggered by Step 2 submit of `SignUpForm.jsx` when `Supplier` is selected. Resets form and shows Pending-activation confirmation.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `AUTH-004` — Get Current User / Restore Session
- **Endpoint Information:** Domain: Authentication | Method: `GET` | URL: `/api/v1/auth/me` | Status: Category B (UI-Wired, Backend Unverified) | Source: `authService.js:78` (`getCurrentUser`) | Caller: `AuthContext.jsx:37` (`refreshSession` on mount) | Role: Authenticated | Auth: Cookie session (`credentials: "include"`)
- **Purpose:** Restores the active authenticated user profile and subtype role on page load or refresh in API/production mode.
- **Request Parameters:** None (session cookie only).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapUserAccountDto`, BACKEND UNVERIFIED):** Canonical `UserAccountDto` (see Section 0.5).
- **Error Responses (Expected):** `401` missing/expired session (triggers `onSessionExpired` -> Session Expired gate); `403` non-active account; `500` server error.
- **Database Mapping:** `dbo.UserAccount` joined to 1:1 subtype (`Administrator`, `Engineer`, `Client`, `Supplier`, `Worker`) by session `User_ID`.
- **Frontend Behavior:** Called automatically on `AuthProvider` mount in API mode while `status="loading"` (protected routes render `WorkspaceGate kind="loading"`). If `accStatus !== "Active"`, `ProtectedRoute` blocks dashboard entry with Pending/Inactive screen; if `role` is invalid, renders `unknown-role` fail-closed screen.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `AUTH-005` — Sign Out
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/sign-out` | Status: Category B (UI-Wired, Backend Unverified) | Source: `authService.js:93` (`signOut`) | Caller: `AuthContext.jsx:94` <- all 5 dashboards + `ProtectedRoute.jsx` | Role: Authenticated | Auth: Cookie session
- **Purpose:** Terminates the user's server session and clears the authentication cookie.
- **Request Parameters:** None.
- **Request JSON:** None (empty body).
- **Response JSON (EXPECTED — BACKEND UNVERIFIED):** `204 No Content` (returns `null` in `apiClient.js:131`) or `200 OK` `{ "ok": true }`.
- **Error Responses (Expected):** `401` already signed out; `500` server error. `AuthContext.signOut` always clears local React user state inside `finally` even if the HTTP call fails.
- **Database Mapping:** Session/cookie store (no dedicated session table in `schema.txt`).
- **Frontend Behavior:** Triggered by **Sign out** in profile menu or gate screens; clears `AuthContext` and navigates to `/` with `{ replace: true }`.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `AUTH-006` — Request Password Recovery
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/forgot-password` | Status: Category B (UI-Wired, Backend Unverified) | Source: `authService.js:101` (`requestPasswordRecovery`) | Caller: `AuthContext.jsx:138` <- `PasswordRecoveryPages.jsx:57` | Role: Public | Auth: None
- **Purpose:** Initiates password recovery email delivery without revealing whether an email address exists in `UserAccount`.
- **Request Parameters:** Body: `email` (string, required, `<=254`, valid email).
- **Request JSON (FRONTEND-CONFIRMED FROM `authService.js:108`):**
```json
{
  "email": "user@example.com"
}
```
- **Response JSON (EXPECTED — BACKEND UNVERIFIED):**
```json
{
  "accepted": true
}
```
  *(Any 2xx response transitions `ForgotPasswordPage` to the generic non-enumerating confirmation screen.)*
- **Error Responses (Expected):** `400`/`422` invalid email syntax; `429` rate limited; `500` server error. Must NOT return `404` for unknown emails (enumeration prevention).
- **Database Mapping:** Reads `dbo.UserAccount` (`User_ID`, `Uemail`, `Uacc_status`, `Upassword`). **BLOCKED CAPABILITY:** `schema.txt` contains no password-reset token table; Backend must select stateless signed expiring tokens (Data Protection / HMAC bound to `Upassword` hash) or an approved storage extension + SMTP/email service.
- **Frontend Behavior:** Triggered by `/auth/forgot-password` submit. Shows `"Sending instructions..."` spinner. On 2xx -> renders `"Check your email"` generic message. On `PendingBackendError`/error -> shows honest notice without faking success.
- **Backend Implementation Status:** Blocked by missing database/token capability — Implemented in Frontend, Not Implemented in Backend.

### `AUTH-007` — Reset Password With Token
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/reset-password` | Status: Category B (UI-Wired, Backend Unverified) | Source: `authService.js:118` (`resetPassword`) | Caller: `AuthContext.jsx:139` <- `PasswordRecoveryPages.jsx:264` | Role: Public (valid token) | Auth: Single-use expiring token
- **Purpose:** Verifies a recovery token and updates `UserAccount.Upassword` with a newly hashed password.
- **Request Parameters:** Body: `token` (string, required, non-blank), `password` (string, required, `10–128` chars, `>=1` letter and `>=1` digit).
- **Request JSON (FRONTEND-CONFIRMED FROM `authService.js:132`):**
```json
{
  "token": "reset-token-value",
  "password": "NewStrongPassword123"
}
```
- **Response JSON (EXPECTED — BACKEND UNVERIFIED):**
```json
{
  "updated": true
}
```
- **Error Responses (Expected):** `400` (`code: "INVALID_RESET_TOKEN"`) or `410` (`code: "EXPIRED_RESET_TOKEN"`) -> triggers `"Reset link unavailable"` screen in `ResetPasswordPage`; `422` weak password; `500` server error.
- **Database Mapping:** Updates `dbo.UserAccount.Upassword` (hashed) for the token's `User_ID` (and invalidates active sessions). **BLOCKED CAPABILITY:** Token verification requires Backend token mechanism absent from `schema.txt`.
- **Frontend Behavior:** Triggered by `/auth/reset-password?token=...` form submit. Clears password inputs on success and displays `"Password updated"` screen; transitions to `"Reset link unavailable"` on `410` or token `400`; shows honest notice on `PendingBackendError`.
- **Backend Implementation Status:** Blocked by missing database/token capability — Implemented in Frontend, Not Implemented in Backend.

### `AUTH-008` — Backend Health Check
- **Endpoint Information:** Domain: Authentication / System | Method: `GET` | URL: `/health` | Status: Confirmed Backend, Service-Only in Frontend | Source: `authService.js:143` -> `apiClient.js:136` (`checkHealth`) | Caller: Unit tests (`apiFoundation.test.js:61`); no mounted UI screen | Role: Public | Auth: None
- **Purpose:** Process liveness/health verification against the ASP.NET Core host.
- **Request Parameters:** None.
- **Request JSON:** None.
- **Response (CONFIRMED IN `backend/src/WASLA.API/Program.cs:8`):** `200 OK`, `Content-Type: text/plain`, body `"Healthy"`. `apiClient.checkHealth` returns `{ ok: true, status: 200, text: "Healthy" }`.
- **Error Responses:** `503 Service Unavailable` if health checks fail; network error throws `PendingBackendError`.
- **Database Mapping:** None currently (`AddHealthChecks()` has no SQL health check registered yet).
- **Frontend Behavior:** Available as utility service; not auto-polled by UI.
- **Backend Implementation Status:** **Existing and verified** (`Program.cs:8`). Note: CORS headers are not yet configured in `Program.cs` for browser cross-origin access.

### `AUTH-009` — Change Password (Signed-In User)
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/change-password` | Status: Category D (Proposed — Requires Backend Agreement) | Source: None (Settings panels in Client/Engineer/Worker/Supplier show informational text) | Role: Authenticated (`Active`) | Auth: Cookie session
- **Purpose:** Allows a signed-in user to change their password from Settings after verifying their current password.
- **Request JSON (`PROPOSED REQUEST CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "currentPassword": "OldPassword123",
  "newPassword": "NewStrongPassword456"
}
```
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "updated": true
}
```
- **Error Responses (Proposed):** `400`/`422` weak password; `401` unauthenticated or wrong `currentPassword`; `403` inactive account; `500` server error.
- **Database Mapping:** Updates `dbo.UserAccount.Upassword` for session `User_ID`.
- **Frontend Behavior:** Not wired; Settings currently displays `"Self-service password updates are not available yet."`
- **Backend Implementation Status:** Proposed.

---

## 2. Client Domain (`CLIENT-001` – `CLIENT-008`)

### `CLIENT-001` — List Work Requests
- **Endpoint Information:** Domain: Client | Method: `GET` | URL: `/api/v1/work-requests` | Status: Category B (UI-Wired, Backend Unverified) | Source: `projectService.js:6` (`listWorkRequests`) | Caller: `ClientPage.jsx:145` (`ClientApiShell`) | Role: `Client` (own only), `Administrator` (all) | Auth: Cookie session
- **Purpose:** Lists work requests submitted by the authenticated client (or all work requests for Administrators).
- **Request Parameters:** Query: `clientId` (int, optional — Admin only; Backend MUST ignore/override for Clients), `status` (string, optional), `q` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapWorkRequestDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 10,
      "title": "Commercial Villa Structural Framing",
      "description": "Two-story reinforced concrete framing and foundation works.",
      "siteAddress": "New Cairo, Plot 44",
      "submissionDate": "2026-10-15T09:30:00Z",
      "status": "Pending",
      "clientId": 6,
      "clientName": "Northline Properties"
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401` unauthenticated; `403` wrong role / non-active; `500` server error.
- **Database Mapping:** Main: `dbo.WorkRequest` (PK `WR_ID`, FK `Client_id -> dbo.Client(User_ID)`). Columns: `WRtitle`, `WRdescription`, `WRsite_address`, `WRsubmission_date`, `WRstatus`, `Client_id`. Related: `dbo.Client`, `dbo.UserAccount` (for `clientName`). Ownership: `Client_id = session.User_ID` for Clients.
- **Frontend Behavior:** Fetched in parallel on `ClientApiShell` mount via `useAsyncResource`. Loading renders `WorkspaceGate kind="loading"`; failure renders `WorkspaceGate kind="pending-backend" | "error"` with Retry button.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `CLIENT-002` — Create Work Request
- **Endpoint Information:** Domain: Client | Method: `POST` | URL: `/api/v1/work-requests` | Status: Category B (UI-Wired, Backend Unverified) | Source: `projectService.js:30` (`createWorkRequest`) | Caller: `ClientPage.jsx:193` <- `ClientDetails.jsx:44` | Role: `Client` (`Active`) | Auth: Cookie session
- **Purpose:** Submits a new Client construction work request (`WRstatus = 'Pending'`).
- **Request Parameters:** Body: `title` (string, required, `<=200`), `description` (string, required, non-empty), `siteAddress` (string, required, `<=500`). `Client_id` MUST be derived from session.
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:237` & `projectService.js:34`):**
```json
{
  "title": "Warehouse Annex Reinforcement",
  "description": "Steel roof truss strengthening and slab resurfacing.",
  "siteAddress": "10th of Ramadan, Zone B"
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapWorkRequestDto`, BACKEND UNVERIFIED):** Single `WorkRequestDto` object matching `CLIENT-001` item schema.
- **Error Responses (Expected):** `400`/`422` validation failure; `401` unauthenticated; `403` non-Client or non-Active; `500` server error.
- **Database Mapping:** Inserts into `dbo.WorkRequest` (`WRtitle`, `WRdescription`, `WRsite_address`, `WRsubmission_date=SYSDATETIME()`, `WRstatus='Pending'`, `Client_id=session.User_ID`).
- **Frontend Behavior:** Triggered by `"Submit work request"` dialog confirmation. Calls `resource.reload()` on success; shows inline `.cl-error` on error.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `CLIENT-003` — List Client Quotations
- **Endpoint Information:** Domain: Client | Method: `GET` | URL: `/api/v1/quotations` | Status: Category B (UI-Wired, Backend Unverified) | Source: `projectService.js:53` (`listQuotations`) | Caller: `ClientPage.jsx:146` | Role: `Client` (own work requests), `Administrator` (all) | Auth: Cookie session
- **Purpose:** Lists formal cost quotations issued by Administrators for Client work requests.
- **Request Parameters:** Query: `workRequestId` (int, optional), `status` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`). *(Note `MISMATCH-02`: `clientId` is not sent in query; Backend MUST scope by Client session.)*
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapClientQuotationDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 1,
      "issueDate": "2026-09-20",
      "validUntilDate": "2026-10-20",
      "proposedTotalAmount": 1850000.00,
      "summary": "Turnkey structural and finishing quotation.",
      "decisionStatus": "Accepted",
      "adminId": 1,
      "workRequestId": 10
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.ClientQuotation` (PK `CQ_ID`, FKs `Admin_id -> Administrator(User_ID)`, `Work_request_id -> WorkRequest(WR_ID)`). Exact SQL columns: `CQissue_date`, `CQvalid_until_date`, `CQproposed_total_amount`, `QCsummary` *(note `QC` spelling)*, `QCdecision_status` *(note `QC` spelling)*. Related: `dbo.WorkRequest` (for Client ownership filter `WorkRequest.Client_id = session.User_ID`).
- **Frontend Behavior:** Loaded in `ClientApiShell`. Frontend computes `isExpired`, `hasAcceptedSibling`, and `canRespond` client-side as UI guards.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `CLIENT-004` — Decide Client Quotation
- **Endpoint Information:** Domain: Client | Method: `POST` | URL: `/api/v1/quotations/{cqId}/decision` | Status: Category B (UI-Wired, Backend Unverified) | Source: `projectService.js:90` (`decideQuotation`) | Caller: `ClientPage.jsx:197` <- `ClientDetails.jsx:270,277` | Role: `Client` (`Active`, owner of parent `WorkRequest`) | Auth: Cookie session
- **Purpose:** Records Client acceptance or rejection of a pending, unexpired quotation.
- **Request Parameters:** Path: `cqId` (int, required). Body: `decision` (`"Accepted"` | `"Rejected"`, required). *(Note `MISMATCH-10`: property name is `decision`, NOT `status`.)*
- **Request JSON (FRONTEND-CONFIRMED FROM `projectService.js:93`):**
```json
{
  "decision": "Accepted"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapClientQuotationDto`, BACKEND UNVERIFIED):** Updated `ClientQuotationDto` matching `CLIENT-003` item shape.
- **Error Responses (Expected):** `400`/`422` invalid decision value; `401` unauthenticated; `403` quotation belongs to another Client; `404` unknown `cqId`; `409` quotation already decided, expired (`CQvalid_until_date < today`), or another quotation for the same `Work_request_id` is already `Accepted`; `500` server error.
- **Database Mapping:** Updates `dbo.ClientQuotation.QCdecision_status`. Reads `dbo.WorkRequest` (ownership check) and sibling `dbo.ClientQuotation` rows for same `Work_request_id`. Does NOT auto-create `Project` (Admin creates `Project` via `ADM-005`).
- **Frontend Behavior:** Triggered after confirmation dialog in `ClientDetails.jsx`; reloads workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `CLIENT-005` — List Projects
- **Endpoint Information:** Domain: Client / Shared | Method: `GET` | URL: `/api/v1/projects` | Status: Category B (UI-Wired, Backend Unverified) | Source: `projectService.js:101` (`listProjects`) | Caller: `ClientPage.jsx:147`, `EngineerPage.jsx:150`, `AdminPage.jsx:287` | Role: `Administrator` (all), `Client` (own accepted quote), `Engineer` (`Leader_eng_id` or task supervisor), `Worker` (assigned task's project) | Auth: Cookie session
- **Purpose:** Lists projects accessible to the authenticated user's role and ownership scope.
- **Request Parameters:** Query: `status` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`). *(Note `MISMATCH-02`: `leaderEngId` and `clientId` are omitted from HTTP query in `projectService.js:107`; Backend MUST filter by session identity.)*
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 101,
      "name": "East Cairo Residences",
      "location": "East Cairo, Sector 3",
      "approvedBudget": 1850000.00,
      "status": "In progress",
      "completionPercent": 64.00,
      "startDate": "2026-10-01",
      "targetDate": "2026-12-30",
      "actualEndDate": null,
      "leaderEngId": 3,
      "assignmentDate": "2026-10-01",
      "clientQuotationId": 1
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.Project` (PK `P_ID`, FKs `Leader_eng_id -> Engineer(User_ID)`, `Client_quotation_id -> ClientQuotation(CQ_ID)`). Related for scoping: `ClientQuotation` -> `WorkRequest` (Client), `ProjectTask` (Task Supervisor Engineer), `Worker` (Worker). Checks: `Papproved_budget >= 0`, `Pcompletion_percent BETWEEN 0 AND 100`, `Ptarget_date >= Pstart_date`, `Pactual_end_date IS NULL OR Pactual_end_date >= Pstart_date`.
- **Frontend Behavior:** Hydrates Client, Engineer, and Admin shells; derives `isOperational = (status === "In progress")` and `isReadOnly = (status === "On hold" || status === "Completed")`.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `CLIENT-006` — Update Pending Work Request
- **Endpoint Information:** Domain: Client | Method: `PATCH` | URL: `/api/v1/work-requests/{wrId}` | Status: Category C (Required — Not Implemented) | Source: Not yet in `projectService.js` (`ClientPage.jsx:191` throws `PendingBackendError`) | Caller: `ClientDetails.jsx:202` ("Edit request") | Role: `Client` (`Active`, owner) | Auth: Cookie session
- **Purpose:** Allows a Client to edit `title`, `description`, or `siteAddress` of their own `Pending` work request before any quotation is issued.
- **Request Parameters:** Path: `wrId` (int, required). Body: optional `title` (`<=200`), `description`, `siteAddress` (`<=500`).
- **Request JSON (`PROPOSED REQUEST CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "title": "Updated Commercial Villa Scope",
  "description": "Updated framing specification including basement slab.",
  "siteAddress": "New Cairo, Plot 44"
}
```
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):** Updated `WorkRequestDto` (`CLIENT-001` item shape).
- **Error Responses (Expected):** `400`/`422` validation; `401`; `403` not owner; `404` unknown `wrId`; `409` status is not `Pending` or quotation already exists for `WR_ID`; `500`.
- **Database Mapping:** Updates `dbo.WorkRequest` (`WRtitle`, `WRdescription`, `WRsite_address`); verifies `NOT EXISTS (SELECT 1 FROM dbo.ClientQuotation WHERE Work_request_id = @wrId)` and `WRstatus = 'Pending'`.
- **Frontend Behavior:** Currently works in dev preview (`clientState.js:169`) and shows honest `"Updating an existing work request is not available yet"` in API mode (`ClientPage.jsx:191`).
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

### `CLIENT-007` — Cancel Pending Work Request
- **Endpoint Information:** Domain: Client | Method: `POST` | URL: `/api/v1/work-requests/{wrId}/cancel` | Status: Category C (Required — Not Implemented) | Source: Not yet in `projectService.js` (`ClientPage.jsx:195` throws `PendingBackendError`) | Caller: `ClientDetails.jsx:206` ("Cancel request") | Role: `Client` (`Active`, owner) | Auth: Cookie session
- **Purpose:** Cancels a Client's own `Pending`, unquoted work request by setting `WRstatus = 'Cancelled'` (no hard deletion).
- **Request Parameters:** Path: `wrId` (int, required). Body: none / `{}`.
- **Request JSON (`PROPOSED REQUEST CONTRACT — REQUIRES BACKEND AGREEMENT`):** `{}`
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):** Updated `WorkRequestDto` with `"status": "Cancelled"`.
- **Error Responses (Expected):** `401`, `403`, `404`, `409` (not `Pending` or quotation exists), `500`.
- **Database Mapping:** Updates `dbo.WorkRequest.WRstatus = 'Cancelled'` where `WR_ID = @wrId AND Client_id = @sessionUserId`.
- **Frontend Behavior:** Currently works in dev preview (`clientState.js:198`) and shows honest `PendingBackendError` in API mode (`ClientPage.jsx:195`).
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

### `CLIENT-008` — Get Project Detail (With Tasks, Team & Stock)
- **Endpoint Information:** Domain: Client / Shared | Method: `GET` | URL: `/api/v1/projects/{projectId}` | Status: Category C (Required — Not Implemented) | Source: Not yet in `projectService.js` | Caller: Needed by `ClientDetails.jsx:114-180` (`tasks`, `team`, `stocks` tabs) & `EngineerApiShell` (`taskContextProjects`) | Role: `Administrator`, `Client` (own), `Engineer` (`Leader_eng_id` or task supervisor) | Auth: Cookie session
- **Purpose:** Returns a single project with read-only summary data needed by Project detail drawers (main engineer name, tasks, team roster, site stock).
- **Request Parameters:** Path: `projectId` (int, required).
- **Request JSON:** None.
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "id": 101,
  "name": "East Cairo Residences",
  "location": "East Cairo, Sector 3",
  "approvedBudget": 1850000.00,
  "status": "In progress",
  "completionPercent": 64.00,
  "startDate": "2026-10-01",
  "targetDate": "2026-12-30",
  "actualEndDate": null,
  "leaderEngId": 3,
  "engineerName": "Omar Sami",
  "assignmentDate": "2026-10-01",
  "clientQuotationId": 1,
  "tasks": [],
  "team": ["Omar Sami · Main engineer"],
  "stocks": []
}
```
- **Error Responses (Expected):** `401`, `403` (not authorized for project), `404`, `500`.
- **Database Mapping:** `dbo.Project` joined to `dbo.Engineer`/`dbo.UserAccount`, `dbo.ProjectTask`, `dbo.Worker`, `dbo.ProjectStock`, `dbo.Material`.
- **Frontend Behavior:** Currently `ClientApiShell:168` defaults `tasks: []`, `team: []`, `stocks: []`; wiring this endpoint populates the detail tabs accurately in API mode.
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

---

## 3. Engineer Domain (`ENG-001` – `ENG-013`)

### `ENG-001` — Update Project (Completion Percent / Status)
- **Endpoint Information:** Domain: Engineer / Admin | Method: `PATCH` | URL: `/api/v1/projects/{projectId}` | Status: Category B (UI-Wired, Backend Unverified) | Source: `projectService.js:141` (`updateProject`) | Caller: `EngineerPage.jsx:234` (`updateProjectCompletion`) <- `EngineerDetails.jsx:222` | Role: `Administrator` (full patch), Main Engineer `Leader_eng_id` (`completionPercent` on `In progress` project) | Auth: Cookie session
- **Purpose:** Updates official project completion percentage (`Pcompletion_percent`) or (for Administrators) project status / actual end date.
- **Request Parameters:** Path: `projectId` (int, required). Body: `completionPercent` (decimal `0..100`, optional), `status` (string `<=50`, optional — Admin only), `actualEndDate` (`YYYY-MM-DD`|null, optional — Admin only, `>= Pstart_date`).
- **Request JSON (FRONTEND-CONFIRMED FROM `EngineerPage.jsx:234`):**
```json
{
  "completionPercent": 72.5
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectDto`, BACKEND UNVERIFIED):** Updated `ProjectDto` (`CLIENT-005` item shape).
- **Error Responses (Expected):** `400`/`422` out-of-range percentage or invalid dates; `401`; `403` Task Supervisor or non-leader Engineer attempting update, or Engineer attempting Admin-only fields; `404`; `409` project is `On hold` or `Completed`; `500`.
- **Database Mapping:** Updates `dbo.Project` (`Pcompletion_percent`, `Pstatus`, `Pactual_end_date`). Checks: `CK_Project_Completion`, `CK_Project_Dates`. Ownership: `Project.Leader_eng_id = session.User_ID` for Engineers.
- **Frontend Behavior:** Triggered by `"Update completion %"` modal in `EngineerDetails.jsx`. Calls `resource.reload()` on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-002` — List Project Tasks
- **Endpoint Information:** Domain: Engineer | Method: `GET` | URL: `/api/v1/tasks` | Status: Category B (UI-Wired, Backend Unverified) | Source: `taskService.js:6` (`listTasks`) | Caller: `EngineerPage.jsx:151` (`EngineerApiShell`) | Role: `Administrator`, `Engineer` (`Leader_eng_id` or `Supervisor_eng_id`), `Client` (own project read-only) | Auth: Cookie session
- **Purpose:** Lists project tasks visible to the authenticated user, including workers currently holding `Worker.Task_ID = PT_ID`.
- **Request Parameters:** Query: `projectId` (int, optional), `supervisorEngId` (int, optional), `status` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`). *(Conflict warning: see `WRK-001` / `MISMATCH-01` regarding `?workerUserId=`.)*
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectTaskDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 201,
      "name": "Reinforce Column Grid B",
      "description": "Install stirrups and verify vertical alignment.",
      "startDate": "2026-11-20",
      "deadlineDate": "2026-12-02",
      "taskStatus": "In progress",
      "supervisorEngId": 4,
      "projectId": 101,
      "assignedWorkers": [
        {
          "userId": 11,
          "name": "Tarek Zaki",
          "skills": "Steel fixing, Formwork",
          "availability": false,
          "assignmentDate": "2026-11-20"
        }
      ]
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
  *(Note: `mappers.js:145-153` derives `assignedWorkers` only when passed a `workers` array OR if Backend includes `assignedWorkers` inline — Backend should include `assignedWorkers` AND optional `projectSummary` for Task Supervisors whose project is led by another Main Engineer.)*
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.ProjectTask` (PK `PT_ID`, FKs `Supervisor_eng_id -> Engineer(User_ID)`, `Project_ID -> Project(P_ID)`). Related: `dbo.Worker` (`Worker.Task_ID = ProjectTask.PT_ID`), `dbo.Project`.
- **Frontend Behavior:** Loaded in `EngineerApiShell` (`EngineerPage.jsx:151`); classifies `scopeRole` as `"Main engineer"` vs `"Task supervisor"`.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend (resolve `MISMATCH-01`).

### `ENG-003` — Create Project Task
- **Endpoint Information:** Domain: Engineer | Method: `POST` | URL: `/api/v1/tasks` | Status: Category B (UI-Wired, Backend Unverified) | Source: `taskService.js:28` (`createTask`) | Caller: `EngineerPage.jsx:215` <- `EngineerDetails.jsx:96` | Role: `Administrator`, Main Engineer `Leader_eng_id` (`In progress` project) | Auth: Cookie session
- **Purpose:** Creates a new `ProjectTask` under an active project managed by the Main Engineer. *(If a worker was chosen in the form, `EngineerApiShell:216-222` follows with `ENG-005` `assignWorkerTask`.)*
- **Request Parameters:** Body: `projectId` (int, required), `name` (string, required, `<=200`), `description` (string|null, optional), `startDate` (`YYYY-MM-DD`, required), `deadlineDate` (`YYYY-MM-DD`, required, `>= startDate`), `taskStatus` (string, optional, default `"Pending"`, `<=50`), `supervisorEngId` (int, required, active `Engineer`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:293-305` & `taskService.js:32`):**
```json
{
  "projectId": 101,
  "name": "Excavate foundation trench",
  "description": "North wing perimeter footing trench.",
  "startDate": "2026-11-28",
  "deadlineDate": "2026-12-05",
  "taskStatus": "Pending",
  "supervisorEngId": 4
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapProjectTaskDto`, BACKEND UNVERIFIED):** Single `ProjectTaskDto` (`ENG-002` item shape).
- **Error Responses (Expected):** `400`/`422` invalid dates or missing fields; `401`; `403` caller is not `Project.Leader_eng_id` or `Administrator`; `404` unknown project/supervisor; `409` project is `On hold` or `Completed`; `500`.
- **Database Mapping:** Inserts `dbo.ProjectTask` (`PTname`, `PTdescription`, `PTstart_date`, `PTdeadline_date`, `PTtask_status`, `Supervisor_eng_id`, `Project_ID`). Check: `CK_ProjectTask_Dates` (`PTdeadline_date >= PTstart_date`).
- **Frontend Behavior:** Triggered by `"Create site task"` dialog confirmation; reloads workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-004` — Update Task Status
- **Endpoint Information:** Domain: Engineer / Worker | Method: `PATCH` | URL: `/api/v1/tasks/{taskId}/status` | Status: Category B (UI-Wired, Backend Unverified) | Source: `taskService.js:41` (`updateTaskStatus`) | Caller: `EngineerPage.jsx:224` & `WorkerPage.jsx:190` | Role: `Administrator`, `Leader_eng_id`, `Supervisor_eng_id`, or assigned `Worker` (**Worker: `Pending -> In progress` ONLY**) | Auth: Cookie session
- **Purpose:** Transitions a task's official `PTtask_status` (`Pending` | `In progress` | `Completed`).
- **Request Parameters:** Path: `taskId` (int, required). Body: `taskStatus` (`"Pending"` | `"In progress"` | `"Completed"`, required).
- **Request JSON (FRONTEND-CONFIRMED FROM `taskService.js:44`):**
```json
{
  "taskStatus": "In progress"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectTaskDto`, BACKEND UNVERIFIED):** Updated `ProjectTaskDto`.
- **Error Responses (Expected):** `400`/`422` invalid status; `401`; `403` unauthorized role OR **Worker attempting `Completed`** OR unassigned Worker; `404`; `409` parent project is `On hold`/`Completed` OR Worker starting non-`Pending` task; `500`.
- **Database Mapping:** Updates `dbo.ProjectTask.PTtask_status`. Checks `dbo.Project.Pstatus = 'In progress'` and (for Worker) `dbo.Worker.Task_ID = @taskId AND dbo.Worker.User_ID = @sessionUserId`.
- **Frontend Behavior:** Called by `"Start task"` in `WorkerDetails.jsx:121` and `"Save task update"` in `EngineerDetails.jsx:423` (see `MISMATCH-04` / `ENG-013` regarding `description`).
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-005` — Assign or Release Worker Single Task
- **Endpoint Information:** Domain: Engineer | Method: `PATCH` | URL: `/api/v1/workers/{workerUserId}/assignment` | Status: Category B (UI-Wired, Backend Unverified) | Source: `taskService.js:53` (`assignWorkerTask`) | Caller: `EngineerPage.jsx:217,226` <- `EngineerDetails.jsx:456,475` | Role: `Administrator`, Main Engineer `Leader_eng_id` (`In progress` project) | Auth: Cookie session
- **Purpose:** Assigns an available Active Worker to a single `ProjectTask` (`Worker.Task_ID = taskId`, `Wavailability = 0`) OR releases them (`taskId: null`, `assignmentDate: null`, `Wavailability = 1`).
- **Request Parameters:** Path: `workerUserId` (int, required). Body: `taskId` (int|null, required), `assignmentDate` (`YYYY-MM-DD`|null, required when `taskId != null`, must be `null` when `taskId == null`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:307-324` & `taskService.js:57`):**
```json
{
  "taskId": 201,
  "assignmentDate": "2026-11-28"
}
```
  Release example: `{ "taskId": null, "assignmentDate": null }`.
- **Response JSON (EXPECTED — MAPPED VIA `mapUserAccountDto`, BACKEND UNVERIFIED):** Updated `UserAccountDto` (`Worker` subtype).
- **Error Responses (Expected):** `400`/`422` invalid date/ID; `401`; `403` Task Supervisor (forbidden — Main Engineer only!) or non-leader Engineer; `404` worker or task not found; `409` worker is `Inactive`/`Pending`, worker has `Wavailability = 0` on another task, or project is `On hold`/`Completed`; `500`.
- **Database Mapping:** Updates `dbo.Worker` (`Task_ID`, `Assignment_date`, `Wavailability`). Validates against `dbo.UserAccount` (`Uacc_status = 'Active'`), `dbo.ProjectTask`, and `dbo.Project` (`Leader_eng_id`, `Pstatus`).
- **Frontend Behavior:** Triggered by `"Assign worker"` / `"Release worker"` in `EngineerDetails.jsx` and optionally after `"Create site task"`. Reloads Engineer workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-006` — List Site Inspections
- **Endpoint Information:** Domain: Engineer / Shared | Method: `GET` | URL: `/api/v1/inspections` | Status: Category B (UI-Wired, Backend Unverified) | Source: `inspectionService.js:6` (`listInspections`) | Caller: `AdminPage.jsx:288`, `ClientPage.jsx:148`, `EngineerPage.jsx:152` | Role: `Administrator` (all), `Engineer` (`Cond_Engineer_ID` or `Leader_eng_id`), `Client` (own projects/work requests read-only) | Auth: Cookie session
- **Purpose:** Lists project-linked site inspections and their optional `WorkRequestSiteInspection` links.
- **Request Parameters:** Query: `projectId` (int, optional), `workRequestId` (int, optional), `condEngineerId` (int, optional), `status` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapSiteInspectionDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 5,
      "date": "2026-11-30T10:00:00Z",
      "description": "First-floor slab reinforcement check",
      "notes": null,
      "estimatedCost": 4500.00,
      "status": "Scheduled",
      "condEngineerId": 3,
      "assignmentDate": "2026-11-22",
      "projectId": 101,
      "workRequestIds": [10]
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.SiteInspection` (PK `SI_ID`, FKs `Cond_Engineer_ID -> Engineer(User_ID)`, `P_ID -> Project(P_ID)` **`NOT NULL`**). Related: `dbo.WorkRequestSiteInspection` (composite PK `SI_ID, WR_ID`), `dbo.Project`. Check: `SIestimated_cost >= 0`.
- **Frontend Behavior:** Loaded in Admin, Client, and Engineer API shells.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-007` — Update / Complete Site Inspection
- **Endpoint Information:** Domain: Engineer | Method: `PATCH` | URL: `/api/v1/inspections/{siId}` | Status: Category B (UI-Wired, Backend Unverified) | Source: `inspectionService.js:44` (`updateInspection`) | Caller: `EngineerPage.jsx:228` <- `EngineerDetails.jsx:214` | Role: `Administrator`, assigned `Cond_Engineer_ID` (`In progress` project) | Auth: Cookie session
- **Purpose:** Records inspection notes, updated estimated cost, and marks a scheduled inspection `Completed`.
- **Request Parameters:** Path: `siId` (int, required). Body: `notes` (string|null, optional), `estimatedCost` (decimal `>=0`, optional), `status` (string `<=50`, e.g. `"Completed"`).
- **Request JSON (FRONTEND-CONFIRMED FROM `EngineerPage.jsx:228`):**
```json
{
  "estimatedCost": 4800.00,
  "notes": "Rebar spacing verified per structural drawing S-04.",
  "status": "Completed"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapSiteInspectionDto`, BACKEND UNVERIFIED):** Updated `SiteInspectionDto`.
- **Error Responses (Expected):** `400`/`422` negative cost; `401`; `403` not `Cond_Engineer_ID` or `Administrator`; `404`; `409` inspection already `Completed` or parent `Project` is `On hold`/`Completed`; `500`.
- **Database Mapping:** Updates `dbo.SiteInspection` (`SInotes`, `SIestimated_cost`, `SIstatus`). Validates `dbo.Project.Pstatus = 'In progress'`.
- **Frontend Behavior:** Triggered by `"Complete site inspection"` modal confirmation; reloads Engineer workspace.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-008` — List Project Stock
- **Endpoint Information:** Domain: Engineer | Method: `GET` | URL: `/api/v1/inventory/project-stock` | Status: Category B (UI-Wired, Backend Unverified) | Source: `inventoryService.js:41` (`listProjectStock`) | Caller: `EngineerPage.jsx:154` | Role: `Administrator`, Main Engineer `Leader_eng_id`, `Client` (own project read-only) | Auth: Cookie session
- **Purpose:** Lists material balances allocated to and consumed by projects (`remainingQuantity = allocatedQuantity - consumedQuantity`).
- **Request Parameters:** Query: `projectId` (int, optional), `materialCode` (string `<=50`, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectStockDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "projectId": 101,
      "materialCode": "ST-016",
      "allocatedQuantity": 45.000,
      "consumedQuantity": 18.500
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.ProjectStock` (composite PK `Project_ID, Material_code`, FKs `Project(P_ID)`, `Material(MAT_code)`). Columns: `Allocated_Quantity DECIMAL(18,3)`, `Consumed_Quantity DECIMAL(18,3)`. No `Reserved` or `Surplus` columns.
- **Frontend Behavior:** Loaded in `EngineerApiShell`; enriches with `Material.MATname` and `MATunit_of_measure`.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-009` — Log Project Stock Consumption
- **Endpoint Information:** Domain: Engineer | Method: `PATCH` | URL: `/api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | Status: Category B (UI-Wired, Backend Unverified) | Source: `inventoryService.js:54` (`logProjectStockConsumption`) | Caller: `EngineerPage.jsx:230` <- `EngineerDetails.jsx:132` | Role: Main Engineer `Leader_eng_id` (`In progress` project), `Administrator` | Auth: Cookie session
- **Purpose:** Updates `ProjectStock.Consumed_Quantity` after site material usage.
- **Request Parameters:** Path: `projectId` (int, required), `materialCode` (string, URL-encoded, required). Body: `consumedQuantity` (decimal `>=0`, `<= Allocated_Quantity`, required). *(Note `MISMATCH-10`: Frontend converts form `delta` into cumulative `consumedQuantity` inside `waslaSchema.js:385-388` before sending.)*
- **Request JSON (FRONTEND-CONFIRMED FROM `inventoryService.js:58`):**
```json
{
  "consumedQuantity": 21.000
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectStockDto`, BACKEND UNVERIFIED):** Updated `ProjectStockDto`.
- **Error Responses (Expected):** `400`/`422` negative or `consumedQuantity > Allocated_Quantity`; `401`; `403` not `Leader_eng_id` or `Administrator`; `404` stock row not allocated; `409` project is `On hold`/`Completed` or concurrency conflict; `500`.
- **Database Mapping:** Updates `dbo.ProjectStock.Consumed_Quantity` where `Project_ID = @projectId AND Material_code = @materialCode`. Enforces `0 <= Consumed_Quantity <= Allocated_Quantity` and `dbo.Project.Pstatus = 'In progress'`.
- **Frontend Behavior:** Triggered by `"Log material consumption"` modal; reloads Engineer workspace.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend (confirm cumulative vs delta concurrency handling).

### `ENG-010` — List Project Material Requests (PMRs)
- **Endpoint Information:** Domain: Engineer | Method: `GET` | URL: `/api/v1/project-material-requests` | Status: Category B (UI-Wired, Backend Unverified) | Source: `inventoryService.js:66` (`listProjectMaterialRequests`) | Caller: `EngineerPage.jsx:155` | Role: `Administrator`, Main Engineer `Leader_eng_id` | Auth: Cookie session
- **Purpose:** Lists material replenishment requests submitted by Main Engineers for their projects.
- **Request Parameters:** Query: `projectId` (int, optional), `status` (string, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectMaterialRequestDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 7,
      "status": "Pending",
      "priority": "High",
      "date": "2026-11-25",
      "notes": "Needed before second floor pour.",
      "neededByDate": "2026-12-01",
      "projectId": 101,
      "items": [
        { "materialCode": "ST-016", "quantity": 10.000 },
        { "materialCode": "CM-001", "quantity": 50.000 }
      ]
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.ProjectMaterialRequest` (PK `PMR_ID`, FK `Project_ID -> Project(P_ID)`). Related: `dbo.ProjectMaterialRequestsMaterial` (composite PK `Project_material_request_id, Material_code`, `Quantity > 0`). Check: `PMRneeded_by_date >= PMRdate`.
- **Frontend Behavior:** Loaded in `EngineerApiShell`; displayed in Materials & Stock view and details drawer.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-011` — Create Project Material Request (PMR)
- **Endpoint Information:** Domain: Engineer | Method: `POST` | URL: `/api/v1/project-material-requests` | Status: Category B (UI-Wired, Backend Unverified) | Source: `inventoryService.js:80` (`createProjectMaterialRequest`) | Caller: `EngineerPage.jsx:232` <- `EngineerDetails.jsx:149` | Role: Main Engineer `Leader_eng_id` (`In progress` project) | Auth: Cookie session
- **Purpose:** Submits a multi-line project material request for Administrator fulfillment.
- **Request Parameters:** Body: `projectId` (int, required), `priority` (string `<=30`, required, e.g. `"Normal"`|`"High"`|`"Urgent"`), `date` (`YYYY-MM-DD`, required), `neededByDate` (`YYYY-MM-DD`, required, `>= date`), `notes` (string|null, optional), `items` (non-empty array of unique `{ materialCode: string(<=50), quantity: decimal(>0) }`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:357-371` & `inventoryService.js:84`):**
```json
{
  "projectId": 101,
  "priority": "High",
  "date": "2026-11-27",
  "neededByDate": "2026-12-02",
  "notes": "Urgent steel reinforcement batch.",
  "items": [
    { "materialCode": "ST-016", "quantity": 8.5 }
  ]
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapProjectMaterialRequestDto`, BACKEND UNVERIFIED):** Single `ProjectMaterialRequestDto` (`ENG-010` item shape, `status: "Pending"`).
- **Error Responses (Expected):** `400`/`422` duplicate material code, `quantity <= 0`, `neededByDate < date`, unknown material code; `401`; `403` not `Leader_eng_id`; `409` project `On hold`/`Completed`; `500`.
- **Database Mapping:** Atomic insert into `dbo.ProjectMaterialRequest` (`PMRstatus='Pending'`) + `dbo.ProjectMaterialRequestsMaterial`.
- **Frontend Behavior:** Triggered by `"Submit project material request"` confirmation modal; reloads Engineer workspace.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-012` — List Material Transfers
- **Endpoint Information:** Domain: Engineer / Admin | Method: `GET` | URL: `/api/v1/material-transfers` | Status: Category B (UI-Wired, Backend Unverified) | Source: `inventoryService.js:92` (`listMaterialTransfers`) | Caller: `EngineerPage.jsx:156` | Role: `Administrator` (all), Main Engineer `Leader_eng_id` (transfers where `Source_project` or `Destination_project` is an assigned project) | Auth: Cookie session
- **Purpose:** Lists material transfer movements between warehouses and projects (read-only for Engineers).
- **Request Parameters:** Query: `projectId` (int, optional), `warehouseId` (int, optional), `status` (string, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapMaterialTransferDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 28,
      "date": "2026-11-24T08:00:00Z",
      "status": "Approved",
      "type": "Warehouse to Project",
      "adminId": 1,
      "details": {
        "sourceProjectId": null,
        "destinationProjectId": 101,
        "involvedWarehouseId": 1
      },
      "items": [
        { "materialCode": "ST-016", "quantity": 12.000 }
      ]
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.MaterialTransfer` (PK `MT_ID`, FK `Admin_id -> Administrator(User_ID)`). Related: `dbo.TransferringDetails` (PK/FK `Material_transfer_ID`, nullable FKs `Source_project`, `Destination_project`, `Involved_warehouse_id`), `dbo.TransferredMaterials` (composite PK `Material_transfer_ID, Material_code`, `Quantity > 0`).
- **Frontend Behavior:** Loaded in `EngineerApiShell`; displayed read-only in Project Transfers tab and detail drawer.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-013` — Update Task Status & Description
- **Endpoint Information:** Domain: Engineer | Method: `PATCH` | URL: `/api/v1/tasks/{taskId}` | Status: Category C (Required — Not Implemented) | Source: Not yet in `taskService.js` (needed by `EngineerDetails.jsx:423-442`) | Role: `Administrator`, `Leader_eng_id`, `Supervisor_eng_id` (`In progress` project) | Auth: Cookie session
- **Purpose:** Updates a task's status and/or description in one request so `EngineerDetails.jsx` does not silently drop description edits (`MISMATCH-04`).
- **Request Parameters:** Path: `taskId` (int, required). Body: `taskStatus` (optional, `"Pending"`|`"In progress"`|`"Completed"`), `description` (string|null, optional).
- **Request JSON (`PROPOSED REQUEST CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "taskStatus": "In progress",
  "description": "Updated column formwork inspection notes."
}
```
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):** Updated `ProjectTaskDto`.
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `404`, `409` (project `On hold`/`Completed`), `500`.
- **Database Mapping:** Updates `dbo.ProjectTask` (`PTtask_status`, `PTdescription`).
- **Frontend Behavior:** Form already collects both fields in `EngineerDetails.jsx:434-441`; `EngineerApiShell:224` currently only calls `ENG-004`.
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

---

## 4. Worker Domain (`WRK-001` – `WRK-002`)

### `WRK-001` — Get Worker Single Assignment Composite (Overload Warning)
- **Endpoint Information:** Domain: Worker | Method: `GET` | URL: `/api/v1/tasks?workerUserId={workerUserId}` | Status: Category B (UI-Wired, Backend Unverified — **`MISMATCH-01` Overload**) | Source: `taskService.js:65` (`getWorkerAssignment`) | Caller: `WorkerPage.jsx:134` (`WorkerApiShell`) | Role: `Worker` (`Active`, own session only) | Auth: Cookie session
- **Purpose:** Fetches the Worker's single nullable `Worker.Task_ID` assignment along with parent Project context, Task Supervisor, and Project Main Engineer.
- **Request Parameters:** Query: `workerUserId` (int, required by current service call — Backend MUST ignore mismatches and derive from session).
- **Request JSON:** None.
- **Response JSON (EXPECTED BY `WorkerApiShell` `WorkerPage.jsx:137-174`, BACKEND UNVERIFIED):**
```json
{
  "worker": {
    "userId": 11,
    "name": "Tarek Zaki",
    "role": "Worker",
    "accStatus": "Active",
    "worker": {
      "salary": 6500.00,
      "skills": "Steel fixing, Formwork",
      "availability": false,
      "taskId": 201,
      "assignmentDate": "2026-11-20"
    }
  },
  "assignedTask": {
    "id": 201,
    "displayRef": "PT-201",
    "name": "Reinforce Column Grid B",
    "description": "Install stirrups and verify vertical alignment.",
    "startDate": "2026-11-20",
    "deadlineDate": "2026-12-02",
    "taskStatus": "Pending",
    "supervisorEngId": 4,
    "projectId": 101
  },
  "project": {
    "id": 101,
    "displayRef": "PR-101",
    "name": "East Cairo Residences",
    "location": "East Cairo, Sector 3",
    "status": "In progress",
    "leaderEngId": 3
  },
  "supervisor": { "userId": 4, "name": "Karim Nabil", "role": "Engineer" },
  "mainEngineer": { "userId": 3, "name": "Omar Sami", "role": "Engineer" },
  "isReadOnly": false
}
```
  *(When `Worker.Task_ID IS NULL`: `assignedTask`, `project`, `supervisor`, `mainEngineer` are `null`, and `isReadOnly` is `true`.)*
- **Error Responses (Expected):** `401`, `403`, `404`, `500`.
- **Database Mapping:** Main: `dbo.Worker` (PK `User_ID`, single nullable FK `Task_ID -> ProjectTask(PT_ID)`). Related: `dbo.UserAccount`, `dbo.ProjectTask`, `dbo.Project`, `dbo.Engineer`. No `WorkerTask` junction table exists.
- **Frontend Behavior:** Hydrates `WorkerApiShell` task view, project context, and allowed message recipients (`[supervisor, mainEngineer]`). **Strongly recommended to replace with `WRK-002` to avoid overloading `GET /api/v1/tasks`.**
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend (Needs Agreement on `MISMATCH-01`).

### `WRK-002` — Dedicated Worker Self-Assignment Endpoint
- **Endpoint Information:** Domain: Worker | Method: `GET` | URL: `/api/v1/workers/me/assignment` | Status: Category D (Proposed — Requires Backend Agreement) | Source: Not yet wired | Role: `Worker` (`Active`) | Auth: Cookie session
- **Purpose:** Clean, unambiguous replacement for `WRK-001` that eliminates polymorphic responses on `GET /api/v1/tasks` and removes the redundant `workerUserId` query parameter.
- **Request Parameters:** None (derived from authenticated session).
- **Request JSON:** None.
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):** Identical composite JSON object shown in `WRK-001`.
- **Error Responses (Proposed):** `401`, `403` (non-Worker / non-Active), `500`.
- **Database Mapping:** Identical to `WRK-001` (`dbo.Worker`, `dbo.ProjectTask`, `dbo.Project`, `dbo.Engineer`, `dbo.UserAccount`).
- **Frontend Behavior:** Once agreed, `taskService.getWorkerAssignment` switches URL from `/api/v1/tasks?workerUserId=` to `/api/v1/workers/me/assignment`.
- **Backend Implementation Status:** Proposed.

---

## 5. Supplier Domain (`SUP-001` – `SUP-005`)

### `SUP-001` — List Company Material Requests (CMRs)
- **Endpoint Information:** Domain: Supplier / Admin | Method: `GET` | URL: `/api/v1/company-material-requests` | Status: Category B (UI-Wired, Backend Unverified) | Source: `procurementService.js:6` (`listCompanyMaterialRequests`) | Caller: `SupplierPage.jsx:151`, `AdminPage.jsx:291` | Role: `Administrator`, `Supplier` (`Active`) | Auth: Cookie session
- **Purpose:** Lists company procurement requests and their target-unit-price material lines (`Target_unit_price` ONLY — NO requested quantities).
- **Request Parameters:** Query: `status` (string, optional), `warehouseId` (int, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapCompanyMaterialRequestDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 12,
      "issueDate": "2026-11-15",
      "closingDate": "2026-12-05",
      "status": "Open",
      "adminId": 1,
      "warehouseId": 1,
      "items": [
        { "materialCode": "ST-016", "targetUnitPrice": 39500.00 },
        { "materialCode": "CM-001", "targetUnitPrice": 2850.00 }
      ]
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.CompanyMaterialRequest` (PK `CMR_ID`, FKs `Admin_id -> Administrator(User_ID)`, `Warehouse_id -> Warehouse(WAR_ID)`). Related: `dbo.CompanyRequestContainsMaterial` (composite PK `Company_material_request_id, Material_code`, `Target_unit_price >= 0`). Check: `CMRclosing_date IS NULL OR CMRclosing_date >= CMRissue_date`.
- **Frontend Behavior:** Loaded in `SupplierApiShell` and `AdminApiShell`; enriches warehouse names and material labels via `ADM-007` and `ADM-008`.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `SUP-002` — List Supplier Offers
- **Endpoint Information:** Domain: Supplier / Admin | Method: `GET` | URL: `/api/v1/supplier-offers` | Status: Category B (UI-Wired, Backend Unverified) | Source: `procurementService.js:32` (`listSupplierOffers`) | Caller: `SupplierPage.jsx:152` | Role: `Administrator` (all), `Supplier` (own `Supplier_id == session.User_ID` only) | Auth: Cookie session
- **Purpose:** Lists supplier offers and their multi-line offered quantities and unit prices.
- **Request Parameters:** Query: `companyMaterialRequestId` (int, optional), `supplierId` (int, optional — Backend MUST override with session ID for Suppliers), `status` (string, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapSupplierOfferDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 31,
      "submissionDate": "2026-11-18T11:20:00Z",
      "status": "Submitted",
      "validityDays": 14,
      "supplierId": 9,
      "companyMaterialRequestId": 12,
      "items": [
        { "materialCode": "ST-016", "qty": 25.000, "unitPrice": 39100.00 }
      ]
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
  *(Frontend computes `validUntilDate = submissionDate + validityDays`, `isExpired`, `lineTotal`, and `totalAmount` in `mappers.js:297-327`.)*
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.SupplierOffer` (PK `SO_ID`, FKs `Supplier_id -> Supplier(User_ID)`, `Company_material_request_id -> CompanyMaterialRequest(CMR_ID)`). Related: `dbo.OfferContainsMaterial` (composite PK `Supplier_offer_id, Material_code`, `Qty > 0`, `Unit_Price >= 0`). Check: `SOvalidity_days >= 0`.
- **Frontend Behavior:** Loaded in `SupplierApiShell`; isolates Supplier offers strictly to the signed-in Supplier.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `SUP-003` — Submit Supplier Offer
- **Endpoint Information:** Domain: Supplier | Method: `POST` | URL: `/api/v1/supplier-offers` | Status: Category B (UI-Wired, Backend Unverified) | Source: `procurementService.js:46` (`createSupplierOffer`) | Caller: `SupplierPage.jsx:226` <- `SupplierDetails.jsx:39-73` | Role: `Supplier` (`Active`) | Auth: Cookie session
- **Purpose:** Submits a new multi-line supplier offer against an Open `CompanyMaterialRequest` before its closing date.
- **Request Parameters:** Body: `supplierId` (int — sent by current frontend validator; **Backend MUST derive `Supplier_id` from session** per `MISMATCH-03`), `companyMaterialRequestId` (int, required), `validityDays` (int `>=0`, required), `items` (non-empty array of unique `{ materialCode: string(<=50), qty: decimal(>0), unitPrice: decimal(>=0) }`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:419-432` & `procurementService.js:50`):**
```json
{
  "supplierId": 9,
  "companyMaterialRequestId": 12,
  "validityDays": 10,
  "items": [
    { "materialCode": "ST-016", "qty": 20.000, "unitPrice": 39000.00 },
    { "materialCode": "CM-001", "qty": 100.000, "unitPrice": 2800.00 }
  ]
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapSupplierOfferDto`, BACKEND UNVERIFIED):** Single `SupplierOfferDto` (`SUP-002` item shape, `status: "Submitted"`).
- **Error Responses (Expected):** `400`/`422` duplicate material code, non-positive `qty`, negative `unitPrice`, material not on parent CMR; `401`; `403` non-Supplier or non-Active; `404` unknown CMR; `409` CMR closed or past `CMRclosing_date`; `500`.
- **Database Mapping:** Atomic insert into `dbo.SupplierOffer` (`SOsubmission_date=SYSDATETIME()`, `SOstatus='Submitted'`, `SOvalidity_days`, `Supplier_id=session.User_ID`, `Company_material_request_id`) + `dbo.OfferContainsMaterial`.
- **Frontend Behavior:** Triggered by `"Submit supplier offer"` confirmation dialog in `SupplierDetails.jsx`; reloads workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `SUP-004` — List Supplier Payments
- **Endpoint Information:** Domain: Supplier / Admin | Method: `GET` | URL: `/api/v1/payments` | Status: Category B (UI-Wired, Backend Unverified) | Source: `paymentService.js:6` (`listPayments`) | Caller: `SupplierPage.jsx:153`, `AdminPage.jsx:292` | Role: `Administrator` (all), `Supplier` (payments linked to own `SupplierOffer`s, read-only) | Auth: Cookie session
- **Purpose:** Lists supplier payment records and their optional 0..1 `PaymentProject` linkage.
- **Request Parameters:** Query: `supplierOfferId` (int, optional), `projectId` (int, optional), `status` (string, optional). *(Note `MISMATCH-02`: `supplierId` is omitted from HTTP query in `paymentService.js:9`; Backend MUST scope by Supplier session.)*
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapPaymentDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "payRef": "PAY-2026-0091",
      "amount": 780000.00,
      "date": "2026-11-22T14:00:00Z",
      "status": "Verified",
      "validationLink": "https://bank.example/receipt/PAY-2026-0091",
      "supplierOfferId": 31,
      "adminId": 2,
      "verificationDate": "2026-11-23T09:15:00Z",
      "projectId": 101
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.Payment` (PK `PAY_ref NVARCHAR(100)`, FKs `Supplier_offer_id -> SupplierOffer(SO_ID)`, `Admin_id -> Administrator(User_ID)`). Related: `dbo.PaymentProject` (PK/FK `PAY_ref -> Payment(PAY_ref)`, FK `Project_ID -> Project(P_ID)` — 0..1 project link), `dbo.SupplierOffer` (for Supplier ownership filter). Check: `PAYamount >= 0`.
- **Frontend Behavior:** Loaded read-only in `SupplierApiShell` and `AdminApiShell`.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `SUP-005` — Update Submitted Supplier Offer
- **Endpoint Information:** Domain: Supplier | Method: `PATCH` | URL: `/api/v1/supplier-offers/{soId}` | Status: Category D (Proposed — Requires Backend Agreement) | Source: Not in UI or service currently | Role: `Supplier` (`Active`, own `Submitted` offer before CMR closing) | Auth: Cookie session
- **Purpose:** Optional workflow allowing a Supplier to revise validity days or line pricing on an unreviewed `Submitted` offer before the CMR closes.
- **Request JSON (`PROPOSED REQUEST CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "validityDays": 15,
  "items": [
    { "materialCode": "ST-016", "qty": 20.000, "unitPrice": 38800.00 }
  ]
}
```
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):** Updated `SupplierOfferDto`.
- **Error Responses (Proposed):** `400`/`422`, `401`, `403`, `404`, `409` (offer already `Accepted`/`Rejected` or CMR closed), `500`.
- **Database Mapping:** Updates `dbo.SupplierOffer.SOvalidity_days` and replaces `dbo.OfferContainsMaterial` lines atomically.
- **Frontend Behavior:** No UI edit button exists yet; requires product & Backend agreement before implementation.
- **Backend Implementation Status:** Proposed.

---

## 6. Administrator Domain (`ADM-001` – `ADM-021`)

### `ADM-001` — List User Accounts
- **Endpoint Information:** Domain: Administrator / Shared Lookup | Method: `GET` | URL: `/api/v1/accounts` | Status: Category B (UI-Wired, Backend Unverified) | Source: `accountService.js:6` (`listAccounts`) | Caller: `AdminPage.jsx:286`, `EngineerPage.jsx:158-159` (`role=Worker&status=Active`, `role=Engineer&status=Active`), `SupplierPage.jsx:158` (`role=Administrator&status=Active`) | Role: `Administrator` (full directory); scoped non-sensitive lookups for `Engineer` and `Supplier` | Auth: Cookie session
- **Purpose:** Lists WASLA user accounts with 1:1 subtype metadata filtered by role, status, and search query.
- **Request Parameters:** Query: `role` (`"Administrator"|"Engineer"|"Client"|"Supplier"|"Worker"`, optional), `status` (`"Active"|"Inactive"|"Pending"`, optional), `q` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapUserAccountDto`, BACKEND UNVERIFIED):** `Page<UserAccountDto>` (see Section 0.5). **Security note:** When `Engineer` or `Supplier` calls `ADM-001`, Backend MUST omit sensitive compensation fields (`salary`) and never expose `Upassword`.
- **Error Responses (Expected):** `401`, `403` (unauthorized role filter by non-Admin), `500`.
- **Database Mapping:** `dbo.UserAccount` left-joined with `dbo.Administrator`, `dbo.Engineer`, `dbo.Client`, `dbo.Supplier`, `dbo.Worker` on `User_ID`.
- **Frontend Behavior:** Loaded in `AdminApiShell`, `EngineerApiShell` (crew & supervisor dropdowns), and `SupplierApiShell` (admin contacts).
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ADM-002` — Update Account Status (Activate / Deactivate)
- **Endpoint Information:** Domain: Administrator | Method: `PATCH` | URL: `/api/v1/accounts/{userId}/status` | Status: Category B (Service-Only, Backend Unverified) | Source: `accountService.js:30` (`updateAccountStatus`) | Caller: Tested in `apiFoundation.test.js:146`; preview UI in `AdminPage` (`Modules.jsx:171`, `Details.jsx:167`) awaiting `AdminApiShell` wiring | Role: `Administrator` (People / Management) | Auth: Cookie session
- **Purpose:** Transitions `UserAccount.Uacc_status` between `Pending`, `Active`, and `Inactive` (employee termination = deactivation, never hard delete).
- **Request Parameters:** Path: `userId` (int, required). Body: `status` (`"Active"` | `"Inactive"` | `"Pending"`, required).
- **Request JSON (FRONTEND-CONFIRMED FROM `accountService.js:37`):**
```json
{
  "status": "Active"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapUserAccountDto`, BACKEND UNVERIFIED):** Updated `UserAccountDto`.
- **Error Responses (Expected):** `400`/`422` invalid status; `401`; `403` non-Admin or Finance-only Admin; `404` unknown `userId`; `409` self-deactivation conflict (if restricted by policy); `500`.
- **Database Mapping:** Updates `dbo.UserAccount.Uacc_status`. **Mandatory atomic Worker rule:** When setting a `Worker` to `Inactive`, atomically update `dbo.Worker` setting `Task_ID = NULL`, `Assignment_date = NULL`, `Wavailability = 0` while preserving all historical records (`ProjectTask`, `Message`, etc.).
- **Frontend Behavior:** Service ready; `AdminApiShell` awaits Backend deployment to wire live button actions.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-003` — Decide Work Request
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/work-requests/{wrId}/decision` | Status: Category B (Service-Only, Backend Unverified) | Source: `projectService.js:42` (`decideWorkRequest`) | Caller: Tested in `apiFoundation.test.js:152`; preview UI in `AdminPage` `Details.jsx` | Role: `Administrator` (Operations) | Auth: Cookie session
- **Purpose:** Approves or rejects a Client's submitted work request.
- **Request Parameters:** Path: `wrId` (int, required). Body: `status` (`"Approved"` | `"Rejected"`, required). *(Note `MISMATCH-10`: property key is `status`.)*
- **Request JSON (FRONTEND-CONFIRMED FROM `projectService.js:45`):**
```json
{
  "status": "Approved"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapWorkRequestDto`, BACKEND UNVERIFIED):** Updated `WorkRequestDto`.
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `404`, `409` (already decided or cancelled), `500`.
- **Database Mapping:** Updates `dbo.WorkRequest.WRstatus`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-004` — Create Client Quotation
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/quotations` | Status: Category B (Service-Only, Backend Unverified) | Source: `projectService.js:78` (`createQuotation`) | Caller: Tested in `apiFoundation.test.js:154` | Role: `Administrator` (Operations) | Auth: Cookie session
- **Purpose:** Issues a formal `ClientQuotation` (`QCdecision_status = 'Pending'`) for an approved `WorkRequest`.
- **Request Parameters:** Body: `workRequestId` (int, required), `issueDate` (`YYYY-MM-DD`, required), `validUntilDate` (`YYYY-MM-DD`, required, `>= issueDate`), `proposedTotalAmount` (decimal `>=0`, required), `summary` (string|null, optional). `Admin_id` derived from session.
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:245-255` & `projectService.js:82`):**
```json
{
  "workRequestId": 10,
  "issueDate": "2026-11-27",
  "validUntilDate": "2026-12-27",
  "proposedTotalAmount": 250000.00,
  "summary": "Boundary wall structural and finishing scope."
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapClientQuotationDto`, BACKEND UNVERIFIED):** Single `ClientQuotationDto` (`CLIENT-003` item shape).
- **Error Responses (Expected):** `400`/`422` `validUntilDate < issueDate` or negative amount; `401`; `403`; `404` unknown `workRequestId`; `409` work request rejected/cancelled or already has accepted quote; `500`.
- **Database Mapping:** Inserts `dbo.ClientQuotation` (`CQissue_date`, `CQvalid_until_date`, `CQproposed_total_amount`, `QCsummary`, `QCdecision_status='Pending'`, `Admin_id=session.User_ID`, `Work_request_id`). Checks: `CK_ClientQuotation_Amount`, `CK_ClientQuotation_Validity`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-005` — Create Project From Accepted Quotation
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/projects` | Status: Category B (Service-Only, Backend Unverified) | Source: `projectService.js:129` (`createProject`) | Caller: Tested in `apiFoundation.test.js:157`; preview UI in `AdminPage` `Details.jsx:314` | Role: `Administrator` (Projects) | Auth: Cookie session
- **Purpose:** Initiates a new `Project` from an unused `Accepted` `ClientQuotation` and assigns a Main Engineer (`Leader_eng_id`).
- **Request Parameters:** Body: `clientQuotationId` (int, required), `name` (string `<=200`, required), `location` (string `<=500`, required), `approvedBudget` (decimal `>=0`, required), `status` (string `<=50`, default `"Planning"`), `completionPercent` (decimal `0..100`, default `0`), `startDate` (`YYYY-MM-DD`, required), `targetDate` (`YYYY-MM-DD`, required, `>= startDate`), `actualEndDate` (`YYYY-MM-DD`|null, optional, `>= startDate`), `leaderEngId` (int, required, Active `Engineer`), `assignmentDate` (`YYYY-MM-DD`, required).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:257-291` & `projectService.js:133`):**
```json
{
  "clientQuotationId": 1,
  "name": "Horizon Boundary Wall",
  "location": "New Cairo, Plot 12",
  "approvedBudget": 250000.00,
  "status": "In progress",
  "completionPercent": 0,
  "startDate": "2026-11-28",
  "targetDate": "2027-01-20",
  "actualEndDate": null,
  "leaderEngId": 3,
  "assignmentDate": "2026-11-28"
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapProjectDto`, BACKEND UNVERIFIED):** Single `ProjectDto` (`CLIENT-005` item shape).
- **Error Responses (Expected):** `400`/`422` constraint violation; `401`; `403`; `404` unknown quotation or engineer; `409` quotation not `Accepted` or already linked to a project, or engineer is not `Active`; `500`.
- **Database Mapping:** Inserts `dbo.Project` (FKs `Leader_eng_id -> Engineer(User_ID)`, `Client_quotation_id -> ClientQuotation(CQ_ID)`). Checks: `CK_Project_Budget`, `CK_Project_Completion`, `CK_Project_Dates`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-006` — Create / Schedule Site Inspection
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/inspections` | Status: Category B (Service-Only, Backend Unverified) | Source: `inspectionService.js:32` (`createInspection`) | Caller: Domain service | Role: `Administrator` (Operations) | Auth: Cookie session
- **Purpose:** Schedules a `SiteInspection` on an existing `Project` (`P_ID NOT NULL`) with an assigned conducting `Engineer`, optionally linking `WorkRequestSiteInspection` rows.
- **Request Parameters:** Body: `projectId` (int, **required** — `P_ID` is `NOT NULL`!), `condEngineerId` (int, required, Active `Engineer`), `assignmentDate` (`YYYY-MM-DD`, required), `date` (ISO date/datetime, required), `description` (string, required), `notes` (string|null, optional), `estimatedCost` (decimal `>=0`, required), `status` (string `<=50`, default `"Scheduled"`), `workRequestIds` (int[], optional, unique positive IDs).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:326-340` & `inspectionService.js:36`):**
```json
{
  "projectId": 101,
  "condEngineerId": 3,
  "assignmentDate": "2026-11-27",
  "date": "2026-12-03T10:00:00Z",
  "description": "Concrete cube strength & curing verification.",
  "notes": null,
  "estimatedCost": 3500.00,
  "status": "Scheduled",
  "workRequestIds": [10]
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapSiteInspectionDto`, BACKEND UNVERIFIED):** Single `SiteInspectionDto` (`ENG-006` item shape).
- **Error Responses (Expected):** `400`/`422` missing `projectId` or negative cost; `401`; `403`; `404` unknown project/engineer/workRequest; `500`.
- **Database Mapping:** Atomic insert into `dbo.SiteInspection` + optional rows in `dbo.WorkRequestSiteInspection` (`SI_ID`, `WR_ID`).
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-007` — List Warehouses
- **Endpoint Information:** Domain: Administrator / Shared | Method: `GET` | URL: `/api/v1/warehouses` | Status: Category B (UI-Wired, Backend Unverified) | Source: `inventoryService.js:6` (`listWarehouses`) | Caller: `AdminPage.jsx:290`, `SupplierPage.jsx:154` | Role: `Administrator`, `Supplier`, `Engineer` | Auth: Cookie session
- **Purpose:** Lists all WASLA warehouses.
- **Request Parameters:** None.
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapWarehouseDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 1,
      "name": "Central Warehouse — 10th of Ramadan",
      "address": "Industrial Zone A3, 10th of Ramadan",
      "capacity": 5000.000,
      "phone": "+20225550101"
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** `dbo.Warehouse` (PK `WAR_ID`, `WARname`, `WARaddress`, `WARcapacity >= 0`, `WARphone NULL`).
- **Frontend Behavior:** Loaded in `AdminApiShell` and `SupplierApiShell` to resolve warehouse names/addresses on CMRs.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ADM-008` — List Materials Catalog
- **Endpoint Information:** Domain: Administrator / Shared | Method: `GET` | URL: `/api/v1/materials` | Status: Category B (UI-Wired, Backend Unverified) | Source: `inventoryService.js:17` (`listMaterials`) | Caller: `AdminPage.jsx:289`, `EngineerPage.jsx:153`, `SupplierPage.jsx:155` | Role: `Administrator`, `Engineer`, `Supplier` | Auth: Cookie session
- **Purpose:** Lists the master construction materials catalog (`MAT_code`, `MATname`, `MATunit_of_measure`).
- **Request Parameters:** None.
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapMaterialDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    { "code": "ST-016", "name": "Reinforcing Steel 16mm", "unitOfMeasure": "ton" },
    { "code": "CM-001", "name": "Portland Cement OPC", "unitOfMeasure": "ton" }
  ],
  "total": 2,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** `dbo.Material` (PK `MAT_code NVARCHAR(50)`, `MATname NVARCHAR(200)`, `MATunit_of_measure NVARCHAR(50)`).
- **Frontend Behavior:** Loaded in Admin, Engineer, and Supplier API shells for PMR forms, stock tables, CMRs, and offer lines.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ADM-009` — List Warehouse Stock
- **Endpoint Information:** Domain: Administrator | Method: `GET` | URL: `/api/v1/inventory/warehouse-stock` | Status: Category B (Service-Only, Backend Unverified) | Source: `inventoryService.js:28` (`listWarehouseStock`) | Caller: Tested in `apiFoundation.test.js:171`; preview UI in `AdminPage` `Modules.jsx:86` | Role: `Administrator` (Inventory) | Auth: Cookie session
- **Purpose:** Lists available material quantities per warehouse (`Available_Quantity` only — no reservation column).
- **Request Parameters:** Query: `warehouseId` (int, optional), `materialCode` (string `<=50`, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapWarehouseStockDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    { "warehouseId": 1, "materialCode": "ST-016", "availableQuantity": 120.000 }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** `dbo.WarehouseMaterial` (composite PK `Warehouse_id, Material_code`, FKs `Warehouse(WAR_ID)`, `Material(MAT_code)`, `Available_Quantity >= 0`).
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-010` — Create Material Transfer
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/material-transfers` | Status: Category B (Service-Only, Backend Unverified) | Source: `inventoryService.js:106` (`createMaterialTransfer`) | Caller: Domain service | Role: `Administrator` (Inventory) | Auth: Cookie session
- **Purpose:** Creates a material transfer (`MTstatus = 'Pending'`) along with its `TransferringDetails` routing and `TransferredMaterials` lines.
- **Request Parameters:** Body: `type` (string `<=50`, required), `adminId` (int — **Backend MUST derive `Admin_id` from session**), `sourceProjectId` (int|null), `destinationProjectId` (int|null), `involvedWarehouseId` (int|null), `items` (non-empty array of unique `{ materialCode, quantity (>0) }`). Must have a valid source (project or warehouse), valid destination (project or warehouse), and `sourceProjectId !== destinationProjectId`.
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:434-456` & `inventoryService.js:110`):**
```json
{
  "type": "Warehouse to Project",
  "adminId": 1,
  "sourceProjectId": null,
  "destinationProjectId": 101,
  "involvedWarehouseId": 1,
  "items": [
    { "materialCode": "ST-016", "quantity": 12.000 }
  ]
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapMaterialTransferDto`, BACKEND UNVERIFIED):** Single `MaterialTransferDto` (`ENG-012` item shape).
- **Error Responses (Expected):** `400`/`422` invalid source/destination or duplicate line; `401`; `403`; `404` unknown project/warehouse/material; `409` insufficient source balance; `500`.
- **Database Mapping:** Atomic insert into `dbo.MaterialTransfer` + `dbo.TransferringDetails` + `dbo.TransferredMaterials`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-011` — Advance Material Transfer Status
- **Endpoint Information:** Domain: Administrator | Method: `PATCH` | URL: `/api/v1/material-transfers/{mtId}/status` | Status: Category B (Service-Only, Backend Unverified) | Source: `inventoryService.js:119` (`updateMaterialTransferStatus`) | Caller: Tested in `apiFoundation.test.js:173`; preview UI in `AdminPage` `Details.jsx:190-200` | Role: `Administrator` (Inventory) | Auth: Cookie session
- **Purpose:** Transitions a material transfer through `Pending -> Approved -> Dispatched -> Received` (or `Pending -> Rejected`) and updates source/destination stock balances atomically without any reservation column.
- **Request Parameters:** Path: `mtId` (int, required). Body: `status` (`"Approved"|"Dispatched"|"Received"|"Rejected"`, required).
- **Request JSON (FRONTEND-CONFIRMED FROM `inventoryService.js:122`):**
```json
{
  "status": "Dispatched"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapMaterialTransferDto`, BACKEND UNVERIFIED):** Updated `MaterialTransferDto`.
- **Error Responses (Expected):** `400`/`422` invalid transition; `401`; `403`; `404`; `409` insufficient source stock (`Available_Quantity` or `Allocated_Quantity - Consumed_Quantity < Quantity`) or invalid stage order; `500`.
- **Database Mapping:** Atomic SQL transaction updating `dbo.MaterialTransfer.MTstatus` plus `dbo.WarehouseMaterial.Available_Quantity` and/or `dbo.ProjectStock.Allocated_Quantity` (upsert destination row if missing). Never allow negative balances or `Allocated_Quantity < Consumed_Quantity`.
- **Frontend Behavior:** Service ready (`operations.js:141-178` deducts source on `Dispatched` and credits destination on `Received`; `schemaDemoStore` applies on `Received` — **Backend team should standardize whether deduction happens on `Dispatched` and credit on `Received` in two atomic steps, or atomically on `Received`**).
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-012` — Create Company Material Request (CMR)
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/company-material-requests` | Status: Category B (Service-Only, Backend Unverified) | Source: `procurementService.js:20` (`createCompanyMaterialRequest`) | Caller: Domain service | Role: `Administrator` (Procurement) | Auth: Cookie session
- **Purpose:** Opens a new procurement CMR for a warehouse with target unit prices only (`Target_unit_price >= 0`; NO quantity field).
- **Request Parameters:** Body: `warehouseId` (int, required), `adminId` (int — **derive from session**), `issueDate` (`YYYY-MM-DD`, required), `closingDate` (`YYYY-MM-DD`|null, optional, `>= issueDate`), `items` (non-empty array of unique `{ materialCode, targetUnitPrice (>=0) }`). Rejects `qty`/`quantity`/`requestedQty` on lines!
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:399-417` & `procurementService.js:24`):**
```json
{
  "warehouseId": 1,
  "adminId": 1,
  "issueDate": "2026-11-27",
  "closingDate": "2026-12-10",
  "items": [
    { "materialCode": "ST-016", "targetUnitPrice": 39500.00 }
  ]
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapCompanyMaterialRequestDto`, BACKEND UNVERIFIED):** Single `CompanyMaterialRequestDto` (`SUP-001` item shape, `status: "Open"`).
- **Error Responses (Expected):** `400`/`422` invalid dates, negative price, duplicate code; `401`; `403`; `404` unknown warehouse/material; `500`.
- **Database Mapping:** Atomic insert into `dbo.CompanyMaterialRequest` (`CMR_status='Open'`) + `dbo.CompanyRequestContainsMaterial`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-013` — Decide Supplier Offer
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/supplier-offers/{soId}/decision` | Status: Category B (Service-Only, Backend Unverified) | Source: `procurementService.js:58` (`decideSupplierOffer`) | Caller: Preview UI in `AdminPage` `Details.jsx:168-180` | Role: `Administrator` (Procurement) | Auth: Cookie session
- **Purpose:** Accepts or rejects a valid, unexpired `SupplierOffer`.
- **Request Parameters:** Path: `soId` (int, required). Body: `status` (`"Accepted"` | `"Rejected"`, required). *(Note `MISMATCH-10`: property key is `status`.)*
- **Request JSON (FRONTEND-CONFIRMED FROM `procurementService.js:61`):**
```json
{
  "status": "Accepted"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapSupplierOfferDto`, BACKEND UNVERIFIED):** Updated `SupplierOfferDto`.
- **Error Responses (Expected):** `400`/`422`, `401`, `403` (Suppliers strictly forbidden), `404`, `409` (offer expired past `SOsubmission_date + SOvalidity_days` or already decided), `500`.
- **Database Mapping:** Updates `dbo.SupplierOffer.SOstatus` (and optionally closes parent `dbo.CompanyMaterialRequest.CMR_status` if business rule requires single winning offer — **TBD: Requires Backend Confirmation**).
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-014` — Record Supplier Payment
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/payments` | Status: Category B (Service-Only, Backend Unverified) | Source: `paymentService.js:28` (`createPayment`) | Caller: Domain service | Role: `Administrator` (Finance) | Auth: Cookie session
- **Purpose:** Records a payment for an accepted `SupplierOffer` (`PAYstatus = 'Pending'`) with optional 0..1 `PaymentProject` link.
- **Request Parameters:** Body: `payRef` (string `<=100`, required, unique PK), `amount` (decimal `>=0`, required), `date` (ISO date/datetime, required), `supplierOfferId` (int, required), `adminId` (int — **derive from session**), `validationLink` (string `<=2048`|null, optional), `projectId` (int|null, optional).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:458-468` & `paymentService.js:32`):**
```json
{
  "payRef": "PAY-2026-0092",
  "amount": 520000.00,
  "date": "2026-11-27T11:00:00Z",
  "supplierOfferId": 31,
  "adminId": 2,
  "validationLink": "https://bank.example/receipt/PAY-2026-0092",
  "projectId": 101
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapPaymentDto`, BACKEND UNVERIFIED):** Single `PaymentDto` (`SUP-004` item shape).
- **Error Responses (Expected):** `400`/`422`, `401`, `403` (non-Finance Admin or non-Admin), `404` unknown offer/project, `409` duplicate `PAY_ref`, `500`.
- **Database Mapping:** Atomic insert into `dbo.Payment` (`PAY_ref` PK, `PAYstatus='Pending'`, `Verification_date=NULL`) + optional insert into `dbo.PaymentProject` (`PAY_ref`, `Project_ID`).
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-015` — Verify or Reject Supplier Payment
- **Endpoint Information:** Domain: Administrator | Method: `PATCH` | URL: `/api/v1/payments/{payRef}/verify` | Status: Category B (Service-Only, Backend Unverified) | Source: `paymentService.js:41` (`verifyPayment`) | Caller: Preview UI in `AdminPage` `Details.jsx:181-189` | Role: `Administrator` (Finance) | Auth: Cookie session
- **Purpose:** Verifies or rejects a pending supplier payment and stamps `Verification_date` and verifying `Admin_id`.
- **Request Parameters:** Path: `payRef` (string `<=100`, URL-encoded, required). Body: `status` (`"Verified"` | `"Rejected"`, required).
- **Request JSON (FRONTEND-CONFIRMED FROM `paymentService.js:44`):**
```json
{
  "status": "Verified"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapPaymentDto`, BACKEND UNVERIFIED):** Updated `PaymentDto`.
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `404` unknown `PAY_ref`, `409` already verified/rejected, `500`.
- **Database Mapping:** Updates `dbo.Payment` (`PAYstatus`, `Admin_id=session.User_ID`, `Verification_date=SYSDATETIME()` when `Verified`).
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-016` — Update Complaint Status
- **Endpoint Information:** Domain: Administrator | Method: `PATCH` | URL: `/api/v1/complaints/{comId}/status` | Status: Category B (Service-Only, Backend Unverified) | Source: `complaintService.js:28` (`updateComplaintStatus`) | Caller: Preview UI in `AdminPage` `Details.jsx` & `FocusedModules.jsx:109` | Role: `Administrator` (Communication) | Auth: Cookie session
- **Purpose:** Marks a Client or Supplier complaint as `Resolved` (or reopens to `Open`).
- **Request Parameters:** Path: `comId` (int, required). Body: `status` (`"Open"` | `"Resolved"`, required).
- **Request JSON (FRONTEND-CONFIRMED FROM `complaintService.js:31`):**
```json
{
  "status": "Resolved"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapComplaintDto`, BACKEND UNVERIFIED):** Updated `ComplaintDto` (`COMM-003` item shape).
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `404`, `500`.
- **Database Mapping:** Updates `dbo.Complaint.COMstatus`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-017` — Update Project Material Request (PMR) Status
- **Endpoint Information:** Domain: Administrator | Method: `PATCH` | URL: `/api/v1/project-material-requests/{pmrId}/status` | Status: Category C (Required — Not Implemented) | Source: Not yet in `inventoryService.js` | Caller: Needed by Admin Inventory PMR review (`OverviewPanels.jsx:225`) | Role: `Administrator` (Inventory) | Auth: Cookie session
- **Purpose:** Allows Administrators to approve, fulfill, or reject Engineer-submitted `ProjectMaterialRequest` records.
- **Request JSON (`PROPOSED REQUEST CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "status": "Approved"
}
```
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):** Updated `ProjectMaterialRequestDto` (`ENG-010` item shape).
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `404`, `409`, `500`.
- **Database Mapping:** Updates `dbo.ProjectMaterialRequest.PMRstatus`.
- **Frontend Behavior:** PMRs currently render read-only in Admin preview (`OverviewPanels.jsx:225`).
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

### `ADM-018` — Provision Internal Staff Account
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/accounts/staff` | Status: Category C (Required — Not Implemented) | Source: Not yet in `accountService.js` | Caller: Referenced in `SignUpForm.jsx:246` ("Administrator, Engineer, and Worker accounts are created directly by WASLA Administration") | Role: `Administrator` (Management) | Auth: Cookie session
- **Purpose:** Allows Administrators to create internal `Administrator`, `Engineer`, or `Worker` accounts directly (public sign-up is strictly limited to `Client` and `Supplier`).
- **Request JSON (`PROPOSED REQUEST CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "role": "Engineer",
  "name": "Hossam Adel",
  "email": "hossam.adel@wasla.example",
  "password": "TempPassword123",
  "phone": "+201009998877",
  "accStatus": "Active",
  "engineer": {
    "specialization": "MEP",
    "yearsOfExp": 6,
    "salary": 24000.00
  }
}
```
  *(For `Administrator`: `{ "title", "department", "salary" }`; for `Worker`: `{ "salary", "skills", "availability": true }`.)*
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):** `201 Created` canonical `UserAccountDto` (Section 0.5).
- **Error Responses (Expected):** `400`/`422` missing subtype fields or negative salary/experience; `401`; `403`; `409` duplicate email; `500`.
- **Database Mapping:** Atomic insert into `dbo.UserAccount` + exactly one of `dbo.Administrator`, `dbo.Engineer`, `dbo.Worker`.
- **Frontend Behavior:** Requires Admin User Management creation dialog once Backend contract is approved.
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

### `ADM-019` — Create / Update Warehouse
- **Endpoint Information:** Domain: Administrator | Method: `POST` `/api/v1/warehouses` & `PATCH` `/api/v1/warehouses/{warId}` | Status: Category D (Proposed — Requires Backend Agreement) | Role: `Administrator` (Inventory) | Auth: Cookie session
- **Purpose:** Enables managing warehouse catalog records beyond seeded entries.
- **Request JSON (`PROPOSED REQUEST CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "name": "West Cairo Logistics Hub",
  "address": "6th of October Industrial Park",
  "capacity": 3500.000,
  "phone": "+20238201100"
}
```
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):** `WarehouseDto` (`ADM-007` item shape).
- **Database Mapping:** Inserts/updates `dbo.Warehouse` (`WARname <= 150`, `WARaddress <= 500`, `WARcapacity >= 0`, `WARphone <= 20 NULL`).
- **Backend Implementation Status:** Proposed.

### `ADM-020` — Create Material Catalog Entry
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/materials` | Status: Category D (Proposed — Requires Backend Agreement) | Role: `Administrator` (Inventory) | Auth: Cookie session
- **Purpose:** Adds new standardized materials to `dbo.Material`.
- **Request JSON (`PROPOSED REQUEST CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "code": "BR-010",
  "name": "Red Clay Perforated Brick",
  "unitOfMeasure": "pallet"
}
```
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):** `MaterialDto` (`ADM-008` item shape).
- **Error Responses (Proposed):** `400`/`422`, `401`, `403`, `409` duplicate `MAT_code`, `500`.
- **Database Mapping:** Inserts `dbo.Material` (PK `MAT_code <= 50`, `MATname <= 200`, `MATunit_of_measure <= 50`).
- **Backend Implementation Status:** Proposed.

### `ADM-021` — Management Reports Aggregate Summary
- **Endpoint Information:** Domain: Administrator | Method: `GET` | URL: `/api/v1/reports/summary` | Status: Category D (Proposed — Requires Backend Agreement) | Role: `Administrator` (Management) | Auth: Cookie session
- **Purpose:** Returns pre-aggregated metrics for `Reports.jsx` (projects by status, completion, overdue tasks, active staff assignments, stock totals, transfer & payment status counts) without downloading unbounded full tables.
- **Request Parameters:** None (or optional date/status filters — `TBD — Requires Backend Confirmation`).
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):** `TBD — Requires Backend Confirmation` (grouped counts and balances derived strictly from `Project`, `ProjectTask`, `ProjectStock`, `WarehouseMaterial`, `MaterialTransfer`, and `Payment`).
- **Database Mapping:** Read-only aggregate queries over `Project`, `ProjectTask`, `Engineer`, `Worker`, `ProjectStock`, `WarehouseMaterial`, `MaterialTransfer`, `Payment`.
- **Backend Implementation Status:** Proposed.

---

## 7. Shared Communication Domain (`COMM-001` – `COMM-005`)

### `COMM-001` — List Direct Messages
- **Endpoint Information:** Domain: Shared Communication | Method: `GET` | URL: `/api/v1/messages` | Status: Category B (UI-Wired, Backend Unverified) | Source: `messageService.js:6` (`listMessages`) & `messageService.js:20` (`listThreadsForUser`) | Caller: `AdminPage.jsx:294`, `ClientPage.jsx:149`, `EngineerPage.jsx:157`, `WorkerPage.jsx:135`, `SupplierPage.jsx:157` | Role: Any authenticated `Active` user (`Sender_ID == me OR Recipient_ID == me`) | Auth: Cookie session
- **Purpose:** Retrieves flat direct `Message` rows involving the authenticated user; Frontend groups them into virtual counterparty conversations via `groupMessagesIntoThreads()`.
- **Request Parameters:** Query: `counterpartyUserId` (int, optional — used by `listMessages`, omitted by `listThreadsForUser`).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapMessageDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 50,
      "subject": "Slab inspection schedule",
      "body": "Column reinforcement is ready for inspection tomorrow at 10:00.",
      "sentTime": "2026-11-27T10:00:00Z",
      "senderId": 11,
      "recipientId": 4
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
  *(Recommendation per `MISMATCH-05`: Include optional `senderName`, `senderRole`, `recipientName`, `recipientRole` on each item so thread headers never fall back to `USR-{id}`.)*
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.[Message]` (PK `M_ID`, FKs `Sender_ID -> UserAccount(User_ID)`, `Recipient_ID -> UserAccount(User_ID)`). Columns: `Msubject NVARCHAR(255) NOT NULL`, `Mbody NVARCHAR(MAX) NOT NULL`, `Msent_time DATETIME2(0) NOT NULL`. No `Thread_ID` or `IsRead` column exists.
- **Frontend Behavior:** Called by all 5 `*ApiShell`s on mount and reload; grouped client-side by counterparty `User_ID`.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `COMM-002` — Send Direct Message
- **Endpoint Information:** Domain: Shared Communication | Method: `POST` | URL: `/api/v1/messages` | Status: Category B (UI-Wired, Backend Unverified) | Source: `messageService.js:34` (`sendMessage`) | Caller: `ClientPage.jsx:200`, `EngineerPage.jsx:237`, `WorkerPage.jsx:193`, `SupplierPage.jsx:229` | Role: Any authenticated `Active` user (subject to role recipient boundaries) | Auth: Cookie session
- **Purpose:** Sends a direct message with mandatory `Msubject` to an authorized WASLA account.
- **Request Parameters:** Body: `senderId` (int — sent by current frontend validator; **Backend MUST derive `Sender_ID` from session** per `MISMATCH-03`), `recipientId` (int, required, `!== senderId`), `subject` (string, required, `<=255`), `body` (string, required, non-empty).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:470-479` & `messageService.js:38`):**
```json
{
  "senderId": 11,
  "recipientId": 4,
  "subject": "Column Grid B readiness",
  "body": "Stirrups and vertical bars are installed and ready for inspection."
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapMessageDto`, BACKEND UNVERIFIED):** Single `MessageDto` (`COMM-001` item shape).
- **Error Responses (Expected):** `400`/`422` blank subject/body or self-messaging (`senderId == recipientId`); `401`; `403` recipient outside role policy (**Worker** may ONLY message assigned `Supervisor_eng_id` or `Project.Leader_eng_id`; **Supplier** may ONLY message active `Administrator`s); `404` unknown recipient; `500`.
- **Database Mapping:** Inserts `dbo.[Message]` (`Msubject`, `Mbody`, `Msent_time=SYSDATETIME()`, `Sender_ID=session.User_ID`, `Recipient_ID`).
- **Frontend Behavior:** Triggered by Conversation reply bar or `"Send direct message"` modal; reloads workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `COMM-003` — List Complaints
- **Endpoint Information:** Domain: Shared Communication | Method: `GET` | URL: `/api/v1/complaints` | Status: Category B (UI-Wired, Backend Unverified) | Source: `complaintService.js:6` (`listComplaints`) | Caller: `AdminPage.jsx:293`, `ClientPage.jsx:150`, `SupplierPage.jsx:156` | Role: `Administrator` (all), `Client` & `Supplier` (own `Comp_User_ID == session.User_ID`) | Auth: Cookie session
- **Purpose:** Lists complaints submitted by the authenticated Client/Supplier (or all complaints for Administrators).
- **Request Parameters:** Query: `status` (string, optional). *(Note `MISMATCH-02`: `compUserId` is omitted from HTTP query in `complaintService.js:9`; Backend MUST scope by session for non-Admins.)*
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapComplaintDto`, BACKEND UNVERIFIED):**
```json
{
  "items": [
    {
      "id": 4,
      "subject": "Delayed material delivery invoice",
      "body": "Invoice verification for SO-31 has been pending for 10 days.",
      "sentDate": "2026-11-21T13:10:00Z",
      "status": "Open",
      "compUserId": 9
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** `dbo.Complaint` (PK `COM_ID`, FK `Comp_User_ID -> UserAccount(User_ID)`). Columns: `COMsubject NVARCHAR(255)`, `COMbody NVARCHAR(MAX)`, `COMsent_date DATETIME2(0)`, `COMstatus NVARCHAR(50)`. No `category`, `priority`, or `resolutionNotes` columns exist.
- **Frontend Behavior:** Loaded in Admin, Client, and Supplier API shells.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `COMM-004` — Submit Complaint
- **Endpoint Information:** Domain: Shared Communication | Method: `POST` | URL: `/api/v1/complaints` | Status: Category B (UI-Wired, Backend Unverified) | Source: `complaintService.js:19` (`createComplaint`) | Caller: `ClientPage.jsx:207`, `SupplierPage.jsx:236` | Role: `Client`, `Supplier` (`Active`) | Auth: Cookie session
- **Purpose:** Submits a new formal complaint (`COMstatus = 'Open'`) tied to the authenticated account.
- **Request Parameters:** Body: `compUserId` (int — sent by current frontend validator; **Backend MUST derive `Comp_User_ID` from session** per `MISMATCH-03`), `subject` (string, required, `<=255`), `body` (string, required, non-empty).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js:481-486` & `complaintService.js:23`):**
```json
{
  "compUserId": 6,
  "subject": "Site gate access delay",
  "body": "Concrete mixer truck waited 2 hours due to missing site clearance."
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapComplaintDto`, BACKEND UNVERIFIED):** Single `ComplaintDto` (`COMM-003` item shape, `status: "Open"`).
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `500`.
- **Database Mapping:** Inserts `dbo.Complaint` (`COMsubject`, `COMbody`, `COMsent_date=SYSDATETIME()`, `COMstatus='Open'`, `Comp_User_ID=session.User_ID`).
- **Frontend Behavior:** Triggered by `"Submit complaint"` modal in Client and Supplier portals; reloads workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `COMM-005` — List Authorized Message Recipients
- **Endpoint Information:** Domain: Shared Communication | Method: `GET` | URL: `/api/v1/messages/recipients` | Status: Category C (Required — Not Implemented) | Source: Not yet in `messageService.js` | Caller: Needed by `ClientApiShell:172` and `EngineerApiShell:197` (currently `recipients: []`) | Role: Authenticated (`Active`, role-scoped) | Auth: Cookie session
- **Purpose:** Returns the authorized list of WASLA contacts the signed-in user is permitted to message (Client -> active Administrators + Main Engineers of their own projects; Engineer -> active Staff + Workers; Worker -> assigned Task Supervisor + Main Engineer; Supplier -> active Administrators; Admin -> all active accounts).
- **Request Parameters:** None.
- **Request JSON:** None.
- **Response JSON (`PROPOSED RESPONSE CONTRACT — REQUIRES BACKEND AGREEMENT`):**
```json
{
  "items": [
    { "userId": 1, "name": "Nour Hassan", "role": "Administrator", "title": "CEO / Super Admin" },
    { "userId": 3, "name": "Omar Sami", "role": "Engineer", "specialization": "Structural" }
  ]
}
```
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Read-only projection over `dbo.UserAccount` (`Uacc_status='Active'`) scoped via `Project`, `ProjectTask`, `Worker`, and subtype tables. Never returns `Upassword` or `salary`.
- **Frontend Behavior:** Populates the `"Recipient"` `<select>` in `"Send direct message"` modals and provides `directoryById` to `groupMessagesIntoThreads()`.
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

---

## 8. Complete 29-Table `schema.txt` Coverage Audit

Every single table in the authoritative 29-table SQL Server schema (`schema.txt`) maps directly to documented endpoints above (zero invented tables, zero invented columns):

| # | SQL Table (`schema.txt`) | Primary Key | Mapped Endpoint IDs |
|---:|---|---|---|
| 1 | `dbo.UserAccount` | `User_ID` | `AUTH-001`..`007`, `AUTH-009`, `ADM-001`..`002`, `ADM-018`, `COMM-005` |
| 2 | `dbo.Administrator` | `User_ID` | `AUTH-001`, `AUTH-004`, `ADM-001`, `ADM-004`, `ADM-010`, `ADM-012`, `ADM-014`..`015`, `ADM-018` |
| 3 | `dbo.Engineer` | `User_ID` | `AUTH-001`, `AUTH-004`, `ADM-001`, `ADM-005`..`006`, `ADM-018`, `ENG-001`..`007`, `WRK-001`..`002` |
| 4 | `dbo.Client` | `User_ID` | `AUTH-001`..`002`, `AUTH-004`, `ADM-001`, `CLIENT-001`..`002` |
| 5 | `dbo.Supplier` | `User_ID` | `AUTH-001`, `AUTH-003`..`004`, `ADM-001`, `SUP-002`..`003`, `SUP-005` |
| 6 | `dbo.Worker` | `User_ID` | `AUTH-001`, `AUTH-004`, `ADM-001`..`002`, `ADM-018`, `ENG-002`, `ENG-005`, `WRK-001`..`002` |
| 7 | `dbo.WorkRequest` | `WR_ID` | `CLIENT-001`..`002`, `CLIENT-006`..`007`, `ADM-003` |
| 8 | `dbo.ClientQuotation` | `CQ_ID` | `CLIENT-003`..`004`, `ADM-004`..`005` |
| 9 | `dbo.Project` | `P_ID` | `CLIENT-005`, `CLIENT-008`, `ADM-005`, `ENG-001`, `WRK-001`..`002`, `ADM-021` |
| 10 | `dbo.ProjectTask` | `PT_ID` | `ENG-002`..`004`, `ENG-013`, `WRK-001`..`002`, `CLIENT-008`, `ADM-021` |
| 11 | `dbo.SiteInspection` | `SI_ID` | `ENG-006`..`007`, `ADM-006` |
| 12 | `dbo.WorkRequestSiteInspection` | `(SI_ID, WR_ID)` | `ENG-006`, `ADM-006` |
| 13 | `dbo.Warehouse` | `WAR_ID` | `ADM-007`, `ADM-019` |
| 14 | `dbo.Material` | `MAT_code` | `ADM-008`, `ADM-020` |
| 15 | `dbo.WarehouseMaterial` | `(Warehouse_id, Material_code)` | `ADM-009`, `ADM-011`, `ADM-021` |
| 16 | `dbo.ProjectStock` | `(Project_ID, Material_code)` | `ENG-008`..`009`, `ADM-011`, `CLIENT-008`, `ADM-021` |
| 17 | `dbo.CompanyMaterialRequest` | `CMR_ID` | `SUP-001`, `ADM-012`..`013` |
| 18 | `dbo.CompanyRequestContainsMaterial` | `(Company_material_request_id, Material_code)` | `SUP-001`, `ADM-012` |
| 19 | `dbo.SupplierOffer` | `SO_ID` | `SUP-002`..`003`, `SUP-005`, `ADM-013` |
| 20 | `dbo.OfferContainsMaterial` | `(Supplier_offer_id, Material_code)` | `SUP-002`..`003`, `SUP-005` |
| 21 | `dbo.MaterialTransfer` | `MT_ID` | `ENG-012`, `ADM-010`..`011`, `ADM-021` |
| 22 | `dbo.TransferringDetails` | `Material_transfer_ID` | `ENG-012`, `ADM-010`..`011` |
| 23 | `dbo.TransferredMaterials` | `(Material_transfer_ID, Material_code)` | `ENG-012`, `ADM-010`..`011` |
| 24 | `dbo.Payment` | `PAY_ref` | `SUP-004`, `ADM-014`..`015`, `ADM-021` |
| 25 | `dbo.PaymentProject` | `PAY_ref` | `SUP-004`, `ADM-014` |
| 26 | `dbo.[Message]` | `M_ID` | `COMM-001`..`002` |
| 27 | `dbo.Complaint` | `COM_ID` | `COMM-003`..`004`, `ADM-016` |
| 28 | `dbo.ProjectMaterialRequest` | `PMR_ID` | `ENG-010`..`011`, `ADM-017` |
| 29 | `dbo.ProjectMaterialRequestsMaterial` | `(Project_material_request_id, Material_code)` | `ENG-010`..`011` |
