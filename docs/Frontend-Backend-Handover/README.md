# WASLA Frontend — Backend Team Handover Guide

This package documents the schema-aligned, API-ready WASLA React frontend (`frontend/`) prepared for integration with the ASP.NET Core Web API (`backend/`) and the approved 29-table SQL Server schema (`schema.txt`, `WASLA_DB`).

> **Important Integration Status:** As of handover, `backend/src/WASLA.API/Program.cs` exposes **`GET /health` only**. Every `/api/v1/*` operational endpoint documented in this package is **Pending Backend**. Production builds (`npm run build`) fail closed in API mode and never fall back to local preview fixtures or simulate server persistence.

---

## Handover Package Contents

| Document | Purpose |
|---|---|
| [`README.md`](./README.md) | Architecture, tech stack, folder structure, setup, commands, and environment configuration. |
| [`FRONTEND-API-CONTRACT.md`](./FRONTEND-API-CONTRACT.md) | Endpoint-by-endpoint HTTP contract across all 12 domains, distinguishing confirmed endpoints, wired pending endpoints, and remaining gaps. |
| [`DATABASE-FRONTEND-MAPPING.md`](./DATABASE-FRONTEND-MAPPING.md) | Exact mapping between all 29 SQL Server tables in `schema.txt`, frontend DTO mappers, validators, and derived UI fields. |
| [`AUTHENTICATION-AND-PERMISSIONS.md`](./AUTHENTICATION-AND-PERMISSIONS.md) | Account lifecycle (`Active`/`Inactive`/`Pending`), disjoint subtype role resolution, session behavior, and frontend vs. backend security boundaries. |
| [`PENDING-BACKEND-INTEGRATION.md`](./PENDING-BACKEND-INTEGRATION.md) | Complete backlog of Backend-dependent features, API-shell wiring items, schema-unsupported capabilities, and open decisions for Backend sign-off. |

---

## 1. Technology Stack

- **UI Framework:** React `19.3.1` (JavaScript / JSX, ES Modules)
- **Routing:** React Router `8.5.2` (`BrowserRouter`, lazy-loaded role workspaces)
- **Build Tool:** Vite `8.3.8` (`@vitejs/plugin-react` `6.3.0`)
- **Styling:** Scoped plain CSS with shared design tokens (`dashboardTokens.css`, `dashboardPrimitives.css`, `portalShell.css`)
- **Icons & Motion:** `lucide-react` `^1.76.0`, `motion` `^14.14.0`
- **Test Runner:** Built-in Node test runner (`node --test`, Node `>=22.22.0`)

---

## 2. Frontend Architecture

```text
Browser Route (/ , /auth/sign-up , /admin/* , /client/* , /engineer/* , /worker/* , /supplier/*)
  └─ AuthProvider (src/context/AuthContext.jsx)
       ├─ Production (PROD === true) or ?mode=api or VITE_FORCE_API_MODE=true
       │    └─ API Mode ("api") -> Calls /api/v1/* via apiClient.js (credentials: "include")
       │         └─ Fails closed with <WorkspaceGate /> on 401 / 403 / 404 / 501 / network error
       └─ Local Development Only (DEV === true && PROD !== true)
            └─ Local Preview Mode ("dev-preview") -> Isolated in-memory fixtures for UI verification
                 (Cannot execute in production builds; strictly isolated by demoConfig.js)
```

### Core Architectural Layers

1. **Entry & Lazy Role Routing (`src/App.jsx`):**
   - `/` and `/auth/*`: `AuthLayout` (`SignInPage`, `SignUpPage`, `LogoIntro`, `BrandingPanel`, `AnimatedConstruction`).
   - `/admin/*`, `/client/*`, `/engineer/*`, `/worker/*`, `/supplier/*`: Lazy-loaded role shells wrapped by `AuthProvider`.
2. **Session & Access Boundary (`src/context/AuthContext.jsx`, `src/components/common/WorkspaceGate.jsx`):**
   - Resolves runtime mode (`api` vs `dev-preview`), restores active sessions via `GET /api/v1/auth/me`, listens for global `401` session expiry events, and guards workspaces by account status (`Active` only) and role subtype.
