# WASLA — Complete API Data Contracts Specification (`API-DATA-CONTRACTS.md`)

**Document Role:** Detailed Request, Response, Validation, Error, Frontend Behavior & SQL Database Contract for All 66 Endpoint IDs
**Source baseline:** `daca453` (WASLA repository). Category A is Backend source-confirmed. Categories B, C and D have no Backend route. Request examples reflect current Frontend serialization or are marked as pending proposals. Expected responses are integration contracts, not tested Backend behavior.

**Source Evidence:** `frontend/src/services/api/apiClient.js`, `mappers.js`, `schema/waslaSchema.js`, `domains/*.js`, `context/AuthContext.jsx`, `pages/*/*Page.jsx`, `backend/src/WASLA.API/Program.cs`, and `schema.txt`
**Companion Documents:** [`API-ENDPOINTS.md`](./API-ENDPOINTS.md) | [`API-INTEGRATION-STATUS.md`](./API-INTEGRATION-STATUS.md)

---

## 0. Global Transport, Envelope & Error Contracts

### 0.1 Base URL, Headers & Session Credentials (`frontend/src/services/api/apiClient.js`)
- **Base URL:** `VITE_API_BASE_URL` (default `http://localhost:5080`, matching `backend/src/WASLA.API/Properties/launchSettings.json`).
- **Default Request Headers:** `Accept: application/json, application/problem+json`; when a request body is present, `Content-Type: application/json`.
- **Session Transport:** `credentials: "include"` on all `/api/v1/*` requests (cookie-based session). No `Authorization: Bearer` header is sent unless Backend & Frontend agree to change the scheme.
- **Protected operations:** Require an authenticated Active account and the role/relationship described per operation. A Frontend guard, including the Admin preview’s department grouping, is evidence of intended policy. Backend authorization must enforce it independently. Subtype role is derived from the corresponding subtype row. The DDL does not enforce exclusivity across the five subtype tables.
- **Abort handling:** Most domain requests pass a caller-provided `AbortSignal`. `AUTH-010` currently sends no signal.
- **Types and dates:** SQL IDs use `INT`. JSON selectors and IDs should be numbers within the SQL range. Serialize `DATE` as `YYYY-MM-DD` and `DATETIME2(0)` as an ISO timestamp with seconds under an agreed timezone convention. SQL `DATETIME2` carries no offset. Use decimal quantities at scale 3 and monetary values at scale 2 where the SQL dictionary specifies these scales. UI number coercion is not a storage guarantee. SQL constraints and service-level rules are identified separately in Section 8.1.

### 0.2 Pagination Envelope (`serviceRuntime.js`)
`normalizePage()` accepts either a paged object (recommended) or a raw JSON array:
```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "pageSize": 20
}
```

### 0.3 Expected Error Envelope (`apiClient.js` — Backend Missing)
Frontend parses JSON with the `application/problem+json` shape into `ApiError` / `SessionExpiredError`:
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
- **401 Unauthorized:** For domain `request()` calls, throws `SessionExpiredError`, fires global `onSessionExpired` listeners, clears `AuthContext`, and transitions protected routes to the Session Expired screen.
- **404 (non-JSON) / 501 / Network Error:** Throws `PendingBackendError` (`isPendingBackend = true`) — UI renders honest unavailable notices without faking success or falling back to demo data.
- **Other HTTP errors, including 400 / 403 / 404 (JSON) / 409 / 410 / 422 / 429 / 500:** Throws `ApiError` preserving `status`, `title`, `detail`, `fieldErrors`, `traceId`, `code`, and optional `accountStatus` (`Pending` | `Inactive`).

### 0.4 Dual Property Mapping (`mappers.js`)
`mappers.js` accepts either camelCase JSON properties (recommended for ASP.NET Core) or exact SQL column names (`User_ID`, `Uname`, `QCdecision_status`, `PAY_ref`, etc.). All examples below show recommended camelCase JSON.

### 0.5 Canonical `UserAccountDto` (`mappers.js`)
The full account DTO is used by `AUTH-001`, `AUTH-004`, `AUTH-010`, authorized `ADM-001` / `ADM-002` and `ENG-005`. Limited directory callers receive the permitted projection. Never include `Upassword`. `role` derives from subtype membership, `displayRef` is computed by the mapper and optional `avatar` has no SQL backing in this schema.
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

## 1. Authentication & System Domain (`AUTH-001` – `AUTH-010`)

### `AUTH-001` — Sign In
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/sign-in` | Status: Category B (UI-Wired, Backend Missing) | Source: `frontend/src/services/domains/authService.js` (`signIn`) | Caller: `AuthContext.jsx` <- `SignInPage.jsx` | Role: Public (Active accounts only) | Auth: None (issues session cookie)
- **Purpose:** Authenticates a WASLA user via email and password, verifies `Uacc_status = 'Active'`, resolves their single subtype role, and establishes a cookie session.
- **Request Parameters:** Headers: `Content-Type: application/json`, `Accept: application/json, application/problem+json` | Body: `email` (string, required, `<=254`, valid email), `password` (string, required, non-empty), `rememberMe` (boolean, optional, default `false`).
- **Request JSON (FRONTEND-CONFIRMED FROM `authService.js`):**
```json
{
  "email": "projects@northline.example",
  "password": "ExamplePassword123",
  "rememberMe": false
}
```
- **Response JSON (EXPECTED — MAPPED IN `authService.js`, BACKEND NOT IMPLEMENTED):**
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
  *(Note: `authService.js` also accepts a bare `UserAccountDto` without a `user` wrapper; `expiresAt` is nullable string.)*
- **Error Responses (required Backend contract):** `400`/`422` invalid payload, `401` invalid credentials, `403` with JSON `code: "ACCOUNT_PENDING"` or `"ACCOUNT_INACTIVE"` and matching `accStatus`, `500` server error. The shared client treats a `401` as a session-expiry event even on sign-in.
- **Database Mapping:** Main: `dbo.UserAccount` (PK `User_ID`, UNIQUE `Uemail`, columns `Uemail`, `Upassword`, `Uacc_status`, `Uname`, `Uphone_number`, `Ucreation_date`). Related (1:1 subtype lookup): `dbo.Administrator`, `dbo.Engineer`, `dbo.Client`, `dbo.Supplier`, `dbo.Worker` (FK `User_ID -> UserAccount.User_ID`).
- **Frontend Behavior:** Triggered by Sign In form submit in `SignInPage.jsx`. Shows `"Signing in..."` spinner and disables inputs. On `200` with `Active` + valid role, updates `AuthContext` and navigates to safe `?redirect=` or `ROLE_ROUTES[role]`. On `Pending`/`Inactive` error (`accountStatus`), navigates to `/account/pending` or `/account/inactive`. On other failure, displays alert banner without clearing email.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `AUTH-002` — Register Client
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/register/client` | Status: Category B (UI-Wired, Backend Missing) | Source: `authService.js` (`registerClient`) | Caller: `AuthContext.jsx` <- `SignUpPage.jsx` | Role: Public | Auth: None
- **Purpose:** Publicly registers a new Client account in `Pending` status awaiting Administrator activation.
- **Request Parameters:** Body: `name` (string, required, `<=150`), `email` (string, required, `<=254`, valid email), `password` (string, required, `10–128` chars, `>=1` letter and `>=1` digit), `phone` (string|null, optional, `<=20`), `address` (string, required, `<=500`). Explicitly rejects `type: "Applicant"` and `clientType` (`waslaSchema.js`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `authService.js`):**
```json
{
  "name": "Salma Tarek",
  "email": "salma@example.com",
  "password": "Password123",
  "phone": "+201001119999",
  "address": "Heliopolis, Cairo"
}
```
- **Response JSON (EXPECTED — BACKEND NOT IMPLEMENTED):**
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
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/register/supplier` | Status: Category B (UI-Wired, Backend Missing) | Source: `authService.js` (`registerSupplier`) | Caller: `AuthContext.jsx` <- `SignUpPage.jsx` | Role: Public | Auth: None
- **Purpose:** Publicly registers a new Supplier account in `Pending` status awaiting Administrator activation.
- **Request Parameters:** Body: `name` (string, required, `<=150`), `email` (string, required, `<=254`), `password` (string, required, `10–128` chars, letter + digit), `phone` (string|null, optional, `<=20`), `taxRegNo` (string, required, `<=50`), `address` (string, required, `<=500`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `authService.js`):**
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
- **Response JSON (EXPECTED — BACKEND NOT IMPLEMENTED):**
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
- **Endpoint Information:** Domain: Authentication | Method: `GET` | URL: `/api/v1/auth/me` | Status: Category B (UI-Wired, Backend Missing) | Source: `authService.js` (`getCurrentUser`) | Caller: `AuthContext.jsx` (`refreshSession` on mount) | Role: Authenticated | Auth: Cookie session (`credentials: "include"`)
- **Purpose:** Restores the active authenticated user profile and subtype role on page load or refresh in API/production mode.
- **Request Parameters:** None (session cookie only).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapUserAccountDto`, BACKEND NOT IMPLEMENTED):** Canonical `UserAccountDto` (see Section 0.5).
- **Error Responses (Expected):** `401` missing/expired session (triggers `onSessionExpired` -> Session Expired gate); `403` non-active account; `500` server error.
- **Database Mapping:** `dbo.UserAccount` joined to 1:1 subtype (`Administrator`, `Engineer`, `Client`, `Supplier`, `Worker`) by session `User_ID`.
- **Frontend Behavior:** `AuthContext.refreshSession` calls on entering API mode. An Active account with a known role becomes authenticated. If a non-Active DTO is returned, the context retains it to display the corresponding account gate. An unrecognized role or a failed session check never unlocks a dashboard.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `AUTH-005` — Sign Out
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/sign-out` | Status: Category B (UI-Wired, Backend Missing) | Source: `authService.js` (`signOut`) | Caller: `AuthContext.jsx` <- all 5 dashboards + `ProtectedRoute.jsx` | Role: Authenticated | Auth: Cookie session
- **Purpose:** Terminates the user's server session and clears the authentication cookie.
- **Request Parameters:** None.
- **Request JSON:** None (empty body).
- **Response JSON (EXPECTED — BACKEND NOT IMPLEMENTED):** `204 No Content` (returns `null` in `apiClient.js`) or `200 OK` `{ "ok": true }`.
- **Error Responses (Expected):** `401` already signed out; `500` server error. `AuthContext.signOut` always clears local React user state inside `finally` even if the HTTP call fails.
- **Database Mapping:** Session/cookie store (no dedicated session table in `schema.txt`).
- **Frontend Behavior:** Triggered by **Sign out** in profile menu or gate screens; clears `AuthContext` and navigates to `/` with `{ replace: true }`.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `AUTH-006` — Request Password Recovery
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/forgot-password` | Status: Category B (UI-Wired, Backend Missing) | Source: `authService.js` (`requestPasswordRecovery`) | Caller: `AuthContext.jsx` <- `PasswordRecoveryPages.jsx` | Role: Public | Auth: None
- **Purpose:** Initiates password recovery email delivery without revealing whether an email address exists in `UserAccount`.
- **Request Parameters:** Body: `email` (string, required, `<=254`, valid email).
- **Request JSON (FRONTEND-CONFIRMED FROM `authService.js`):**
```json
{
  "email": "user@example.com"
}
```
- **Response JSON (EXPECTED — BACKEND NOT IMPLEMENTED):**
```json
{
  "accepted": true
}
```
  *(Any 2xx response transitions `ForgotPasswordPage` to the generic non-enumerating confirmation screen.)*
- **Error Responses (Expected):** `400`/`422` invalid email syntax; `429` rate limited; `500` server error. Must NOT return `404` for unknown emails (enumeration prevention).
- **Database Mapping:** Look up `dbo.UserAccount` by `Uemail`. The approved schema has no recovery token persistence. Token expiry, single-use behavior, mail delivery and abuse controls require a Backend design decision. See `MISMATCH-08`.
- **Frontend Behavior:** Triggered by `/auth/forgot-password` submit. Shows `"Sending instructions..."` spinner. On 2xx -> renders `"Check your email"` generic message. On `PendingBackendError`/error -> shows honest notice without faking success.
- **Backend Implementation Status:** Backend missing. Frontend UI-wired. Production recovery requires a confirmed token and delivery design.

### `AUTH-007` — Reset Password With Token
- **Endpoint Information:** Domain: Authentication | Method: `POST` | URL: `/api/v1/auth/reset-password` | Status: Category B (UI-Wired, Backend Missing) | Source: `authService.js` (`resetPassword`) | Caller: `AuthContext.jsx` <- `PasswordRecoveryPages.jsx` | Role: Public (valid token) | Auth: Single-use expiring token
- **Purpose:** Verifies a recovery token and updates `UserAccount.Upassword` with a newly hashed password.
- **Request Parameters:** Body: `token` (string, required, non-blank), `password` (string, required, `10–128` chars, `>=1` letter and `>=1` digit).
- **Request JSON (FRONTEND-CONFIRMED FROM `authService.js`):**
```json
{
  "token": "reset-token-value",
  "password": "NewStrongPassword123"
}
```
- **Response JSON (EXPECTED — BACKEND NOT IMPLEMENTED):**
```json
{
  "updated": true
}
```
- **Error Responses (Expected):** `400` (`code: "INVALID_RESET_TOKEN"`) or `410` (`code: "EXPIRED_RESET_TOKEN"`) -> triggers `"Reset link unavailable"` screen in `ResetPasswordPage`; `422` weak password; `500` server error.
- **Database Mapping:** Update `dbo.UserAccount.Upassword` with a new password hash for the validated token subject. Token validation and session revocation require an agreed design outside the currently modeled account columns.
- **Frontend Behavior:** Triggered by `/auth/reset-password?token=...` form submit. Clears password inputs on success and displays `"Password updated"` screen; transitions to `"Reset link unavailable"` on `410` or token `400`; shows honest notice on `PendingBackendError`.
- **Backend Implementation Status:** Backend missing. Frontend UI-wired. Production reset requires confirmed token validation and session revocation.

### `AUTH-008` — Backend Health Check
- **Endpoint Information:** Domain: Authentication / System | Method: `GET` | URL: `/health` | Status: Confirmed Backend, Service-Only in Frontend | Source: `authService.js` -> `apiClient.js` (`checkHealth`) | Caller: Unit tests (`apiFoundation.test.js`); no mounted UI screen | Role: Public | Auth: None
- **Purpose:** Process liveness/health verification against the ASP.NET Core host.
- **Request Parameters:** None.
- **Request JSON:** None.
- **Response (source-confirmed route):** The standard process-health response is plain text such as `200 OK` with `Healthy`. `apiClient.checkHealth()` returns `{ ok, status, text }`. `apiFoundation.test.js` verifies the client against a mocked Fetch response.
- **Error Responses:** A non-2xx health response is returned as `{ ok: false, status, text }`. A rejected Fetch propagates rather than passing through `request()` error normalization.
- **Database Mapping:** None currently (`AddHealthChecks()` has no SQL health check registered yet).
- **Frontend Behavior:** Available as utility service; not auto-polled by UI.
- **Backend Implementation Status:** Implemented in `Program.cs:8`. Source-confirmed and Frontend utility mock-tested. A live HTTP request and browser cross-origin access were outside this audit. No SQL health check is registered.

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
- **Error Responses (Proposed):** `400`/`422` weak password; `401` unauthenticated, with wrong-current-password status to agree (the shared client treats `401` as session expiry); `403` inactive account; `500` server error.
- **Database Mapping:** Updates `dbo.UserAccount.Upassword` for session `User_ID`.
- **Frontend Behavior:** Not wired; Settings currently displays `"Self-service password updates are not available yet."`
- **Backend Implementation Status:** Proposed.

### `AUTH-010` — Update Own Profile
- **Endpoint Information:** Domain Authentication / Account | Method `PATCH` | URL `/api/v1/auth/me/profile` | Category B (UI-Wired, Backend Missing) | Source `profileService.js:updateMyProfile`, `AuthContext.jsx:saveMyProfile` and `useAccountProfile.js` | Role any authenticated `Active` account, own profile | Auth cookie session
- **Purpose:** Persists permitted self-service profile fields. Resolve the target account and subtype from the session.
- **Request Parameters:** Body is a partial object. Every role can send `name` (required text when present, ≤150), `email` (valid, ≤254) and `phone` (nullable text, ≤20). Client can send `address` (≤500). Supplier can send `address` (≤500) and `taxRegNo` (≤50). Engineer can send `specialization` (≤150) and `yearsOfExp` (whole nonnegative SQL `INT`). Worker can send `skills` (nullable text). Administrator has common fields only. A photo request uses optional `avatar` with a JPEG data URL up to 160,000 characters or `null` to clear. Frontend validation exists for it. Durable avatar storage is unresolved.
- **Request JSON (Frontend-confirmed shape):**
```json
{
  "name": "Omar Sami",
  "phone": null,
  "specialization": "Structural",
  "yearsOfExp": 10
}
```
- **Response JSON (expected, Backend missing):** `200` with a bare complete `UserAccountDto` as in Section 0.5. It must retain the same numeric `userId` and exact role. A wrapped DTO, empty response or changed identity is rejected by the current caller. If a photo operation is approved, `avatar` must come from that approved storage and be projected consistently in `AUTH-004` and `AUTH-010`.
- **Errors (expected):** `400`/`422` invalid or disallowed field, `401` no session, `403` non-Active, `409` duplicate `Uemail`, `500` server error. Refuse edits to role, account status, salary, title, department, worker assignment fields and other administrator-managed data.
- **Database Mapping:** Common fields map to `UserAccount.Uname`, `Uemail`, `Uphone_number`. Subtype fields map to `Client.Caddress`, `Supplier.Saddress`, `Supplier.Stax_reg_no`, `Engineer.ENGspecialization`, `Engineer.ENGyear_of_exp` and `Worker.Wskills`. Update permitted account and subtype fields together. No `avatar` column or attachment table exists in `schema.txt`. See `MISMATCH-15`.
- **Frontend Behavior:** API mode updates the signed-in user only after the response is validated. Preview changes live in role/user-scoped `sessionStorage`.
- **Backend Implementation Status:** Backend missing. Frontend UI-wired. Profile fields with SQL mappings are actionable once the session is implemented. Avatar handling requires a storage and serving decision.

---

## 2. Client Domain (`CLIENT-001` – `CLIENT-008`)

### `CLIENT-001` — List Work Requests
- **Endpoint Information:** Domain: Client | Method: `GET` | URL: `/api/v1/work-requests` | Status: Category B (UI-Wired, Backend Missing) | Source: `projectService.js` (`listWorkRequests`) | Caller: `ClientPage.jsx` (`ClientApiShell`) | Role: `Client` (own only), `Administrator` (all) | Auth: Cookie session
- **Purpose:** Lists work requests submitted by the authenticated client (or all work requests for Administrators).
- **Request Parameters:** Query: `clientId` (int, optional — Admin only; Backend MUST ignore/override for Clients), `status` (string, optional), `q` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapWorkRequestDto`, BACKEND NOT IMPLEMENTED):**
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
- **Endpoint Information:** Domain: Client | Method: `POST` | URL: `/api/v1/work-requests` | Status: Category B (UI-Wired, Backend Missing) | Source: `projectService.js` (`createWorkRequest`) | Caller: `ClientPage.jsx` <- `ClientDetails.jsx` | Role: `Client` (`Active`) | Auth: Cookie session
- **Purpose:** Submits a new Client construction work request (`WRstatus = 'Pending'`).
- **Request Parameters:** Body: `title` (string, required, `<=200`), `description` (string, required, non-empty), `siteAddress` (string, required, `<=500`). `Client_id` MUST be derived from session.
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `projectService.js`):**
```json
{
  "title": "Warehouse Annex Reinforcement",
  "description": "Steel roof truss strengthening and slab resurfacing.",
  "siteAddress": "10th of Ramadan, Zone B"
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapWorkRequestDto`, BACKEND NOT IMPLEMENTED):** Single `WorkRequestDto` object matching `CLIENT-001` item schema.
- **Error Responses (Expected):** `400`/`422` validation failure; `401` unauthenticated; `403` non-Client or non-Active; `500` server error.
- **Database Mapping:** Inserts into `dbo.WorkRequest` (`WRtitle`, `WRdescription`, `WRsite_address`, `WRsubmission_date=SYSDATETIME()`, `WRstatus='Pending'`, `Client_id=session.User_ID`).
- **Frontend Behavior:** Triggered by `"Submit work request"` dialog confirmation. Calls `resource.reload()` on success; shows inline `.cl-error` on error.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `CLIENT-003` — List Client Quotations
- **Endpoint Information:** Domain: Client | Method: `GET` | URL: `/api/v1/quotations` | Status: Category B (UI-Wired, Backend Missing) | Source: `projectService.js` (`listQuotations`) | Caller: `ClientPage.jsx` | Role: `Client` (own work requests), `Administrator` (all) | Auth: Cookie session
- **Purpose:** Lists formal cost quotations issued by Administrators for Client work requests.
- **Request Parameters:** Query: `workRequestId` (int, optional), `status` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`). *(Note `MISMATCH-02`: `clientId` is not sent in query; Backend MUST scope by Client session.)*
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapClientQuotationDto`, BACKEND NOT IMPLEMENTED):**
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
- **Frontend Behavior:** Loaded in `ClientApiShell`. The mapper calculates expiry and `canRespond` with a default of no accepted sibling on the API path. Preview supplies sibling context. The Backend must enforce expiry and single acceptance regardless of these UI guards.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `CLIENT-004` — Decide Client Quotation
- **Endpoint Information:** Domain: Client | Method: `POST` | URL: `/api/v1/quotations/{cqId}/decision` | Status: Category B (UI-Wired, Backend Missing) | Source: `projectService.js` (`decideQuotation`) | Caller: `ClientPage.jsx` <- `ClientDetails.jsx` | Role: `Client` (`Active`, owner of parent `WorkRequest`) | Auth: Cookie session
- **Purpose:** Records Client acceptance or rejection of a pending, unexpired quotation.
- **Request Parameters:** Path: `cqId` (int, required). Body: `decision` (`"Accepted"` | `"Rejected"`, required). *(Note `MISMATCH-10`: property name is `decision`, NOT `status`.)*
- **Request JSON (FRONTEND-CONFIRMED FROM `projectService.js`):**
```json
{
  "decision": "Accepted"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapClientQuotationDto`, BACKEND NOT IMPLEMENTED):** Updated `ClientQuotationDto` matching `CLIENT-003` item shape.
- **Error Responses (Expected):** `400`/`422` invalid decision value; `401` unauthenticated; `403` quotation belongs to another Client; `404` unknown `cqId`; `409` quotation already decided, expired (`CQvalid_until_date < today`), or another quotation for the same `Work_request_id` is already `Accepted`; `500` server error.
- **Database Mapping:** Updates `dbo.ClientQuotation.QCdecision_status`. Reads `dbo.WorkRequest` (ownership check) and sibling `dbo.ClientQuotation` rows for same `Work_request_id`. Does NOT auto-create `Project` (Admin creates `Project` via `ADM-005`).
- **Frontend Behavior:** Triggered after confirmation dialog in `ClientDetails.jsx`; reloads workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `CLIENT-005` — List Projects
- **Endpoint Information:** Domain: Client / Shared | Method: `GET` | URL: `/api/v1/projects` | Status: Category B (UI-Wired, Backend Missing) | Source: `projectService.js` (`listProjects`) | Caller: `ClientPage.jsx`, `EngineerPage.jsx`, `AdminPage.jsx` | Role: `Administrator` (all), `Client` (own accepted quote), `Engineer` (`Leader_eng_id` or task supervisor), `Worker` (assigned task's project) | Auth: Cookie session
- **Purpose:** Lists projects accessible to the authenticated user's role and ownership scope.
- **Request Parameters:** Query: `status` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`). *(Note `MISMATCH-02`: `leaderEngId` and `clientId` are omitted from HTTP query in `projectService.js`; Backend MUST filter by session identity.)*
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectDto`, BACKEND NOT IMPLEMENTED):**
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
- **Endpoint Information:** Domain: Client | Method: `PATCH` | URL: `/api/v1/work-requests/{wrId}` | Status: Category C (Required — Not Implemented) | Source: Not yet in `projectService.js` (`ClientPage.jsx` throws `PendingBackendError`) | Caller: `ClientDetails.jsx` ("Edit request") | Role: `Client` (`Active`, owner) | Auth: Cookie session
- **Purpose:** Allows a Client to edit `title`, `description`, or `siteAddress` of their own `Pending` work request before any quotation is issued.
- **Request Parameters:** Path `wrId` is a positive SQL `INT`. The proposed patch accepts `title` (≤200), `description` and `siteAddress` (≤500). Any supplied field must be valid and nonblank. Confirm partial-patch behavior with Frontend when wiring the full preview form.
- **Request JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):**
```json
{
  "title": "Updated Commercial Villa Scope",
  "description": "Updated framing specification including basement slab.",
  "siteAddress": "New Cairo, Plot 44"
}
```
- **Response JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):** Updated `WorkRequestDto` (`CLIENT-001` item shape).
- **Error Responses (Expected):** `400`/`422` validation; `401`; `403` not owner; `404` unknown `wrId`; `409` status is not `Pending` or quotation already exists for `WR_ID`; `500`.
- **Database Mapping:** Updates `dbo.WorkRequest` (`WRtitle`, `WRdescription`, `WRsite_address`); verifies `NOT EXISTS (SELECT 1 FROM dbo.ClientQuotation WHERE Work_request_id = @wrId)` and `WRstatus = 'Pending'`.
- **Frontend Behavior:** Currently works in dev preview (`clientState.js`) and shows honest `"Updating an existing work request is not available yet"` in API mode (`ClientPage.jsx`).
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

### `CLIENT-007` — Cancel Pending Work Request
- **Endpoint Information:** Domain: Client | Method: `POST` | URL: `/api/v1/work-requests/{wrId}/cancel` | Status: Category C (Required — Not Implemented) | Source: Not yet in `projectService.js` (`ClientPage.jsx` throws `PendingBackendError`) | Caller: `ClientDetails.jsx` ("Cancel request") | Role: `Client` (`Active`, owner) | Auth: Cookie session
- **Purpose:** Cancels a Client's own `Pending`, unquoted work request by setting `WRstatus = 'Cancelled'` (no hard deletion).
- **Request Parameters:** Path: `wrId` (int, required). Body: none / `{}`.
- **Request JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):** `{}`
- **Response JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):** Updated `WorkRequestDto` with `"status": "Cancelled"`.
- **Error Responses (Expected):** `401`, `403`, `404`, `409` (not `Pending` or quotation exists), `500`.
- **Database Mapping:** Set `dbo.WorkRequest.WRstatus = 'Cancelled'` for the matching owned row only while its state is `Pending` and no `dbo.ClientQuotation.Work_request_id` references it. Enforce these checks in the same transaction as the update.
- **Frontend Behavior:** Currently works in dev preview (`clientState.js`) and shows honest `PendingBackendError` in API mode (`ClientPage.jsx`).
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

### `CLIENT-008` — Get Project Detail (With Tasks, Team & Stock)
- **Endpoint Information:** Domain: Client / Shared | Method: `GET` | URL: `/api/v1/projects/{projectId}` | Status: Category C (Required — Not Implemented) | Source: Not yet in `projectService.js` | Caller: Needed by `ClientDetails.jsx` (`tasks`, `team`, `stocks` tabs) & `EngineerApiShell` (`taskContextProjects`) | Role: `Administrator`, `Client` (own), `Engineer` (`Leader_eng_id` or task supervisor) | Auth: Cookie session
- **Purpose:** Returns a single project with read-only summary data needed by Project detail drawers (main engineer name, tasks, team roster, site stock).
- **Request Parameters:** Path: `projectId` (int, required).
- **Request JSON:** None.
- **Response JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):**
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
- **Database Mapping:** `dbo.Project` provides project fields. `engineerName` projects `dbo.UserAccount.Uname` through the leader Engineer. `tasks` are scoped `ProjectTask` rows, `team` is a display projection of leader, supervisors and current `Worker.Task_ID` assignments, and `stocks` use `ProjectStock` joined to `Material`. Those collection properties are DTO projections.
- **Frontend Behavior:** Currently `ClientApiShell` defaults `tasks: []`, `team: []`, `stocks: []`; wiring this endpoint populates the detail tabs accurately in API mode.
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

---

## 3. Engineer Domain (`ENG-001` – `ENG-013`)

### `ENG-001` — Update Project (Completion Percent / Status)
- **Endpoint Information:** Domain: Engineer / Admin | Method: `PATCH` | URL: `/api/v1/projects/{projectId}` | Status: Category B (UI-Wired, Backend Missing) | Source: `projectService.js` (`updateProject`) | Caller: `EngineerPage.jsx` (`updateProjectCompletion`) <- `EngineerDetails.jsx` | Role: `Administrator` (listed patch fields, policy to confirm), Main Engineer `Leader_eng_id` (`completionPercent` on `In progress` project) | Auth: Cookie session
- **Purpose:** Updates official project completion percentage (`Pcompletion_percent`) or (for Administrators) project status / actual end date.
- **Request Parameters:** Path: `projectId` (int, required). Body: `completionPercent` (decimal `0..100`, optional), `status` (string `<=50`, optional — Admin only), `actualEndDate` (`YYYY-MM-DD`|null, optional — Admin only, `>= Pstart_date`).
- **Request JSON (FRONTEND-CONFIRMED FROM `EngineerPage.jsx`):**
```json
{
  "completionPercent": 72.5
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectDto`, BACKEND NOT IMPLEMENTED):** Updated `ProjectDto` (`CLIENT-005` item shape).
- **Error Responses (Expected):** `400`/`422` out-of-range percentage or invalid dates; `401`; `403` Task Supervisor or non-leader Engineer attempting update, or Engineer attempting Admin-only fields; `404`; `409` project is `On hold` or `Completed`; `500`.
- **Database Mapping:** Updates `dbo.Project` (`Pcompletion_percent`, `Pstatus`, `Pactual_end_date`). Checks: `CK_Project_Completion`, `CK_Project_Dates`. Ownership: `Project.Leader_eng_id = session.User_ID` for Engineers.
- **Frontend Behavior:** Triggered by `"Update completion %"` modal in `EngineerDetails.jsx`. Calls `resource.reload()` on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-002` — List Project Tasks
- **Endpoint Information:** Domain: Engineer | Method: `GET` | URL: `/api/v1/tasks` | Status: Category B (UI-Wired, Backend Missing) | Source: `taskService.js` (`listTasks`) | Caller: `EngineerPage.jsx` (`EngineerApiShell`) | Role: `Administrator`, `Engineer` (`Leader_eng_id` or `Supervisor_eng_id`), `Client` (own project read-only) | Auth: Cookie session
- **Purpose:** Lists project tasks visible to the authenticated user, including workers currently holding `Worker.Task_ID = PT_ID`.
- **Request Parameters:** Query: `projectId` (int, optional), `supervisorEngId` (int, optional), `status` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`). *(Conflict warning: see `WRK-001` / `MISMATCH-01` regarding `?workerUserId=`.)*
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectTaskDto`, BACKEND NOT IMPLEMENTED):**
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
  *(Note: `mappers.js` derives `assignedWorkers` from the `workers` argument only. `taskService.listTasks` passes none on the API path. The sample includes an intended derived `assignedWorkers` projection, but current mapping drops both inline workers and `projectSummary`. Frontend must join authorized worker/task context or update its mapper to consume the agreed projections.)*
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.ProjectTask` (PK `PT_ID`, FKs `Supervisor_eng_id -> Engineer(User_ID)`, `Project_ID -> Project(P_ID)`). Related: `dbo.Worker` (`Worker.Task_ID = ProjectTask.PT_ID`), `dbo.Project`.
- **Frontend Behavior:** Loaded in `EngineerApiShell` (`EngineerPage.jsx`); classifies `scopeRole` as `"Main engineer"` vs `"Task supervisor"`.
- **Backend Implementation Status:** Backend missing. Frontend UI-wired. Resolve `MISMATCH-01` and the task-view projection gap in `MISMATCH-05`.

### `ENG-003` — Create Project Task
- **Endpoint Information:** Domain: Engineer | Method: `POST` | URL: `/api/v1/tasks` | Status: Category B (UI-Wired, Backend Missing) | Source: `taskService.js` (`createTask`) | Caller: `EngineerPage.jsx` <- `EngineerDetails.jsx` | Role: `Administrator`, Main Engineer `Leader_eng_id` (`In progress` project) | Auth: Cookie session
- **Purpose:** Creates a new `ProjectTask` under an active project managed by the Main Engineer. *(If a worker was chosen in the form, `EngineerApiShell` follows with `ENG-005` `assignWorkerTask`.)*
- **Request Parameters:** Body: `projectId` (int, required), `name` (string, required, `<=200`), `description` (string|null, optional), `startDate` (`YYYY-MM-DD`, required), `deadlineDate` (`YYYY-MM-DD`, required, `>= startDate`), `taskStatus` (string, optional, default `"Pending"`, `<=50`), `supervisorEngId` (int, required, active `Engineer`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `taskService.js`):**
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
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapProjectTaskDto`, BACKEND NOT IMPLEMENTED):** Single `ProjectTaskDto` (`ENG-002` item shape).
- **Error Responses (Expected):** `400`/`422` invalid dates or missing fields; `401`; `403` caller is not `Project.Leader_eng_id` or `Administrator`; `404` unknown project/supervisor; `409` project is `On hold` or `Completed`; `500`.
- **Database Mapping:** Inserts `dbo.ProjectTask` (`PTname`, `PTdescription`, `PTstart_date`, `PTdeadline_date`, `PTtask_status`, `Supervisor_eng_id`, `Project_ID`). Check: `CK_ProjectTask_Dates` (`PTdeadline_date >= PTstart_date`).
- **Frontend Behavior:** The create dialog reloads the workspace on success. If a worker was chosen, the current shell sends a separate `ENG-005` request after task creation. The two calls are separate transactions. A failed assignment can leave a created task and needs an explicit retry or recovery path in the UI.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-004` — Update Task Status
- **Endpoint Information:** Domain: Engineer / Worker | Method: `PATCH` | URL: `/api/v1/tasks/{taskId}/status` | Status: Category B (UI-Wired, Backend Missing) | Source: `taskService.js` (`updateTaskStatus`) | Caller: `EngineerPage.jsx` & `WorkerPage.jsx` | Role: `Administrator`, `Leader_eng_id`, `Supervisor_eng_id`, or assigned `Worker` (**Worker: `Pending -> In progress` ONLY**) | Auth: Cookie session
- **Purpose:** Transitions a task's official `PTtask_status` (`Pending` | `In progress` | `Completed`).
- **Request Parameters:** Path: `taskId` (int, required). Body: `taskStatus` (`"Pending"` | `"In progress"` | `"Completed"`, required).
- **Request JSON (FRONTEND-CONFIRMED FROM `taskService.js`):**
```json
{
  "taskStatus": "In progress"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectTaskDto`, BACKEND NOT IMPLEMENTED):** Updated `ProjectTaskDto`.
- **Error Responses (Expected):** `400`/`422` invalid status; `401`; `403` unauthorized role OR **Worker attempting `Completed`** OR unassigned Worker; `404`; `409` parent project is `On hold`/`Completed` OR Worker starting non-`Pending` task; `500`.
- **Database Mapping:** Updates `dbo.ProjectTask.PTtask_status`. Checks `dbo.Project.Pstatus = 'In progress'` and (for Worker) `dbo.Worker.Task_ID = @taskId AND dbo.Worker.User_ID = @sessionUserId`.
- **Frontend Behavior:** Called by `"Start task"` in `WorkerDetails.jsx` and `"Save task update"` in `EngineerDetails.jsx` (see `MISMATCH-04` / `ENG-013` regarding `description`).
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-005` — Assign or Release Worker Single Task
- **Endpoint Information:** Domain: Engineer | Method: `PATCH` | URL: `/api/v1/workers/{workerUserId}/assignment` | Status: Category B (UI-Wired, Backend Missing) | Source: `taskService.js` (`assignWorkerTask`) | Caller: `EngineerPage.jsx` <- `EngineerDetails.jsx` | Role: `Administrator`, Main Engineer `Leader_eng_id` (`In progress` project) | Auth: Cookie session
- **Purpose:** Assigns an available Active Worker to a single `ProjectTask` (`Worker.Task_ID = taskId`, `Wavailability = 0`) OR releases them (`taskId: null`, `assignmentDate: null`, `Wavailability = 1`).
- **Request Parameters:** Path `workerUserId` is a positive SQL `INT`. Body `{ taskId, assignmentDate }`. Assignment sends a positive task ID and an ISO `DATE`. Frontend supplies its current local date when omitted on input. Release sends both fields as `null`.
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `taskService.js`):**
```json
{
  "taskId": 201,
  "assignmentDate": "2026-11-28"
}
```
  Release example: `{ "taskId": null, "assignmentDate": null }`.