3. **Transport & Error Normalization (`src/services/api/apiClient.js`, `src/services/api/mappers.js`):**
   - Centralized `fetch` wrapper using `VITE_API_BASE_URL`, `credentials: "include"`, `Accept: application/json, application/problem+json`, ASP.NET Core `ProblemDetails` parsing (`ApiError`), `401` `SessionExpiredError`, `404`/`501`/unreachable `PendingBackendError`, and credential redaction (`redactSensitivePayload`).
   - `mappers.js` normalizes both raw SQL column names (e.g., `User_ID`, `QCdecision_status`, `PAY_ref`) and camelCase JSON keys (`userId`, `decisionStatus`, `payRef`) into canonical frontend view models.
4. **Schema Validation Layer (`src/services/schema/waslaSchema.js`):**
   - Authoritative 29-table catalog (`WASLA_TABLES`), `NVARCHAR` length limits (`FIELD_LIMITS`), numeric/date `CHECK` constraint validators, and account/role guards.
5. **Domain Service Layer (`src/services/domains/`):**
   - 10 domain modules (`authService`, `accountService`, `projectService`, `taskService`, `inspectionService`, `inventoryService`, `procurementService`, `paymentService`, `messageService`, `complaintService`) routed through `serviceRuntime.js`.
6. **Isolated Development Preview & Test Fixtures (`src/services/demo/`, `src/services/demoWorkspace.js`, `src/pages/*/demoData.js`):**
   - Used solely in local `DEV` mode and automated `node --test` suites; runtime mode guards prevent execution when `PROD === true`.

---

## 3. Frontend Folder Structure

```text
frontend/
├── .env.example                    # Documented public environment variables
├── index.html                      # SPA HTML host
├── package.json                    # Dependencies and scripts (Node >=22.22.0)
├── vite.config.js                  # Vite + React plugin configuration
└── src/
    ├── App.jsx                     # Root AuthProvider and lazy role routing
    ├── main.jsx                    # BrowserRouter mount
    ├── index.css                   # Global reset and base styles
    ├── assets/                     # WebP branding/site images & Poppins woff2 fonts (+ OFL.txt)
    ├── components/
    │   ├── Conversation.jsx/.css   # Shared direct-message thread view (with required subject)
    │   ├── DashboardUI.jsx         # Shared Panel, Badge, Select, DataTable, OpenLink, Facts, Progress, Dialog
    │   ├── PhoneNavigation.jsx     # Mobile bottom bar navigation
    │   ├── auth/                   # LoginForm, SignUpForm, BrandingPanel, AnimatedConstruction, LogoIntro, PasswordToggle
    │   └── common/                 # WorkspaceGate.jsx/.css (loading, auth, role, unavailable, error states)
    ├── context/
    │   └── AuthContext.jsx         # Session state, sign-in/out, registration, 401 listener
    ├── hooks/
    │   └── useAsyncResource.js     # Abort-safe async resource loader with reload trigger
    ├── pages/
    │   ├── auth/                   # AuthLayout, SignInPage, SignUpPage, authAlignment.test.js
    │   ├── admin/                  # AdminPage, Modules, FocusedModules, Details, Reviews, Reports, operations (+ test)
    │   ├── client/                 # ClientPage, ClientSections, ClientDetails, clientState (+ test)
    │   ├── engineer/               # EngineerPage, EngineerSections, EngineerDetails, engineerState (+ tests)
    │   ├── supplier/               # SupplierPage, SupplierSections, SupplierDetails, supplierState (+ test)
    │   └── worker/                 # WorkerPage, WorkerSections, WorkerDetails, workerState (+ test)
    ├── services/
    │   ├── demoConfig.js           # API_BASE_URL, runtime mode & fail-closed production guards
    │   ├── demoWorkspace.js        # Dev-only workspace adapter & referential integrity checks (+ test)
    │   ├── crossDashboardConsistency.test.js
    │   ├── api/                    # apiClient.js, mappers.js, apiFoundation.test.js
    │   ├── demo/                   # schemaSeed.js, schemaDemoStore.js (29-table dev/test fixtures)
    │   ├── domains/                # 10 domain services + serviceRuntime.js + index.js barrel
    │   └── schema/                 # waslaSchema.js, waslaSchema.test.js
    └── styles/
        ├── dashboardTokens.css     # Unified WASLA color/layout tokens (Admin visual reference)
        ├── dashboardPrimitives.css # Shared buttons, badges, tables, drawers, dialogs, mobile nav
        └── portalShell.css         # Shared role workspace shell (sidebar, topbar, briefing, footer)
```