- **Response JSON (EXPECTED — MAPPED VIA `mapUserAccountDto`, BACKEND NOT IMPLEMENTED):** Updated `UserAccountDto` (`Worker` subtype).
- **Error Responses (Expected):** `400`/`422` invalid date/ID; `401`; `403` Task Supervisor (forbidden — Main Engineer only!) or non-leader Engineer; `404` worker or task not found; `409` worker is `Inactive`/`Pending`, worker is unavailable for a new assignment, or project is `On hold`/`Completed`; `500`.
- **Database Mapping:** Update the existing `dbo.Worker` row (`Task_ID INT NULL`, `Assignment_date DATE NULL`, `Wavailability BIT NOT NULL`). For a new task require an Active, available Worker, authorized project ownership and an `In progress` project. An exact current-task retry must not transfer the Worker to another project. A release must scope authorization to the Worker’s current task. Keep `Wavailability = 0` for an Inactive Worker. The distinct termination rule is in `ADM-002`.
- **Frontend Behavior:** Triggered by `"Assign worker"` / `"Release worker"` in `EngineerDetails.jsx` and optionally after `"Create site task"`. Reloads Engineer workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-006` — List Site Inspections
- **Endpoint Information:** Domain: Engineer / Shared | Method: `GET` | URL: `/api/v1/inspections` | Status: Category B (UI-Wired, Backend Missing) | Source: `inspectionService.js` (`listInspections`) | Caller: `AdminPage.jsx`, `ClientPage.jsx`, `EngineerPage.jsx` | Role: `Administrator` (all), `Engineer` (`Cond_Engineer_ID` or `Leader_eng_id`), `Client` (own projects/work requests read-only) | Auth: Cookie session
- **Purpose:** Lists project-linked site inspections and their optional `WorkRequestSiteInspection` links.
- **Request Parameters:** Query: `projectId` (int, optional), `workRequestId` (int, optional), `condEngineerId` (int, optional), `status` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapSiteInspectionDto`, BACKEND NOT IMPLEMENTED):**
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
      "workRequestIds": [10],
      "siteAddress": "12 Nile St, Maadi"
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
- **Endpoint Information:** Domain: Engineer | Method: `PATCH` | URL: `/api/v1/inspections/{siId}` | Status: Category B (UI-Wired, Backend Missing) | Source: `inspectionService.js` (`updateInspection`) | Caller: `EngineerPage.jsx` <- `EngineerDetails.jsx` | Role: `Administrator`, assigned `Cond_Engineer_ID` (`In progress` project) | Auth: Cookie session
- **Purpose:** Records inspection notes, updated estimated cost, and marks a scheduled inspection `Completed`.
- **Request Parameters:** Path `siId` is a positive SQL `INT`. The current Engineer completion submits nullable `notes`, nonnegative `estimatedCost` (`DECIMAL(18,2)`) and `status: "Completed"`. Other administrative transitions require an agreed allow-list.
- **Request JSON (FRONTEND-CONFIRMED FROM `EngineerPage.jsx`):**
```json
{
  "estimatedCost": 4800.00,
  "notes": "Rebar spacing verified per structural drawing S-04.",
  "status": "Completed"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapSiteInspectionDto`, BACKEND NOT IMPLEMENTED):** Updated `SiteInspectionDto`.
- **Error Responses (Expected):** `400`/`422` negative cost; `401`; `403` not `Cond_Engineer_ID` or `Administrator`; `404`; `409` inspection already `Completed` or parent `Project` is `On hold`/`Completed`; `500`.
- **Database Mapping:** Updates `dbo.SiteInspection` (`SInotes`, `SIestimated_cost`, `SIstatus`). Validates `dbo.Project.Pstatus = 'In progress'`.
- **Frontend Behavior:** Triggered by `"Complete site inspection"` modal confirmation; reloads Engineer workspace.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-008` — List Project Stock
- **Endpoint Information:** Domain: Engineer | Method: `GET` | URL: `/api/v1/inventory/project-stock` | Status: Category B (UI-Wired, Backend Missing) | Source: `inventoryService.js` (`listProjectStock`) | Caller: `EngineerPage.jsx` | Role: `Administrator`, Main Engineer `Leader_eng_id`, `Client` (own project read-only) | Auth: Cookie session
- **Purpose:** Lists material balances allocated to and consumed by projects (`remainingQuantity = allocatedQuantity - consumedQuantity`).
- **Request Parameters:** Query: `projectId` (int, optional), `materialCode` (string `<=50`, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectStockDto`, BACKEND NOT IMPLEMENTED):**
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
- **Endpoint Information:** Domain: Engineer | Method: `PATCH` | URL: `/api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | Status: Category B (UI-Wired, Backend Missing) | Source: `inventoryService.js` (`logProjectStockConsumption`) | Caller: `EngineerPage.jsx` <- `EngineerDetails.jsx` | Role: Main Engineer `Leader_eng_id` (`In progress` project), `Administrator` | Auth: Cookie session
- **Purpose:** Updates `ProjectStock.Consumed_Quantity` after site material usage.
- **Request Parameters:** Path `projectId` is a positive `INT`. `materialCode` is URL-encoded. Current body requires cumulative `consumedQuantity` (`DECIMAL(18,3)`, `0` through current `Allocated_Quantity`). A form delta is converted using current stock before sending. The API receives neither delta nor a concurrency token.
- **Request JSON (FRONTEND-CONFIRMED FROM `inventoryService.js`):**
```json
{
  "consumedQuantity": 21.000
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectStockDto`, BACKEND NOT IMPLEMENTED):** Updated `ProjectStockDto`.
- **Error Responses (Expected):** `400`/`422` negative or `consumedQuantity > Allocated_Quantity`; `401`; `403` not `Leader_eng_id` or `Administrator`; `404` stock row not allocated; `409` project is `On hold`/`Completed` or concurrency conflict; `500`.
- **Database Mapping:** Updates `dbo.ProjectStock.Consumed_Quantity` where `Project_ID = @projectId AND Material_code = @materialCode`. Enforces `0 <= Consumed_Quantity <= Allocated_Quantity` and `dbo.Project.Pstatus = 'In progress'`.
- **Frontend Behavior:** Triggered by `"Log material consumption"` modal; reloads Engineer workspace.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend (confirm cumulative vs delta concurrency handling).

### `ENG-010` — List Project Material Requests (PMRs)
- **Endpoint Information:** Domain: Engineer | Method: `GET` | URL: `/api/v1/project-material-requests` | Status: Category B (UI-Wired, Backend Missing) | Source: `inventoryService.js` (`listProjectMaterialRequests`) | Caller: `EngineerPage.jsx` | Role: `Administrator`, Main Engineer `Leader_eng_id` | Auth: Cookie session
- **Purpose:** Lists scoped PMR headers and their requested material quantities. The PMR lifecycle is independent of internal transfers. See `ADM-017` for status changes.
- **Request Parameters:** Query: `projectId` (int, optional), `status` (string, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapProjectMaterialRequestDto`, BACKEND NOT IMPLEMENTED):**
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
- **Database Mapping:** `dbo.ProjectMaterialRequest` (`PMR_ID` PK, `Project_ID` FK) and `dbo.ProjectMaterialRequestsMaterial` (composite PK `(Project_material_request_id, Material_code)` with FKs to `ProjectMaterialRequest.PMR_ID` and `Material.MAT_code`). `Quantity DECIMAL(18,3) NOT NULL` is positive. `PMRneeded_by_date >= PMRdate`. No transfer FK exists.
- **Frontend Behavior:** Loaded in `EngineerApiShell`; displayed in Materials & Stock view and details drawer.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-011` — Create Project Material Request (PMR)
- **Endpoint Information:** Domain: Engineer | Method: `POST` | URL: `/api/v1/project-material-requests` | Status: Category B (UI-Wired, Backend Missing) | Source: `inventoryService.js` (`createProjectMaterialRequest`) | Caller: `EngineerPage.jsx` <- `EngineerDetails.jsx` | Role: Main Engineer `Leader_eng_id` (`In progress` project) | Auth: Cookie session
- **Purpose:** Submits a multi-line project material request for Administrator fulfillment.
- **Request Parameters:** Body: `projectId` (int, required), `priority` (string `<=30`, required, e.g. `"Normal"`|`"High"`|`"Urgent"`), `date` (`YYYY-MM-DD`, required), `neededByDate` (`YYYY-MM-DD`, required, `>= date`), `notes` (string|null, optional), `items` (non-empty array of unique `{ materialCode: string(<=50), quantity: decimal(>0) }`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `inventoryService.js`):**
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
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapProjectMaterialRequestDto`, BACKEND NOT IMPLEMENTED):** Single `ProjectMaterialRequestDto` (`ENG-010` item shape, `status: "Pending"`).
- **Error Responses (Expected):** `400`/`422` duplicate material code, `quantity <= 0`, `neededByDate < date`, unknown material code; `401`; `403` not `Leader_eng_id`; `409` project `On hold`/`Completed`; `500`.
- **Database Mapping:** Atomically insert `dbo.ProjectMaterialRequest` with `PMRstatus = 'Pending'` and its `dbo.ProjectMaterialRequestsMaterial` rows. The operation records requested quantities and does not move stock.
- **Frontend Behavior:** Triggered by `"Submit project material request"` confirmation modal; reloads Engineer workspace.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ENG-012` — List Material Transfers
- **Endpoint Information:** Domain: Engineer / Admin | Method: `GET` | URL: `/api/v1/material-transfers` | Status: Category B (UI-Wired, Backend Missing) | Source: `inventoryService.js` (`listMaterialTransfers`) | Caller: `EngineerPage.jsx` | Role: `Administrator` (all), Main Engineer `Leader_eng_id` (transfers where `Source_project` or `Destination_project` is an assigned project) | Auth: Cookie session
- **Purpose:** Lists internal Warehouse → Project, Project → Warehouse and Project → Project transfers with material lines and validated routing details. See [internal material transfer routing](#internal-material-transfer-routing). Supplier procurement uses separate contracts.
- **Request Parameters:** Query: `projectId` (int, optional), `warehouseId` (int, optional), `status` (string, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapMaterialTransferDto`, BACKEND NOT IMPLEMENTED):**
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

#### Internal material transfer routing

| Approved business direction | `TransferringDetails.Source_project` / `sourceProjectId` | `TransferringDetails.Destination_project` / `destinationProjectId` | `TransferringDetails.Involved_warehouse_id` / `involvedWarehouseId` |
|---|---|---|---|
| Warehouse → Project | `NULL` | Destination `Project.P_ID` | Source `Warehouse.WAR_ID` |
| Project → Warehouse | Source `Project.P_ID` | `NULL` | Destination `Warehouse.WAR_ID` |
| Project → Project | Source `Project.P_ID` | Different destination `Project.P_ID` | `NULL` |

All three route columns are nullable SQL `INT` FKs. Exactly one approved combination is required at service level. Reject a warehouse-only row, an all-null route, both projects with a warehouse, and an identical source and destination project. Warehouse-to-warehouse movement and supplier receipts, including supplier-to-warehouse deliveries, are excluded. Supplier procurement, purchases and external acquisitions use their own workflow. There is only one involved warehouse in a warehouse-related transfer.

`MaterialTransfer.MTtype` is `NVARCHAR(50) NOT NULL` with no SQL enum or `CHECK`. `validateMaterialTransferInput` accepts nonblank text up to 50 characters and only checks loose routing. The seeded, display and tested Warehouse → Project literal is `Warehouse to Project`. `Project to Project` appears in an invalid same-project test and does not establish an approved value. No confirmed literal was found for Project → Warehouse. The direction labels in the table are business descriptions. **Requires Owner Clarification** on the authoritative set of persisted/API type strings. Validate the agreed value against the corresponding route on both create and status changes.

The `TransferringDetails.Material_transfer_ID` PK/FK allows at most one details row per header. The service creates that row with the header in the same transaction. `TransferredMaterials` uses `(Material_transfer_ID, Material_code)` as its PK and `Quantity DECIMAL(18,3) NOT NULL CHECK (Quantity > 0)`. Validate nonempty unique lines, material existence and available source stock at the agreed debit point. See `ADM-010`, `ADM-011` and `MISMATCH-12`.

### `ENG-013` — Update Task Status & Description
- **Endpoint Information:** Domain: Engineer | Method: `PATCH` | URL: `/api/v1/tasks/{taskId}` | Status: Category C (Required — Not Implemented) | Source: Not yet in `taskService.js` (needed by `EngineerDetails.jsx`) | Role: `Administrator`, `Leader_eng_id`, `Supervisor_eng_id` (`In progress` project) | Auth: Cookie session
- **Purpose:** Updates a task's status and/or description in one request so `EngineerDetails.jsx` does not silently drop description edits (`MISMATCH-04`).
- **Request Parameters:** Path: `taskId` (int, required). Body: `taskStatus` (optional, `"Pending"`|`"In progress"`|`"Completed"`), `description` (string|null, optional).
- **Request JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):**
```json
{
  "taskStatus": "In progress",
  "description": "Updated column formwork inspection notes."
}
```
- **Response JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):** Updated `ProjectTaskDto`.
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `404`, `409` (project `On hold`/`Completed`), `500`.
- **Database Mapping:** Updates `dbo.ProjectTask` (`PTtask_status`, `PTdescription`).
- **Frontend Behavior:** Form already collects both fields in `EngineerDetails.jsx`; `EngineerApiShell` currently only calls `ENG-004`.
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

---

## 4. Worker Domain (`WRK-001` – `WRK-002`)

### `WRK-001` — Get Worker Single Assignment Composite (Overload Warning)
- **Endpoint Information:** Domain: Worker | Method: `GET` | URL: `/api/v1/tasks?workerUserId={workerUserId}` | Status: Category B (UI-Wired, Backend Missing — **`MISMATCH-01` Overload**) | Source: `taskService.js` (`getWorkerAssignment`) | Caller: `WorkerPage.jsx` (`WorkerApiShell`) | Role: `Worker` (`Active`, own session only) | Auth: Cookie session
- **Purpose:** Fetches the Worker's single nullable `Worker.Task_ID` assignment along with parent Project context, Task Supervisor, and Project Main Engineer.
- **Request Parameters:** Existing `workerUserId` query hint is a positive SQL `INT`. Derive the Worker from the Active session. Never expose another Worker’s assignment based on this parameter.
- **Request JSON:** None.
- **Response JSON (EXPECTED BY `WorkerApiShell` `WorkerPage.jsx`, BACKEND NOT IMPLEMENTED):**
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
  *(When `Worker.Task_ID IS NULL`: `assignedTask`, `project`, `supervisor`, `mainEngineer` are `null`, and `isReadOnly` is `true`. `displayRef` and `isReadOnly` are computed fields. IDs in the composite are JSON numbers. Return minimal authorized identity fields for both Engineer contacts.)*