---

## 4. Local Setup, Build, and Test Commands

All commands run from `frontend/` (requires Node.js `>=22.22.0`):

```bash
# 1. Install dependencies
npm install

# 2. Create local env file (optional; defaults to http://localhost:5080)
cp .env.example .env

# 3. Start local development server (default: http://localhost:5173)
npm run dev

# 4. Run against live ASP.NET Core API in local development:
#    Option A: Append ?mode=api to any URL (e.g., http://localhost:5173/?mode=api)
#    Option B: Set VITE_FORCE_API_MODE=true in frontend/.env

# 5. Build production bundle (always enforces API mode; disables all dev switchers)
npm run build

# 6. Preview production build locally
npm run preview
```

### Running the Full Test Suite (57 Tests across 11 Files)

**PowerShell (Windows):**
```powershell
Set-Location frontend
$testFiles = Get-ChildItem -Path src -Recurse -Filter "*.test.js" | ForEach-Object { $_.FullName }
node --test $testFiles
```

**Bash / POSIX:**
```bash
cd frontend
node --test $(find src -name '*.test.js' | sort)
```

---

## 5. Environment & Deployment Configuration

Frontend environment variables live in [`frontend/.env.example`](../../frontend/.env.example). Remember that **all `VITE_*` variables are compiled into client-side JavaScript and publicly readable** — never place secrets, database credentials, or private API keys in frontend env files.

| Variable | Default | Production Behavior | Purpose |
|---|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:5080` | **Required for staging/prod** | Public origin of the ASP.NET Core API (trailing slashes stripped automatically). |
| `VITE_FORCE_API_MODE` | unset (`false`) | Ignored (always `"api"`) | Forces HTTP API mode during local development instead of in-memory preview fixtures. |
| `VITE_DISABLE_SCHEMA_PREVIEW` | unset (`false`) | Ignored (always disabled) | Disables local preview store in `DEV`. |
| `VITE_DEMO_ENGINEER_SWITCHER` | enabled in `DEV` unless `"false"` | **Always disabled** | Toggles the dev-only Engineer account switcher inside the profile menu. |
| `VITE_DEMO_WORKER_SWITCHER` | enabled in `DEV` unless `"false"` | **Always disabled** | Toggles the dev-only Worker account switcher inside the profile menu. |
| `VITE_DEMO_SUPPLIER_SWITCHER` | enabled in `DEV` unless `"false"` | **Always disabled** | Toggles the dev-only Supplier account switcher inside the profile menu. |

### Backend & Hosting Prerequisites for Integration
1. **CORS with Credentials:** `frontend/vite.config.js` does not proxy API calls. Because `apiClient.js` sends `credentials: "include"`, ASP.NET Core must configure CORS with explicit allowed frontend origin(s) (e.g., `http://localhost:5173` in development, deployed HTTPS origin in production) and `.AllowCredentials()`.
2. **SPA History Fallback:** Because the app uses `BrowserRouter`, production static hosting must rewrite unknown paths (`/admin/*`, `/client/*`, `/engineer/*`, `/worker/*`, `/supplier/*`, `/auth/sign-up`) to `index.html`.
3. **Local Dev Preview Test Accounts (DEV mode only; never shown on `/` Sign In UI):**
   - Active accounts (any non-empty password in local dev preview): `nour.hassan@wasla.example` (`Administrator`), `projects@northline.example` (`Client`), `omar.sami@wasla.example` (`Engineer`), `sales@atlas.example` (`Supplier`), `tarek.zaki@wasla.example` (`Worker`).
   - Blocked status checks: `office@stoneworks.example` (`Pending`), `hany.samir@wasla.example` (`Inactive`).