- **Error Responses (Expected):** `401`, `403`, `404`, `500`.
- **Database Mapping:** Main: `dbo.Worker` (PK `User_ID`, single nullable FK `Task_ID -> ProjectTask(PT_ID)`). Related: `dbo.UserAccount`, `dbo.ProjectTask`, `dbo.Project`, `dbo.Engineer`. No `WorkerTask` junction table exists.
- **Frontend Behavior:** `WorkerApiShell` consumes the composite directly without a mapper. It uses the assigned task, project, availability context, the computed `isReadOnly` flag and the assigned Engineer contacts. Section 4 keeps the current shape until the proposed dedicated route is approved.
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
- **Endpoint Information:** Domain: Supplier / Admin | Method: `GET` | URL: `/api/v1/company-material-requests` | Status: Category B (UI-Wired, Backend Missing) | Source: `procurementService.js` (`listCompanyMaterialRequests`) | Caller: `SupplierPage.jsx`, `AdminPage.jsx` | Role: `Administrator`, `Supplier` (`Active`) | Auth: Cookie session
- **Purpose:** Lists company procurement requests and their target-unit-price material lines (`Target_unit_price` ONLY — NO requested quantities).
- **Request Parameters:** Query: `status` (string, optional), `warehouseId` (int, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapCompanyMaterialRequestDto`, BACKEND NOT IMPLEMENTED):**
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
- **Endpoint Information:** Domain: Supplier / Admin | Method: `GET` | URL: `/api/v1/supplier-offers` | Status: Category B (UI-Wired, Backend Missing) | Source: `procurementService.js` (`listSupplierOffers`) | Caller: `SupplierPage.jsx` | Role: `Administrator` (all), `Supplier` (own `Supplier_id == session.User_ID` only) | Auth: Cookie session
- **Purpose:** Lists supplier offers and their multi-line offered quantities and unit prices.
- **Request Parameters:** Query: `companyMaterialRequestId` (int, optional), `supplierId` (int, optional — Backend MUST override with session ID for Suppliers), `status` (string, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapSupplierOfferDto`, BACKEND NOT IMPLEMENTED):**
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
  *(Frontend computes `validUntilDate = submissionDate + validityDays`, `isExpired`, `lineTotal`, and `totalAmount` in `mappers.js`.)*
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.SupplierOffer` (PK `SO_ID`, FKs `Supplier_id -> Supplier(User_ID)`, `Company_material_request_id -> CompanyMaterialRequest(CMR_ID)`). Related: `dbo.OfferContainsMaterial` (composite PK `Supplier_offer_id, Material_code`, `Qty > 0`, `Unit_Price >= 0`). Check: `SOvalidity_days >= 0`.
- **Frontend Behavior:** Loaded in `SupplierApiShell`; isolates Supplier offers strictly to the signed-in Supplier.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `SUP-003` — Submit Supplier Offer
- **Endpoint Information:** Domain: Supplier | Method: `POST` | URL: `/api/v1/supplier-offers` | Status: Category B (UI-Wired, Backend Missing) | Source: `procurementService.js` (`createSupplierOffer`) | Caller: `SupplierPage.jsx` <- `SupplierDetails.jsx` | Role: `Supplier` (`Active`) | Auth: Cookie session
- **Purpose:** Submits a new multi-line supplier offer against an Open `CompanyMaterialRequest` before its closing date.
- **Request Parameters:** Body: `supplierId` (int — sent by current frontend validator; **Backend MUST derive `Supplier_id` from session** per `MISMATCH-03`), `companyMaterialRequestId` (int, required), `validityDays` (int `>=0`, required), `items` (non-empty array of unique `{ materialCode: string(<=50), qty: decimal(>0), unitPrice: decimal(>=0) }`).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `procurementService.js`):**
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
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapSupplierOfferDto`, BACKEND NOT IMPLEMENTED):** Single `SupplierOfferDto` (`SUP-002` item shape, `status: "Submitted"`).
- **Error Responses (Expected):** `400`/`422` duplicate material code, non-positive `qty`, negative `unitPrice`, material not on parent CMR; `401`; `403` non-Supplier or non-Active; `404` unknown CMR; `409` CMR closed or past `CMRclosing_date`; `500`.
- **Database Mapping:** Atomic insert into `dbo.SupplierOffer` (`SOsubmission_date=SYSDATETIME()`, `SOstatus='Submitted'`, `SOvalidity_days`, `Supplier_id=session.User_ID`, `Company_material_request_id`) + `dbo.OfferContainsMaterial`.
- **Frontend Behavior:** Triggered by `"Submit supplier offer"` confirmation dialog in `SupplierDetails.jsx`; reloads workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `SUP-004` — List Supplier Payments
- **Endpoint Information:** Domain: Supplier / Admin | Method: `GET` | URL: `/api/v1/payments` | Status: Category B (UI-Wired, Backend Missing) | Source: `paymentService.js` (`listPayments`) | Caller: `SupplierPage.jsx`, `AdminPage.jsx` | Role: `Administrator` (all), `Supplier` (payments linked to own `SupplierOffer`s, read-only) | Auth: Cookie session
- **Purpose:** Lists supplier payment records and their optional 0..1 `PaymentProject` linkage.
- **Request Parameters:** Query: `supplierOfferId` (int, optional), `projectId` (int, optional), `status` (string, optional). *(Note `MISMATCH-02`: `supplierId` is omitted from HTTP query in `paymentService.js`; Backend MUST scope by Supplier session.)*
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapPaymentDto`, BACKEND NOT IMPLEMENTED):**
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
- **Database Mapping:** `dbo.Payment` uses `PAY_ref NVARCHAR(100)` as PK and `Supplier_offer_id INT NOT NULL` as FK to `SupplierOffer.SO_ID`. `Admin_id INT NOT NULL` is the verifying Administrator FK to `Administrator.User_ID`. `Verification_date DATETIME2(0) NULL` records verification time. `projectId` is an optional `dbo.PaymentProject.Project_ID` projection via its PK/FK `PAY_ref`, yielding 0..1 linked project per payment. Scope Suppliers by `SupplierOffer.Supplier_id = session.User_ID`. See `ADM-014` for the pre-verification conflict.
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
- **Endpoint Information:** Domain: Administrator / Shared Lookup | Method: `GET` | URL: `/api/v1/accounts` | Status: Category B (UI-Wired, Backend Missing) | Source: `accountService.js` (`listAccounts`) | Caller: `AdminPage.jsx`, `EngineerPage.jsx` (`role=Worker&status=Active`, `role=Engineer&status=Active`), `SupplierPage.jsx` (`role=Administrator&status=Active`) | Role: `Administrator` (full directory); scoped non-sensitive lookups for `Engineer` and `Supplier` | Auth: Cookie session
- **Purpose:** Lists the accounts allowed by the caller's role. Administrators have the directory scope. Engineer and Supplier API shells consume restricted lookup projections.
- **Request Parameters:** Query: `role` (`"Administrator"|"Engineer"|"Client"|"Supplier"|"Worker"`, optional), `status` (`"Active"|"Inactive"|"Pending"`, optional), `q` (string, optional), `page` (int, default `1`), `pageSize` (int, default `20`).
- **Request JSON:** None.
- **Response JSON (expected, Backend missing):** `Page<UserAccountDto>` for the authorized Admin directory. For Engineer Worker/Engineer lookups and Supplier Administrator lookups, return only necessary identity and subtype fields. Omit passwords, salaries and other unnecessary private fields. Mappers default missing compensation to zero for display purposes. This default does not authorize disclosure or represent a stored salary.
- **Error Responses (Expected):** `401`, `403` (unauthorized role filter by non-Admin), `500`.
- **Database Mapping:** `dbo.UserAccount` left-joined with `dbo.Administrator`, `dbo.Engineer`, `dbo.Client`, `dbo.Supplier`, `dbo.Worker` on `User_ID`.
- **Frontend Behavior:** Loaded in `AdminApiShell`, `EngineerApiShell` (crew & supervisor dropdowns), and `SupplierApiShell` (admin contacts).
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `ADM-002` — Update Account Status (Activate / Deactivate)
- **Endpoint Information:** Domain: Administrator | Method: `PATCH` | URL: `/api/v1/accounts/{userId}/status` | Status: Category B (Service-Only, Backend Missing) | Source: `accountService.js` (`updateAccountStatus`) | Caller: Tested in `apiFoundation.test.js`; preview UI in `AdminPage` (`Modules.jsx`, `Details.jsx`) awaiting `AdminApiShell` wiring | Role: `Administrator` (People / Management) | Auth: Cookie session
- **Purpose:** Transitions `UserAccount.Uacc_status` between `Pending`, `Active`, and `Inactive` (employee termination = deactivation, never hard delete).
- **Request Parameters:** Path `userId` is a positive SQL `INT`. Body `{ "status": "Active" | "Inactive" | "Pending" }` describes the existing service validator. Admin preview exposes activation and deactivation only. Confirm allowed transitions, especially any operation that sets an existing account back to `Pending`. A review-card status such as `Approved` or `Rejected` is separate from `Uacc_status`.
- **Request JSON (FRONTEND-CONFIRMED FROM `accountService.js`):**
```json
{
  "status": "Active"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapUserAccountDto`, BACKEND NOT IMPLEMENTED):** Updated `UserAccountDto`.
- **Error Responses (Expected):** `400`/`422` invalid status; `401`; `403` non-Admin or Finance-only Admin; `404` unknown `userId`; `409` self-deactivation conflict (if restricted by policy); `500`.
- **Database Mapping:** `dbo.UserAccount.Uacc_status` is `NVARCHAR(30) NOT NULL DEFAULT N'Pending'` with no SQL status `CHECK`. Backend validation permits exactly `Active`, `Inactive` or `Pending`. For Worker termination, in one transaction set `UserAccount.Uacc_status = 'Inactive'`, `Worker.Task_ID = NULL`, `Worker.Assignment_date = NULL` and `Worker.Wavailability = 0`. Preserve `UserAccount`, `Worker`, the existing Worker `User_ID` and every record containing or referencing it. This operation clears only current assignment fields and availability. It creates no assignment-history feature.
- **Frontend Behavior:** Request serialization and schema-preview behavior exist in `accountService.updateAccountStatus` and `schemaDemoStore.setAccountStatus`. `operations.applyAction` supports the preview People/Management activation and deactivation controls. `AdminApiShell` does not wire this mutation.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-003` — Decide Work Request
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/work-requests/{wrId}/decision` | Status: Category B (Service-Only, Backend Missing) | Source: `projectService.js` (`decideWorkRequest`) | Caller: Tested in `apiFoundation.test.js`; preview UI in `AdminPage` `Details.jsx` | Role: `Administrator` (Operations) | Auth: Cookie session
- **Purpose:** Approves or rejects a Client's submitted work request.
- **Request Parameters:** Path: `wrId` (int, required). Body: `status` (`"Approved"` | `"Rejected"`, required). *(Note `MISMATCH-10`: property key is `status`.)*
- **Request JSON (FRONTEND-CONFIRMED FROM `projectService.js`):**
```json
{
  "status": "Approved"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapWorkRequestDto`, BACKEND NOT IMPLEMENTED):** Updated `WorkRequestDto`.
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `404`, `409` (already decided or cancelled), `500`.
- **Database Mapping:** Updates `dbo.WorkRequest.WRstatus`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-004` — Create Client Quotation
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/quotations` | Status: Category B (Service-Only, Backend Missing) | Source: `projectService.js` (`createQuotation`) | Caller: Tested in `apiFoundation.test.js` | Role: `Administrator` (Operations) | Auth: Cookie session
- **Purpose:** Issues a formal `ClientQuotation` (`QCdecision_status = 'Pending'`) for a `WorkRequest`. The prior handoff requires an approved request. The shared validator and schema demo creation path do not enforce that condition. Confirm issuance prerequisites before freezing this Backend contract.
- **Request Parameters:** Body: `workRequestId` (int, required), `issueDate` (`YYYY-MM-DD`, required), `validUntilDate` (`YYYY-MM-DD`, required, `>= issueDate`), `proposedTotalAmount` (decimal `>=0`, required), `summary` (string|null, optional). `Admin_id` derived from session.
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `projectService.js`):**
```json
{
  "workRequestId": 10,
  "issueDate": "2026-11-27",
  "validUntilDate": "2026-12-27",
  "proposedTotalAmount": 250000.00,
  "summary": "Boundary wall structural and finishing scope."
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapClientQuotationDto`, BACKEND NOT IMPLEMENTED):** Single `ClientQuotationDto` (`CLIENT-003` item shape).
- **Error Responses (Expected):** `400`/`422` `validUntilDate < issueDate` or negative amount; `401`; `403`; `404` unknown `workRequestId`; `409` work request rejected/cancelled or already has accepted quote; `500`.
- **Database Mapping:** Inserts `dbo.ClientQuotation` (`CQissue_date`, `CQvalid_until_date`, `CQproposed_total_amount`, `QCsummary`, `QCdecision_status='Pending'`, `Admin_id=session.User_ID`, `Work_request_id`). Checks: `CK_ClientQuotation_Amount`, `CK_ClientQuotation_Validity`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-005` — Create Project From Accepted Quotation
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/projects` | Status: Category B (Service-Only, Backend Missing) | Source: `projectService.js` (`createProject`) | Caller: Tested in `apiFoundation.test.js`; preview UI in `AdminPage` `Details.jsx` | Role: `Administrator` (Projects) | Auth: Cookie session
- **Purpose:** Initiates a new `Project` from an unused `Accepted` `ClientQuotation` and assigns a Main Engineer (`Leader_eng_id`).
- **Request Parameters:** Body: `clientQuotationId` (int, required), `name` (string `<=200`, required), `location` (string `<=500`, required), `approvedBudget` (decimal `>=0`, required), `status` (string `<=50`, default `"Planning"`), `completionPercent` (decimal `0..100`, default `0`), `startDate` (`YYYY-MM-DD`, required), `targetDate` (`YYYY-MM-DD`, required, `>= startDate`), `actualEndDate` (`YYYY-MM-DD`|null, optional, `>= startDate`), `leaderEngId` (int, required, Active `Engineer`), `assignmentDate` (`YYYY-MM-DD`, required).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `projectService.js`):**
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
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapProjectDto`, BACKEND NOT IMPLEMENTED):** Single `ProjectDto` (`CLIENT-005` item shape).
- **Error Responses (Expected):** `400`/`422` constraint violation; `401`; `403`; `404` unknown quotation or engineer; `409` quotation not `Accepted` or already linked to a project, or engineer is not `Active`; `500`.
- **Database Mapping:** Inserts `dbo.Project` (FKs `Leader_eng_id -> Engineer(User_ID)`, `Client_quotation_id -> ClientQuotation(CQ_ID)`). Checks: `CK_Project_Budget`, `CK_Project_Completion`, `CK_Project_Dates`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-006` — Create / Schedule Site Inspection
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/inspections` | Status: Category B (Service-Only, Backend Missing) | Source: `inspectionService.js` (`createInspection`) | Caller: Domain service | Role: `Administrator` (Operations) | Auth: Cookie session
- **Purpose:** Schedules a `SiteInspection` on an existing `Project` (`P_ID NOT NULL`) with an assigned conducting `Engineer`, optionally linking `WorkRequestSiteInspection` rows.
- **Request Parameters:** Body: `projectId` (int, **required** — `P_ID` is `NOT NULL`!), `condEngineerId` (int, required, Active `Engineer`), `assignmentDate` (`YYYY-MM-DD`, required), `date` (ISO date/datetime, required), `description` (string, required), `notes` (string|null, optional), `estimatedCost` (decimal `>=0`, required), `status` (string `<=50`, default `"Scheduled"`), `workRequestIds` (int[], optional, unique positive IDs).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `inspectionService.js`):**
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
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapSiteInspectionDto`, BACKEND NOT IMPLEMENTED):** Single `SiteInspectionDto` (`ENG-006` item shape).
- **Error Responses (Expected):** `400`/`422` missing `projectId` or negative cost; `401`; `403`; `404` unknown project/engineer/workRequest; `500`.
- **Database Mapping:** Atomic insert into `dbo.SiteInspection` + optional rows in `dbo.WorkRequestSiteInspection` (`SI_ID`, `WR_ID`).
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-007` — List Warehouses
- **Endpoint Information:** Domain: Administrator / Shared | Method: `GET` | URL: `/api/v1/warehouses` | Status: Category B (UI-Wired, Backend Missing) | Source: `inventoryService.js` (`listWarehouses`) | Caller: `AdminPage.jsx`, `SupplierPage.jsx` | Role: `Administrator`, `Supplier` (current callers); alternate Engineer access requires confirmation | Auth: Cookie session
- **Purpose:** Lists all WASLA warehouses.
- **Request Parameters:** None.
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapWarehouseDto`, BACKEND NOT IMPLEMENTED):**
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
- **Endpoint Information:** Domain: Administrator / Shared | Method: `GET` | URL: `/api/v1/materials` | Status: Category B (UI-Wired, Backend Missing) | Source: `inventoryService.js` (`listMaterials`) | Caller: `AdminPage.jsx`, `EngineerPage.jsx`, `SupplierPage.jsx` | Role: `Administrator`, `Engineer`, `Supplier` | Auth: Cookie session
- **Purpose:** Lists the master construction materials catalog (`MAT_code`, `MATname`, `MATunit_of_measure`).
- **Request Parameters:** Current service sends no query parameters.
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapMaterialDto`, BACKEND NOT IMPLEMENTED):**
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
- **Endpoint Information:** Domain: Administrator | Method: `GET` | URL: `/api/v1/inventory/warehouse-stock` | Status: Category B (Service-Only, Backend Missing) | Source: `inventoryService.js` (`listWarehouseStock`) | Caller: Tested in `apiFoundation.test.js`; preview UI in `AdminPage` `Modules.jsx` | Role: `Administrator` (Inventory) | Auth: Cookie session
- **Purpose:** Lists available material quantities per warehouse (`Available_Quantity` only — no reservation column).
- **Request Parameters:** Query: `warehouseId` (int, optional), `materialCode` (string `<=50`, optional).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapWarehouseStockDto`, BACKEND NOT IMPLEMENTED):**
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
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/material-transfers` | Status: Category B (Service-Only, Backend Missing) | Source: `inventoryService.js` (`createMaterialTransfer`) | Caller: Domain service | Role: `Administrator` (Inventory) | Auth: Cookie session
- **Purpose:** Creates a Pending internal transfer header, one route details row, and nonempty material lines. The approved three directions are specified in [internal material transfer routing](#internal-material-transfer-routing).
- **Request Parameters:** Body uses `type` (nonblank, ≤50), `adminId` (positive integer sent by the Frontend validator), `sourceProjectId`, `destinationProjectId`, `involvedWarehouseId`, and `items`. Derive the transfer administrator from the session. Require exactly one approved routing combination and one or more unique material codes, each ≤50 characters, with positive `quantity DECIMAL(18,3)`. Validate existence of every ID, distinct projects for project-to-project, and agreement between `type` and direction once type literals are confirmed.
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `inventoryService.js`):**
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
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapMaterialTransferDto`, BACKEND NOT IMPLEMENTED):** Single `MaterialTransferDto` (`ENG-012` item shape).
- **Error Responses (Expected):** `400`/`422` invalid source/destination or duplicate line; `401`; `403`; `404` unknown project/warehouse/material; `409` insufficient source balance; `500`.
- **Database Mapping:** Atomically insert `MaterialTransfer` (`MTdate`, `MTstatus = 'Pending'`, `MTtype`, `Admin_id`), one `TransferringDetails` row keyed by `Material_transfer_ID` and one or more `TransferredMaterials` rows with composite PK `(Material_transfer_ID, Material_code)`. Source/destination fields are flat in requests and nested under `details` in responses.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-011` — Advance Material Transfer Status
- **Endpoint Information:** Domain: Administrator | Method: `PATCH` | URL: `/api/v1/material-transfers/{mtId}/status` | Status: Category B (Service-Only, Backend Missing) | Source: `inventoryService.js` (`updateMaterialTransferStatus`) | Caller: Tested in `apiFoundation.test.js`; preview UI in `AdminPage` `Details.jsx` | Role: `Administrator` (Inventory) | Auth: Cookie session
- **Purpose:** Advances internal transfer status. The Admin preview uses `Pending → Approved → Dispatched → Received` and `Pending → Rejected`. This is the Frontend transition model. Stock posting timing requires agreement.
- **Request Parameters:** Path: `mtId` (int, required). Body: `status` (`"Approved"|"Dispatched"|"Received"|"Rejected"`, required).
- **Request JSON (FRONTEND-CONFIRMED FROM `inventoryService.js`):**
```json
{
  "status": "Dispatched"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapMaterialTransferDto`, BACKEND NOT IMPLEMENTED):** Updated `MaterialTransferDto`.
- **Error Responses (expected):** `400`/`422` invalid status value, `401`, `403`, `404`, `409` for invalid stage order or insufficient source balance when debiting, and `500`. Use the current transfer state to prevent duplicate debit or credit on retries.
- **Database Mapping:** Update `MaterialTransfer.MTstatus` and apply the agreed stock posting for that transition transactionally. Warehouse stock uses `WarehouseMaterial.Available_Quantity`. Project stock movement adjusts `ProjectStock.Allocated_Quantity` and leaves `Consumed_Quantity` intact. Validate `Available_Quantity >= 0` and `Allocated_Quantity >= Consumed_Quantity` as service invariants. The SQL ProjectStock checks enforce nonnegative values individually. Use `TransferringDetails` for routing and `TransferredMaterials` for quantity. No reservation column exists.
- **Frontend Behavior:** Admin `operations.applyAction` checks source at approval, debits on dispatch and credits on receipt. `schemaDemoStore.updateMaterialTransferStatus` debits and credits on receipt and does not enforce the same stage order. Service-only HTTP code sends `{ status }`. **Requires Owner Clarification** on stock posting timing and agreement on transactional and retry behavior before integration.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-012` — Create Company Material Request (CMR)
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/company-material-requests` | Status: Category B (Service-Only, Backend Missing) | Source: `procurementService.js` (`createCompanyMaterialRequest`) | Caller: Domain service | Role: `Administrator` (Procurement) | Auth: Cookie session
- **Purpose:** Opens a new procurement CMR for a warehouse with target unit prices only (`Target_unit_price >= 0`; NO quantity field).
- **Request Parameters:** Body: `warehouseId` (int, required), `adminId` (int — **derive from session**), `issueDate` (`YYYY-MM-DD`, required), `closingDate` (`YYYY-MM-DD`|null, optional, `>= issueDate`), `items` (non-empty array of unique `{ materialCode, targetUnitPrice (>=0) }`). Rejects `qty`/`quantity`/`requestedQty` on lines!
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `procurementService.js`):**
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
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapCompanyMaterialRequestDto`, BACKEND NOT IMPLEMENTED):** Single `CompanyMaterialRequestDto` (`SUP-001` item shape, `status: "Open"`).
- **Error Responses (Expected):** `400`/`422` invalid dates, negative price, duplicate code; `401`; `403`; `404` unknown warehouse/material; `500`.
- **Database Mapping:** Atomic insert into `dbo.CompanyMaterialRequest` (`CMR_status='Open'`) + `dbo.CompanyRequestContainsMaterial`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-013` — Decide Supplier Offer
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/supplier-offers/{soId}/decision` | Status: Category B (Service-Only, Backend Missing) | Source: `procurementService.js` (`decideSupplierOffer`) | Caller: Preview UI in `AdminPage` `Details.jsx` | Role: `Administrator` (Procurement) | Auth: Cookie session
- **Purpose:** Accepts or rejects a `SupplierOffer`. The Admin preview validates offer scope and expiry on selection. Apply authorization and transition checks on the server.
- **Request Parameters:** Path: `soId` (int, required). Body: `status` (`"Accepted"` | `"Rejected"`, required). *(Note `MISMATCH-10`: property key is `status`.)*
- **Request JSON (FRONTEND-CONFIRMED FROM `procurementService.js`):**
```json
{
  "status": "Accepted"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapSupplierOfferDto`, BACKEND NOT IMPLEMENTED):** Updated `SupplierOfferDto`.
- **Error Responses (Expected):** `400`/`422`, `401`, `403` (Suppliers strictly forbidden), `404`, `409` (offer expired past `SOsubmission_date + SOvalidity_days` or already decided), `500`.
- **Database Mapping:** Update `dbo.SupplierOffer.SOstatus`. The preview selects an unexpired offer and leaves other offer statuses intact. Whether selection closes the parent CMR or constrains the number of winning offers requires owner approval. No automatic transfer or supplier-delivery posting is implied.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-014` — Record Supplier Payment
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/payments` | Status: Category B (Service-Only, Backend Missing) | Source: `paymentService.js` (`createPayment`) | Caller: Domain service | Role: `Administrator` (Finance) | Auth: Cookie session
- **Purpose:** Existing Frontend contract to record a supplier payment. The schema requires a valid SupplierOffer. Whether payment creation requires `SOstatus = 'Accepted'` is a business validation to confirm, since neither the validator nor the SQL FK enforces it. Pre-verification persistence is blocked by the verifier semantics below.
- **Request Parameters:** Current service sends `payRef` (unique string ≤100), `amount` (`DECIMAL(18,2)`, ≥0), `date` (ISO timestamp), `supplierOfferId` (positive `INT`), `validationLink` (nullable text ≤2048), `projectId` (nullable positive `INT`) and `adminId` (positive `INT`, validator labels it “Verifying administrator”). The final treatment of `adminId` is open. Never assign it from a caller-provided value or automatically attribute verification to the recording user.
- **Request JSON (existing Frontend wire shape only, blocked for production):** `adminId` in this payload is a current validator requirement. It is not sufficient evidence that the payment has been verified.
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
- **Response JSON (expected shape only):** The current service maps a single `PaymentDto` as in `SUP-004`. There is no approved successful Pending SQL insert or `201` contract until the pre-verification representation is decided.
- **Error Responses (pending contract agreement):** Preserve expected handling for invalid input, missing session or authorization, unknown offer/project, duplicate `PAY_ref` and server errors. The specific response for blocked pre-verification creation is unresolved.
- **Database Mapping:** `Payment.PAY_ref NVARCHAR(100)` is the PK. `Supplier_offer_id INT NOT NULL` references `SupplierOffer.SO_ID`. `Payment.Admin_id INT NOT NULL` references `Administrator.User_ID` and exclusively identifies the Administrator who verified the payment. `Verification_date DATETIME2(0) NULL` can be null in storage but does not relax the Admin FK. The optional `projectId` maps to the separate `PaymentProject` row (0..1 per payment). **Requires Owner Clarification** on how to represent a payment before verification. No placeholder, creator relationship or new column is part of the approved schema or handoff.
- **Frontend Behavior:** `paymentService.createPayment` forwards `validatePaymentInput`. The schema preview stores `PAYstatus = 'Pending'`, the supplied `Admin_id` and `Verification_date = NULL`, as does a seeded Pending record. This inconsistent preview representation does not establish a valid production workflow. `AdminApiShell` has no creation wiring.
- **Backend Implementation Status:** Backend missing. Frontend service-only. Production creation is blocked on the owner decision above.

### `ADM-015` — Verify or Reject Supplier Payment
- **Endpoint Information:** Domain: Administrator | Method: `PATCH` | URL: `/api/v1/payments/{payRef}/verify` | Status: Category B (Service-Only, Backend Missing) | Source: `paymentService.js` (`verifyPayment`) | Caller: Preview UI in `AdminPage` `Details.jsx` | Role: `Administrator` (Finance) | Auth: Cookie session
- **Purpose:** The existing verification request accepts `Verified` or `Rejected`. On a successful verification, record the verified status, the session Administrator who actually performed verification, and a server verification timestamp in one transaction. Rejection attribution is unresolved.
- **Request Parameters:** `payRef` is a URL-encoded string ≤100. The request body is `{ "status": "Verified" | "Rejected" }`. The HTTP request contains no `adminId` or timestamp and the server must not accept actor attribution from the client.
- **Request JSON (FRONTEND-CONFIRMED FROM `paymentService.js`):**
```json
{
  "status": "Verified"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapPaymentDto`, BACKEND NOT IMPLEMENTED):** Updated `PaymentDto`.
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `404` unknown `PAY_ref`, `409` already verified/rejected, `500`.
- **Database Mapping:** On `Verified`, atomically write `Payment.PAYstatus = 'Verified'`, `Payment.Admin_id = session.User_ID` (verifying Administrator FK) and `Payment.Verification_date` (server time at `DATETIME2(0)` precision). Do not use `Admin_id` as a generic reviewer field. **Requires Owner Clarification** on attribution and timestamp when the outcome is `Rejected`, and on the prerequisite Pending payment representation in `ADM-014`.
- **Frontend Behavior:** `paymentService.verifyPayment` sends only `{ status }`. `schemaDemoStore.verifyPayment` writes the supplied actor and timestamp for both outcomes. Admin `operations.applyAction` sets a verification date only on the `Verify` action and uses separate display review metadata. These previews do not settle rejection semantics. `AdminApiShell` has no mutation wiring.
- **Backend Implementation Status:** Backend missing. Frontend service-only. Approval of pre-verification state and rejection semantics is required before the complete flow can be integrated.

### `ADM-016` — Update Complaint Status
- **Endpoint Information:** Domain: Administrator | Method: `PATCH` | URL: `/api/v1/complaints/{comId}/status` | Status: Category B (Service-Only, Backend Missing) | Source: `complaintService.js` (`updateComplaintStatus`) | Caller: Preview UI in `AdminPage` `Details.jsx` & `FocusedModules.jsx` | Role: `Administrator` (Communication) | Auth: Cookie session
- **Purpose:** Marks a Client or Supplier complaint as `Resolved`. The service also accepts `Open`. The preview exposes Resolve. Confirm policy before enabling reopening.
- **Request Parameters:** Path: `comId` (int, required). Body: `status` (`"Open"` | `"Resolved"`, required).
- **Request JSON (FRONTEND-CONFIRMED FROM `complaintService.js`):**
```json
{
  "status": "Resolved"
}
```
- **Response JSON (EXPECTED — MAPPED VIA `mapComplaintDto`, BACKEND NOT IMPLEMENTED):** Updated `ComplaintDto` (`COMM-003` item shape).
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `404`, `500`.
- **Database Mapping:** Updates `dbo.Complaint.COMstatus`.
- **Frontend Behavior:** Service ready; awaiting `AdminApiShell` wiring.
- **Backend Implementation Status:** Required — Implemented in Frontend Service, Not Implemented in Backend.

### `ADM-017` — Update Project Material Request (PMR) Status
- **Endpoint Information:** Domain: Administrator | Method: `PATCH` | URL: `/api/v1/project-material-requests/{pmrId}/status` | Status: Category C (Required — Not Implemented) | Source: Not yet in `inventoryService.js` | Caller: Needed by Admin Inventory PMR review (`OverviewPanels.jsx`) | Role: `Administrator` (Inventory) | Auth: Cookie session
- **Purpose:** Adds Administrator review and fulfillment status changes for Engineer PMRs. `Fulfilled` is valid independently of any internal transfer. The Admin preview lists PMRs read-only.
- **Request JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):**
```json
{
  "status": "Approved"
}
```
- **Response JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):** Updated `ProjectMaterialRequestDto` (`ENG-010` item shape).
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `404`, `409`, `500`.
- **Database Mapping:** Update `dbo.ProjectMaterialRequest.PMRstatus` while preserving `ProjectMaterialRequestsMaterial` lines and requested `Quantity`. There is no PMR-to-transfer FK. Status change does not write stock, store a transfer ID or record delivered quantities.
- **Frontend Behavior:** PMR create uses `Pending`; a fixture shows `Approved`. The existing handoff proposes approval and rejection and the owner confirms independent `Fulfilled`. **Requires Owner Clarification** for the exact transition matrix, rejection policy, partial fulfillment, multiple fulfillment stages and delivery-quantity tracking. The example is a candidate request, not a status machine implemented by Backend.
- **Backend Implementation Status:** Required but not implemented (Frontend + Backend).

### `ADM-018` — Provision Internal Staff Account
- **Endpoint Information:** Domain: Administrator | Method: `POST` | URL: `/api/v1/accounts/staff` | Status: Category C (Required — Not Implemented) | Source: Not yet in `accountService.js` | Caller: Referenced in `SignUpForm.jsx` ("Administrator, Engineer, and Worker accounts are created directly by WASLA Administration") | Role: `Administrator` (Management) | Auth: Cookie session
- **Purpose:** Allows Administrators to create internal `Administrator`, `Engineer`, or `Worker` accounts directly (public sign-up is strictly limited to `Client` and `Supplier`).
- **Request JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):**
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
- **Response JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):** `201 Created` canonical `UserAccountDto` (Section 0.5).
- **Error Responses (Expected):** `400`/`422` missing subtype fields or negative salary/experience; `401`; `403`; `409` duplicate email; `500`.
- **Database Mapping:** Atomically insert `UserAccount` (including a password hash, unique `Uemail`, and an approved initial `Uacc_status`) and exactly one corresponding `Administrator`, `Engineer` or `Worker` row. The schema defaults account status to `Pending`. The example's explicit `Active` is a provisioning proposal and needs approval. Initialize worker current assignment fields to null.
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
- **Database Mapping:** `Warehouse.WAR_ID` is identity `INT`. Insert/update `WARname` (≤150), `WARaddress` (≤500), `WARcapacity DECIMAL(18,3)` (≥0), and `WARphone` (nullable, ≤20). PATCH uses `{warId}` and permits changes to allowed fields only. The exact partial update and conflict policy are pending agreement.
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
- **Endpoint Information:** Domain: Shared Communication | Method: `GET` | URL: `/api/v1/messages` | Status: Category B (UI-Wired, Backend Missing) | Source: `messageService.js` (`listMessages`) & `messageService.js` (`listThreadsForUser`) | Caller: `AdminPage.jsx`, `ClientPage.jsx`, `EngineerPage.jsx`, `WorkerPage.jsx`, `SupplierPage.jsx` | Role: Any authenticated `Active` user (`Sender_ID == me OR Recipient_ID == me`) | Auth: Cookie session
- **Purpose:** Retrieves flat direct `Message` rows involving the authenticated user; Frontend groups them into virtual counterparty conversations via `groupMessagesIntoThreads()`.
- **Request Parameters:** Query: `counterpartyUserId` (int, optional — used by `listMessages`, omitted by `listThreadsForUser`).
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapMessageDto`, BACKEND NOT IMPLEMENTED):**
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
  *(Recommendation per `MISMATCH-05`: Provide an authorized contact projection. Optional joined `senderName`, `senderRole`, `recipientName`, `recipientRole` would require coordinated mapper changes. Current thread grouping uses `directoryById` and does not read these fields.)*
- **Error Responses (Expected):** `401`, `403`, `500`.
- **Database Mapping:** Main: `dbo.[Message]` (PK `M_ID`, FKs `Sender_ID -> UserAccount(User_ID)`, `Recipient_ID -> UserAccount(User_ID)`). Columns: `Msubject NVARCHAR(255) NOT NULL`, `Mbody NVARCHAR(MAX) NOT NULL`, `Msent_time DATETIME2(0) NOT NULL`. No `Thread_ID` or `IsRead` column exists.
- **Frontend Behavior:** All five API shells call `listThreadsForUser`. It groups the returned page by counterparty `User_ID`. `mapMessageDto` drops extra inline names and roles, so the current UI falls back to computed `USR-{id}` labels unless it supplies a `directoryById` or updates the mapper. Threads, display refs and unread UI state are derived.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `COMM-002` — Send Direct Message
- **Endpoint Information:** Domain: Shared Communication | Method: `POST` | URL: `/api/v1/messages` | Status: Category B (UI-Wired, Backend Missing) | Source: `messageService.js` (`sendMessage`) | Caller: `ClientPage.jsx`, `EngineerPage.jsx`, `WorkerPage.jsx`, `SupplierPage.jsx` | Role: Any authenticated `Active` user (subject to role recipient boundaries) | Auth: Cookie session
- **Purpose:** Sends a direct message with mandatory `Msubject` to an authorized WASLA account.
- **Request Parameters:** Body: `senderId` (int — sent by current frontend validator; **Backend MUST derive `Sender_ID` from session** per `MISMATCH-03`), `recipientId` (int, required, `!== senderId`), `subject` (string, required, `<=255`), `body` (string, required, non-empty).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `messageService.js`):**
```json
{
  "senderId": 11,
  "recipientId": 4,
  "subject": "Column Grid B readiness",
  "body": "Stirrups and vertical bars are installed and ready for inspection."
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapMessageDto`, BACKEND NOT IMPLEMENTED):** Single `MessageDto` (`COMM-001` item shape).
- **Error Responses (expected):** `400`/`422` blank subject/body or self-messaging, `401`, `403` if a recipient is outside the session user’s scope, `404` subject to the agreed resource concealment policy, `500`. Worker recipients are the assigned `Supervisor_eng_id` and `Project.Leader_eng_id`. Supplier recipients are active Administrators. Client and Engineer contact scopes are described in `COMM-005` and require server enforcement.
- **Database Mapping:** Inserts `dbo.[Message]` (`Msubject`, `Mbody`, `Msent_time=SYSDATETIME()`, `Sender_ID=session.User_ID`, `Recipient_ID`).
- **Frontend Behavior:** Triggered by Conversation reply bar or `"Send direct message"` modal; reloads workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `COMM-003` — List Complaints
- **Endpoint Information:** Domain: Shared Communication | Method: `GET` | URL: `/api/v1/complaints` | Status: Category B (UI-Wired, Backend Missing) | Source: `complaintService.js` (`listComplaints`) | Caller: `AdminPage.jsx`, `ClientPage.jsx`, `SupplierPage.jsx` | Role: `Administrator` (all), `Client` & `Supplier` (own `Comp_User_ID == session.User_ID`) | Auth: Cookie session
- **Purpose:** Lists complaints submitted by the authenticated Client/Supplier (or all complaints for Administrators).
- **Request Parameters:** Query: `status` (string, optional). *(Note `MISMATCH-02`: `compUserId` is omitted from HTTP query in `complaintService.js`; Backend MUST scope by session for non-Admins.)*
- **Request JSON:** None.
- **Response JSON (EXPECTED — MAPPED VIA `mapComplaintDto`, BACKEND NOT IMPLEMENTED):**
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
- **Database Mapping:** `dbo.Complaint` (PK `COM_ID`, FK `Comp_User_ID -> UserAccount(User_ID)`). Columns: required `COMsubject NVARCHAR(255)`, `COMbody NVARCHAR(MAX)`, `COMsent_date DATETIME2(0)` and `COMstatus NVARCHAR(50)`. No `category`, `priority`, or `resolutionNotes` columns exist.
- **Frontend Behavior:** Loaded in Admin, Client, and Supplier API shells.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `COMM-004` — Submit Complaint
- **Endpoint Information:** Domain: Shared Communication | Method: `POST` | URL: `/api/v1/complaints` | Status: Category B (UI-Wired, Backend Missing) | Source: `complaintService.js` (`createComplaint`) | Caller: `ClientPage.jsx`, `SupplierPage.jsx` | Role: `Client`, `Supplier` (`Active`) | Auth: Cookie session
- **Purpose:** Submits a new formal complaint (`COMstatus = 'Open'`) tied to the authenticated account.
- **Request Parameters:** Body: `compUserId` (int — sent by current frontend validator; **Backend MUST derive `Comp_User_ID` from session** per `MISMATCH-03`), `subject` (string, required, `<=255`), `body` (string, required, non-empty).
- **Request JSON (FRONTEND-CONFIRMED FROM `waslaSchema.js` & `complaintService.js`):**
```json
{
  "compUserId": 6,
  "subject": "Site gate access delay",
  "body": "Concrete mixer truck waited 2 hours due to missing site clearance."
}
```
- **Response JSON (EXPECTED — `201 Created`, MAPPED VIA `mapComplaintDto`, BACKEND NOT IMPLEMENTED):** Single `ComplaintDto` (`COMM-003` item shape, `status: "Open"`).
- **Error Responses (Expected):** `400`/`422`, `401`, `403`, `500`.
- **Database Mapping:** Inserts `dbo.Complaint` (`COMsubject`, `COMbody`, `COMsent_date=SYSDATETIME()`, `COMstatus='Open'`, `Comp_User_ID=session.User_ID`).
- **Frontend Behavior:** Triggered by `"Submit complaint"` modal in Client and Supplier portals; reloads workspace on success.
- **Backend Implementation Status:** Required — Implemented in Frontend, Not Implemented in Backend.

### `COMM-005` — List Authorized Message Recipients
- **Endpoint Information:** Domain: Shared Communication | Method: `GET` | URL: `/api/v1/messages/recipients` | Status: Category C (Required — Not Implemented) | Source: Not yet in `messageService.js` | Caller: Needed by `ClientApiShell` and `EngineerApiShell` (currently `recipients: []`) | Role: Authenticated (`Active`, role-scoped) | Auth: Cookie session
- **Purpose:** Returns permitted contacts for the Active session. Current preview patterns are Client to Administrators and leaders of owned projects, Engineer to staff and active Workers, Worker to the assigned supervisor or leader, and Supplier to active Administrators. Admin-wide directory scope was proposed in the original contract. Confirm exact active-account, department and relationship policies before publishing. Use one policy for recipient listing and `COMM-002` sends.
- **Request Parameters:** None.
- **Request JSON:** None.
- **Response JSON (`REQUIRED CONTRACT — WIRE SHAPE TO AGREE`):**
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

The audit covers the 29 tables in `schema.txt`. Mappings below identify storage involved in documented contracts. Derived DTO fields and unmapped features are identified separately.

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

### 8.1 SQL Column and Relationship Dictionary

Each SQL type, nullability, default and constraint below is taken from the authoritative DDL. The final column names the JSON projection or the join context. It does not prescribe direct serialization of SQL rows. Where DDL lacks a constraint, workflow invariants in Sections 0–7 remain service requirements.

#### `dbo.UserAccount`

**Primary key** `User_ID`.

**Unique constraints** `Uemail`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `User_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `userId` |
| `Uname` | `NVARCHAR(150)` | `NOT NULL` | — | `name` |
| `Uphone_number` | `NVARCHAR(20)` | `NULL` | — | `phone` |
| `Upassword` | `NVARCHAR(255)` | `NOT NULL` | — | Write a password hash from the applicable password input. No response projection. |
| `Uemail` | `NVARCHAR(254)` | `NOT NULL` | — | `email` |
| `Ucreation_date` | `DATETIME2(0)` | `NOT NULL` | `SYSDATETIME()` | `createdAt` |
| `Uacc_status` | `NVARCHAR(30)` | `NOT NULL` | `N'Pending'` | `accStatus` |

#### `dbo.Administrator`

**Primary key** `User_ID`.

**Foreign keys** `User_ID` → `dbo.UserAccount.User_ID`.

**SQL checks** `CK_Administrator_Salary` enforces `Asalary >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `User_ID` | `INT` | `NOT NULL` | — | Uses the same key as the containing `UserAccount.userId`. |
| `Atitle` | `NVARCHAR(100)` | `NOT NULL` | — | `administrator.title` |
| `Adepartment` | `NVARCHAR(100)` | `NOT NULL` | — | `administrator.department` |
| `Asalary` | `DECIMAL(18,2)` | `NOT NULL` | — | `administrator.salary` |

#### `dbo.Engineer`

**Primary key** `User_ID`.

**Foreign keys** `User_ID` → `dbo.UserAccount.User_ID`.

**SQL checks** `CK_Engineer_Experience` enforces `ENGyear_of_exp >= 0`. `CK_Engineer_Salary` enforces `ENGsalary >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `User_ID` | `INT` | `NOT NULL` | — | Uses the same key as the containing `UserAccount.userId`. |
| `ENGspecialization` | `NVARCHAR(150)` | `NOT NULL` | — | `engineer.specialization` |
| `ENGyear_of_exp` | `INT` | `NOT NULL` | — | `engineer.yearsOfExp` |
| `ENGsalary` | `DECIMAL(18,2)` | `NOT NULL` | — | `engineer.salary` |

#### `dbo.Client`

**Primary key** `User_ID`.

**Foreign keys** `User_ID` → `dbo.UserAccount.User_ID`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `User_ID` | `INT` | `NOT NULL` | — | Uses the same key as the containing `UserAccount.userId`. |
| `Caddress` | `NVARCHAR(500)` | `NOT NULL` | — | `client.address` |

#### `dbo.Supplier`

**Primary key** `User_ID`.

**Foreign keys** `User_ID` → `dbo.UserAccount.User_ID`.

**SQL checks** `CK_Supplier_Rating` enforces `Srating IS NULL OR Srating BETWEEN 0 AND 5`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `User_ID` | `INT` | `NOT NULL` | — | Uses the same key as the containing `UserAccount.userId`. |
| `Stax_reg_no` | `NVARCHAR(50)` | `NOT NULL` | — | `supplier.taxRegNo` |
| `Srating` | `DECIMAL(3,2)` | `NULL` | — | `supplier.rating` |
| `Saddress` | `NVARCHAR(500)` | `NOT NULL` | — | `supplier.address` |

#### `dbo.Worker`

**Primary key** `User_ID`.

**Foreign keys** `User_ID` → `dbo.UserAccount.User_ID`, `Task_ID` → `dbo.ProjectTask.PT_ID`.

**SQL checks** `CK_Worker_Salary` enforces `Wsalary >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `User_ID` | `INT` | `NOT NULL` | — | Uses the same key as the containing `UserAccount.userId`. |
| `Wsalary` | `DECIMAL(18,2)` | `NOT NULL` | — | `worker.salary` |
| `Wskills` | `NVARCHAR(MAX)` | `NULL` | — | `worker.skills` |
| `Wavailability` | `BIT` | `NOT NULL` | `1` | `worker.availability` |
| `Task_ID` | `INT` | `NULL` | — | `worker.taskId` |
| `Assignment_date` | `DATE` | `NULL` | — | `worker.assignmentDate` |

#### `dbo.Warehouse`

**Primary key** `WAR_ID`.

**SQL checks** `CK_Warehouse_Capacity` enforces `WARcapacity >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `WAR_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `WARname` | `NVARCHAR(150)` | `NOT NULL` | — | `name` |
| `WARaddress` | `NVARCHAR(500)` | `NOT NULL` | — | `address` |
| `WARcapacity` | `DECIMAL(18,3)` | `NOT NULL` | — | `capacity` |
| `WARphone` | `NVARCHAR(20)` | `NULL` | — | `phone` |

#### `dbo.Material`

**Primary key** `MAT_code`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `MAT_code` | `NVARCHAR(50)` | `NOT NULL` | — | `code` |
| `MATname` | `NVARCHAR(200)` | `NOT NULL` | — | `name` |
| `MATunit_of_measure` | `NVARCHAR(50)` | `NOT NULL` | — | `unitOfMeasure` |

#### `dbo.WorkRequest`

**Primary key** `WR_ID`.

**Foreign keys** `Client_id` → `dbo.Client.User_ID`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `WR_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `WRtitle` | `NVARCHAR(200)` | `NOT NULL` | — | `title` |
| `WRdescription` | `NVARCHAR(MAX)` | `NOT NULL` | — | `description` |
| `WRsite_address` | `NVARCHAR(500)` | `NOT NULL` | — | `siteAddress` |
| `WRsubmission_date` | `DATETIME2(0)` | `NOT NULL` | — | `submissionDate` |
| `WRstatus` | `NVARCHAR(50)` | `NOT NULL` | — | `status` |
| `Client_id` | `INT` | `NOT NULL` | — | `clientId` |

#### `dbo.ClientQuotation`

**Primary key** `CQ_ID`.

**Foreign keys** `Admin_id` → `dbo.Administrator.User_ID`, `Work_request_id` → `dbo.WorkRequest.WR_ID`.

**SQL checks** `CK_ClientQuotation_Amount` enforces `CQproposed_total_amount >= 0`. `CK_ClientQuotation_Validity` enforces `CQvalid_until_date >= CQissue_date`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `CQ_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `CQissue_date` | `DATE` | `NOT NULL` | — | `issueDate` |
| `CQvalid_until_date` | `DATE` | `NOT NULL` | — | `validUntilDate` |
| `CQproposed_total_amount` | `DECIMAL(18,2)` | `NOT NULL` | — | `proposedTotalAmount` |
| `QCsummary` | `NVARCHAR(MAX)` | `NULL` | — | `summary` |
| `QCdecision_status` | `NVARCHAR(50)` | `NOT NULL` | — | `decisionStatus` |
| `Admin_id` | `INT` | `NOT NULL` | — | `adminId` |
| `Work_request_id` | `INT` | `NOT NULL` | — | `workRequestId` |

#### `dbo.CompanyMaterialRequest`

**Primary key** `CMR_ID`.

**Foreign keys** `Admin_id` → `dbo.Administrator.User_ID`, `Warehouse_id` → `dbo.Warehouse.WAR_ID`.

**SQL checks** `CK_CMR_Dates` enforces `CMRclosing_date IS NULL OR CMRclosing_date >= CMRissue_date`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `CMR_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `CMRclosing_date` | `DATE` | `NULL` | — | `closingDate` |
| `CMRissue_date` | `DATE` | `NOT NULL` | — | `issueDate` |
| `CMR_status` | `NVARCHAR(50)` | `NOT NULL` | — | `status` |
| `Admin_id` | `INT` | `NOT NULL` | — | `adminId` |
| `Warehouse_id` | `INT` | `NOT NULL` | — | `warehouseId` |

#### `dbo.Project`

**Primary key** `P_ID`.

**Foreign keys** `Leader_eng_id` → `dbo.Engineer.User_ID`, `Client_quotation_id` → `dbo.ClientQuotation.CQ_ID`.

**SQL checks** `CK_Project_Budget` enforces `Papproved_budget >= 0`. `CK_Project_Completion` enforces `Pcompletion_percent BETWEEN 0 AND 100`. `CK_Project_Dates` enforces `Ptarget_date >= Pstart_date AND ( Pactual_end_date IS NULL OR Pactual_end_date >= Pstart_date )`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `P_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `Pname` | `NVARCHAR(200)` | `NOT NULL` | — | `name` |
| `Plocation` | `NVARCHAR(500)` | `NOT NULL` | — | `location` |
| `Papproved_budget` | `DECIMAL(18,2)` | `NOT NULL` | — | `approvedBudget` |
| `Pstatus` | `NVARCHAR(50)` | `NOT NULL` | — | `status` |
| `Pcompletion_percent` | `DECIMAL(5,2)` | `NOT NULL` | `0` | `completionPercent` |
| `Pactual_end_date` | `DATE` | `NULL` | — | `actualEndDate` |
| `Ptarget_date` | `DATE` | `NOT NULL` | — | `targetDate` |
| `Pstart_date` | `DATE` | `NOT NULL` | — | `startDate` |
| `Leader_eng_id` | `INT` | `NOT NULL` | — | `leaderEngId` |
| `Assignment_date` | `DATE` | `NOT NULL` | — | `assignmentDate` |
| `Client_quotation_id` | `INT` | `NOT NULL` | — | `clientQuotationId` |

#### `dbo.ProjectTask`

**Primary key** `PT_ID`.

**Foreign keys** `Supervisor_eng_id` → `dbo.Engineer.User_ID`, `Project_ID` → `dbo.Project.P_ID`.

**SQL checks** `CK_ProjectTask_Dates` enforces `PTdeadline_date >= PTstart_date`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `PT_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `PTname` | `NVARCHAR(200)` | `NOT NULL` | — | `name` |
| `PTdescription` | `NVARCHAR(MAX)` | `NULL` | — | `description` |
| `PTstart_date` | `DATE` | `NOT NULL` | — | `startDate` |
| `PTdeadline_date` | `DATE` | `NOT NULL` | — | `deadlineDate` |
| `PTtask_status` | `NVARCHAR(50)` | `NOT NULL` | — | `taskStatus` |
| `Supervisor_eng_id` | `INT` | `NOT NULL` | — | `supervisorEngId` |
| `Project_ID` | `INT` | `NOT NULL` | — | `projectId` |

#### `dbo.SiteInspection`

**Primary key** `SI_ID`.

**Foreign keys** `Cond_Engineer_ID` → `dbo.Engineer.User_ID`, `P_ID` → `dbo.Project.P_ID`.

**SQL checks** `CK_SiteInspection_Cost` enforces `SIestimated_cost >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `SI_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `SIdate` | `DATETIME2(0)` | `NOT NULL` | — | `date` |
| `SIdescription` | `NVARCHAR(MAX)` | `NOT NULL` | — | `description` |
| `SInotes` | `NVARCHAR(MAX)` | `NULL` | — | `notes` |
| `SIestimated_cost` | `DECIMAL(18,2)` | `NOT NULL` | — | `estimatedCost` |
| `SIstatus` | `NVARCHAR(50)` | `NOT NULL` | — | `status` |
| `Cond_Engineer_ID` | `INT` | `NOT NULL` | — | `condEngineerId` |
| `Assignment_date` | `DATE` | `NOT NULL` | — | `assignmentDate` |
| `P_ID` | `INT` | `NOT NULL` | — | `projectId` |

#### `dbo.[Message]`

**Primary key** `M_ID`.

**Foreign keys** `Sender_ID` → `dbo.UserAccount.User_ID`, `Recipient_ID` → `dbo.UserAccount.User_ID`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `M_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `Mbody` | `NVARCHAR(MAX)` | `NOT NULL` | — | `body` |
| `Msubject` | `NVARCHAR(255)` | `NOT NULL` | — | `subject` |
| `Msent_time` | `DATETIME2(0)` | `NOT NULL` | — | `sentTime` |
| `Sender_ID` | `INT` | `NOT NULL` | — | `senderId` |
| `Recipient_ID` | `INT` | `NOT NULL` | — | `recipientId` |

#### `dbo.Complaint`

**Primary key** `COM_ID`.

**Foreign keys** `Comp_User_ID` → `dbo.UserAccount.User_ID`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `COM_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `COMbody` | `NVARCHAR(MAX)` | `NOT NULL` | — | `body` |
| `COMsubject` | `NVARCHAR(255)` | `NOT NULL` | — | `subject` |
| `COMsent_date` | `DATETIME2(0)` | `NOT NULL` | — | `sentDate` |
| `COMstatus` | `NVARCHAR(50)` | `NOT NULL` | — | `status` |
| `Comp_User_ID` | `INT` | `NOT NULL` | — | `compUserId` |

#### `dbo.MaterialTransfer`

**Primary key** `MT_ID`.

**Foreign keys** `Admin_id` → `dbo.Administrator.User_ID`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `MT_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `MTdate` | `DATETIME2(0)` | `NOT NULL` | — | `date` |
| `MTstatus` | `NVARCHAR(50)` | `NOT NULL` | — | `status` |
| `MTtype` | `NVARCHAR(50)` | `NOT NULL` | — | `type` |
| `Admin_id` | `INT` | `NOT NULL` | — | `adminId` |

#### `dbo.SupplierOffer`

**Primary key** `SO_ID`.

**Foreign keys** `Supplier_id` → `dbo.Supplier.User_ID`, `Company_material_request_id` → `dbo.CompanyMaterialRequest.CMR_ID`.

**SQL checks** `CK_SupplierOffer_Validity` enforces `SOvalidity_days >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `SO_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `SOsubmission_date` | `DATETIME2(0)` | `NOT NULL` | — | `submissionDate` |
| `SOstatus` | `NVARCHAR(50)` | `NOT NULL` | — | `status` |
| `SOvalidity_days` | `INT` | `NOT NULL` | — | `validityDays` |
| `Supplier_id` | `INT` | `NOT NULL` | — | `supplierId` |
| `Company_material_request_id` | `INT` | `NOT NULL` | — | `companyMaterialRequestId` |

#### `dbo.Payment`

**Primary key** `PAY_ref`.

**Foreign keys** `Supplier_offer_id` → `dbo.SupplierOffer.SO_ID`, `Admin_id` → `dbo.Administrator.User_ID`.

**SQL checks** `CK_Payment_Amount` enforces `PAYamount >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `PAY_ref` | `NVARCHAR(100)` | `NOT NULL` | — | `payRef` |
| `PAYamount` | `DECIMAL(18,2)` | `NOT NULL` | — | `amount` |
| `PAYdate` | `DATETIME2(0)` | `NOT NULL` | — | `date` |
| `PAYstatus` | `NVARCHAR(50)` | `NOT NULL` | — | `status` |
| `PAYvalidation_link` | `NVARCHAR(2048)` | `NULL` | — | `validationLink` |
| `Supplier_offer_id` | `INT` | `NOT NULL` | — | `supplierOfferId` |
| `Admin_id` | `INT` | `NOT NULL` | — | `adminId`, exclusively the verifying Administrator. |
| `Verification_date` | `DATETIME2(0)` | `NULL` | — | `verificationDate` |

#### `dbo.ProjectMaterialRequest`

**Primary key** `PMR_ID`.

**Foreign keys** `Project_ID` → `dbo.Project.P_ID`.

**SQL checks** `CK_PMR_Dates` enforces `PMRneeded_by_date >= PMRdate`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `PMR_ID` | `INT` | `NOT NULL` | `IDENTITY(1,1)` | `id` |
| `PMRstatus` | `NVARCHAR(50)` | `NOT NULL` | — | `status` |
| `PMRpriority` | `NVARCHAR(30)` | `NOT NULL` | — | `priority` |
| `PMRdate` | `DATE` | `NOT NULL` | — | `date` |
| `PMRnotes` | `NVARCHAR(MAX)` | `NULL` | — | `notes` |
| `PMRneeded_by_date` | `DATE` | `NOT NULL` | — | `neededByDate` |
| `Project_ID` | `INT` | `NOT NULL` | — | `projectId` |

#### `dbo.WorkRequestSiteInspection`

**Primary key** `SI_ID, WR_ID`.

**Foreign keys** `SI_ID` → `dbo.SiteInspection.SI_ID`, `WR_ID` → `dbo.WorkRequest.WR_ID`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `SI_ID` | `INT` | `NOT NULL` | — | Join to the inspection ID that contains `workRequestIds`. |
| `WR_ID` | `INT` | `NOT NULL` | — | `workRequestIds[]` |

#### `dbo.OfferContainsMaterial`

**Primary key** `Supplier_offer_id, Material_code`.

**Foreign keys** `Supplier_offer_id` → `dbo.SupplierOffer.SO_ID`, `Material_code` → `dbo.Material.MAT_code`.

**SQL checks** `CK_OCM_Qty` enforces `Qty > 0`. `CK_OCM_UnitPrice` enforces `Unit_Price >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `Supplier_offer_id` | `INT` | `NOT NULL` | — | Join key from the containing SupplierOffer `id`. |
| `Material_code` | `NVARCHAR(50)` | `NOT NULL` | — | `items[].materialCode` |
| `Qty` | `DECIMAL(18,3)` | `NOT NULL` | — | `items[].qty` |
| `Unit_Price` | `DECIMAL(18,2)` | `NOT NULL` | — | `items[].unitPrice` |

#### `dbo.CompanyRequestContainsMaterial`

**Primary key** `Company_material_request_id, Material_code`.

**Foreign keys** `Company_material_request_id` → `dbo.CompanyMaterialRequest.CMR_ID`, `Material_code` → `dbo.Material.MAT_code`.

**SQL checks** `CK_CRCM_TargetPrice` enforces `Target_unit_price >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `Company_material_request_id` | `INT` | `NOT NULL` | — | Join key from the containing CompanyMaterialRequest `id`. |
| `Material_code` | `NVARCHAR(50)` | `NOT NULL` | — | `items[].materialCode` |
| `Target_unit_price` | `DECIMAL(18,2)` | `NOT NULL` | — | `items[].targetUnitPrice` |

#### `dbo.PaymentProject`

**Primary key** `PAY_ref`.

**Foreign keys** `PAY_ref` → `dbo.Payment.PAY_ref`, `Project_ID` → `dbo.Project.P_ID`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `PAY_ref` | `NVARCHAR(100)` | `NOT NULL` | — | Join key from the containing Payment `payRef`. |
| `Project_ID` | `INT` | `NOT NULL` | — | `projectId` |

#### `dbo.ProjectMaterialRequestsMaterial`

**Primary key** `Project_material_request_id, Material_code`.

**Foreign keys** `Project_material_request_id` → `dbo.ProjectMaterialRequest.PMR_ID`, `Material_code` → `dbo.Material.MAT_code`.

**SQL checks** `CK_PMRM_Quantity` enforces `Quantity > 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `Project_material_request_id` | `INT` | `NOT NULL` | — | Join key from the containing ProjectMaterialRequest `id`. |
| `Material_code` | `NVARCHAR(50)` | `NOT NULL` | — | `items[].materialCode` |
| `Quantity` | `DECIMAL(18,3)` | `NOT NULL` | — | `items[].quantity` |

#### `dbo.WarehouseMaterial`

**Primary key** `Warehouse_id, Material_code`.

**Foreign keys** `Warehouse_id` → `dbo.Warehouse.WAR_ID`, `Material_code` → `dbo.Material.MAT_code`.

**SQL checks** `CK_WM_Quantity` enforces `Available_Quantity >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `Warehouse_id` | `INT` | `NOT NULL` | — | `warehouseId` |
| `Material_code` | `NVARCHAR(50)` | `NOT NULL` | — | `materialCode` |
| `Available_Quantity` | `DECIMAL(18,3)` | `NOT NULL` | — | `availableQuantity` |

#### `dbo.TransferringDetails`

**Primary key** `Material_transfer_ID`.

**Foreign keys** `Material_transfer_ID` → `dbo.MaterialTransfer.MT_ID`, `Source_project` → `dbo.Project.P_ID`, `Destination_project` → `dbo.Project.P_ID`, `Involved_warehouse_id` → `dbo.Warehouse.WAR_ID`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `Material_transfer_ID` | `INT` | `NOT NULL` | — | Join key from the containing MaterialTransfer `id`. |
| `Source_project` | `INT` | `NULL` | — | `details.sourceProjectId` in responses and `sourceProjectId` in writes |
| `Destination_project` | `INT` | `NULL` | — | `details.destinationProjectId` in responses and `destinationProjectId` in writes |
| `Involved_warehouse_id` | `INT` | `NULL` | — | `details.involvedWarehouseId` in responses and `involvedWarehouseId` in writes |

#### `dbo.TransferredMaterials`

**Primary key** `Material_transfer_ID, Material_code`.

**Foreign keys** `Material_transfer_ID` → `dbo.MaterialTransfer.MT_ID`, `Material_code` → `dbo.Material.MAT_code`.

**SQL checks** `CK_TM_Quantity` enforces `Quantity > 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `Material_transfer_ID` | `INT` | `NOT NULL` | — | Join key from the containing MaterialTransfer `id`. |
| `Material_code` | `NVARCHAR(50)` | `NOT NULL` | — | `items[].materialCode` |
| `Quantity` | `DECIMAL(18,3)` | `NOT NULL` | — | `items[].quantity` |

#### `dbo.ProjectStock`

**Primary key** `Project_ID, Material_code`.

**Foreign keys** `Project_ID` → `dbo.Project.P_ID`, `Material_code` → `dbo.Material.MAT_code`.

**SQL checks** `CK_PS_AllocatedQuantity` enforces `Allocated_Quantity >= 0`. `CK_PS_ConsumedQuantity` enforces `Consumed_Quantity >= 0`.

| SQL column | SQL type | Nullability | SQL default or identity | JSON projection or join |
|---|---|---|---|---|
| `Project_ID` | `INT` | `NOT NULL` | — | `projectId` |
| `Material_code` | `NVARCHAR(50)` | `NOT NULL` | — | `materialCode` |
| `Allocated_Quantity` | `DECIMAL(18,3)` | `NOT NULL` | — | `allocatedQuantity` |
| `Consumed_Quantity` | `DECIMAL(18,3)` | `NOT NULL` | — | `consumedQuantity` |

### 8.2 Derived Fields and Unmodeled Persistence

- `UserAccountDto.role` is a subtype projection. `displayRef` and account initials are presentation values. `avatar` needs an approved persistence decision.
- `clientName`, `engineerName`, task worker lists, team display labels and message contacts are joined or computed projections. There are no corresponding SQL columns.
- Quotation expiry and response eligibility, offer expiry and totals, stock remaining, task overdue flags and project/assignment read-only flags are computed from mapped dates, statuses, quantities or relationships.
- List paging metadata, virtual message threads, local unread counters and activity summaries are transport or presentation state. A `PaymentDto.projectId` is nullable because there may be no `PaymentProject` row. The column inside an existing link row itself is required.
- Recruitment payloads have no persistence mapping in this schema. Avatar storage and durable applicant data remain explicit design decisions.

## 9. Recruitment Domain (`REC-001` – `REC-002`)

Recruitment intake is separate from the Client/Supplier account registration and internal staff provisioning contracts. The approved schema contains no application table and no Applicant account subtype. The preview stores submissions in memory for the current session. Durable persistence, retention, applicant-data access and abuse controls need approval before production.

### `REC-001` — Submit Worker or Engineer Application
- **Endpoint Information:** Recruitment | Method `POST` | URL `/api/v1/job-applications` | Category B (UI-Wired, Backend Missing) | Source `jobApplicationService.js:submitJobApplication` and `SignUpPage.jsx` | Role public applicant | Auth none
- **Request Parameters:** `position` is `Worker` or `Engineer`. `name` is required and ≤150. `email` is required, valid and ≤254. `phone` is nullable and ≤20. `skills` is nullable and ≤500. `experience` is a whole number from 0 to 60 or null. These are Frontend input rules for an application and do not map to account SQL columns.
- **Request JSON (Frontend-confirmed shape):**
```json
{
  "position": "Engineer",
  "name": "Hana Youssef",
  "email": "hana@example.com",
  "phone": null,
  "skills": "Structural detailing",
  "experience": 4
}
```
- **Response JSON (expected, Backend missing):** A JSON object with a nonempty `id`, for example `{ "id": 42 }`. Preview IDs are numeric and session-scoped. Confirm durable ID format and success status. The current caller treats a missing or falsey `id` as an unconfirmed submission.
- **Errors (expected):** `400`/`422` validation, `429` for agreed rate limiting, `500` server error. No password, account status or Worker/Engineer account payload is sent.
- **Database Mapping:** None in the 29-table schema. Submission does not insert `UserAccount`, `Worker` or `Engineer`. Confirm storage before using real applicant data. Anti-duplicate and retry semantics remain open.
- **Backend Implementation Status:** Backend missing. Frontend UI-wired with a receipt check.

### `REC-002` — List Recruitment Applications
- **Endpoint Information:** Recruitment | Method `GET` | URL `/api/v1/admin/job-applications` | Category B (UI-Wired, Backend Missing) | Source `jobApplicationService.js:listJobApplications`, `JobApplications.jsx` and `AdminPage.jsx` | Role Active Administrator with recruitment access, with Finance excluded by current UI | Auth cookie session
- **Request Parameters:** No body or query parameters currently sent.
- **Response JSON (expected, Backend missing):** The caller requires an object with `items` array. Each row supplies `id`, `position`, `name`, `email` and nullable `phone`, `skills`, `experience`. An empty list is `{ "items": [] }`. The in-memory store also adds `submittedAt` but the review table does not read it. Approval of durable storage does not imply a new SQL field in this schema.
- **Errors (expected):** `401` missing session, `403` insufficient role or recruitment access, `500` server error. The service surfaces an invalid list shape and the UI offers Retry.
- **Database Mapping:** No backing table in `schema.txt`. Define approved storage and server-side access before integration. The public submitter cannot read the review list.
- **Backend Implementation Status:** Backend missing. Frontend UI-wired via a dedicated admin route, independent of the general Admin workspace gate.
