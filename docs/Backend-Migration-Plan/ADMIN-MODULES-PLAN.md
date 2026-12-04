# Plan: the 8 backend modules behind the Admin page

## Context

After an Administrator signs in against the real API, `/admin` asks for 9 lists. Only `GET /api/v1/accounts`
exists. The other 8 hit the catch-all in `backend/src/routes/index.ts` and get **501**. One 501 fails the
whole `Promise.all`, so the page shows "This service is not yet available".

**The backend alone is not enough.** Even if all 9 calls succeed, `AdminApiShell`
(`frontend/src/pages/admin/AdminPage.jsx:194`) still returns the same "awaiting integration" screen
and never uses the loaded data. The real dashboard (`AdminPreviewShell`) only runs on demo data from
`initialData()` (`frontend/src/pages/admin/demoData.js:365`), and that data has a different shape:
display names instead of IDs, `thread[]` on messages, and so on. Every admin action goes through
`executeDemoCommand`, which only changes local state.

**Outcome:** an Admin signs in, sees real PostgreSQL data in the existing dashboard, and can perform
the admin actions that have no pending business decision.

## The 8 endpoints the page loads

| # | Request | Backend module (per ownership map) | Doc ID | Tables |
|---|---|---|---|---|
| 1 | `GET /projects?page&pageSize&status` | `modules/projects` (B) | CLIENT-005 | Project |
| 2 | `GET /inspections?page&pageSize&projectId&workRequestId&condEngineerId&status` | `modules/inspections` (B) | ENG-006 | SiteInspection, WorkRequestSiteInspection |
| 3 | `GET /materials` | `modules/inventory` (C) | ADM-008 | Material |
| 4 | `GET /warehouses` | `modules/inventory` (C) | ADM-007 | Warehouse |
| 5 | `GET /company-material-requests?status&warehouseId` | `modules/supplier-offers` (C) — **not** material-requests | SUP-001 | CompanyMaterialRequest, CompanyRequestContainsMaterial |
| 6 | `GET /payments?supplierOfferId&projectId&status` | `modules/payments` (C) | SUP-004 | Payment, PaymentProject |
| 7 | `GET /complaints?status` | `modules/complaints` (A) | COMM-003 | Complaint |
| 8 | `GET /messages?counterpartyUserId` | `modules/messages` (A) | COMM-001 | Message |

The response DTOs follow `docs/Frontend-Backend-Handover/FINAL-REVISED/API-DATA-CONTRACTS.md` and are
what the mappers in `frontend/src/services/api/mappers.js` already read (camelCase: `id, name, ...`).
Use the `{ items, total, page, pageSize }` envelope for every list, including materials, warehouses and
messages; `normalizePage` accepts it everywhere.

## Phase 0 — Shared building blocks (small)

- `backend/src/shared/http/pagination.ts`: a `pageQuery` Zod fragment (`page` default 1, `pageSize` default 20,
  max 100), lifted from `accountListQuery` in `backend/src/modules/users/accounts.schemas.ts`, and a
  `paged(db, table, where, orderBy, page, pageSize)` helper that returns `{ total, ids }`. This is the
  count, page and `inArray` pattern from `listAccounts` in `backend/src/modules/users/account-repository.ts`.
- `backend/src/shared/utils/dto.ts`:
  - `toNumber(numericString | null)` for NUMERIC columns, sent as numbers as the existing code does.
    BD-13 is still open; this is the one place to change if the decision is "strings".
  - `toIso(Date | null)` for TIMESTAMP(0) columns.
- Reuse what already exists: `validateRequest`, `requireAuth`/`requireRole`
  (`backend/src/middleware/authenticate.ts`), `NotFoundError`/`ConflictError`/`NotImplementedError`
  (`backend/src/shared/errors/app-error.ts`), `READ_ONLY_PROJECT_STATUSES`
  (`backend/src/shared/constants/domain.ts`), and `idParams` copied from `userIdParams`.

## Phase 1 — Read endpoints (this alone makes the page load)

Each module gets the same three files, following `modules/users`:
- `<x>.schemas.ts` — Zod query/param schemas.
- `<x>.repository.ts` — Drizzle queries and the row→DTO mapper.
- `<x>.routes.ts` — `createXRouter({ getDb })`, registered in `backend/src/routes/index.ts` before the
  501 catch-all.

**Roles in this phase:** each list allows `Administrator` with no scoping. Every other role gets 403
`ROLE_FORBIDDEN` (fail closed) until Phase 4 adds the per-role scoping that the contracts describe.

**Messages are the exception:** every Active user sees only messages where they are the sender or
the recipient, including the Admin. That scoping is simple and the contract requires it for everyone.

Notes for each module:
- **projects**:
  - Map `P_ID→id`, `Pname→name`, and so on.
  - DATE columns are already `YYYY-MM-DD` strings; pass them through unchanged.
  - Optional `status` filter.
- **inspections**:
  - Load the inspection page, then load `workRequestIds[]` for those IDs in a single query on
    `workRequestSiteInspection` (no N+1).
  - `SIdate` becomes an ISO string.
- **materials / warehouses**:
  - Order materials by `MAT_code` and warehouses by `WAR_ID`.
  - Paginate both even though the frontend sends no query, so the lists stay bounded.
- **company-material-requests**:
  - Header page plus `items[]` (`materialCode`, `targetUnitPrice`) in one follow-up query.
  - Filters: `status` and `warehouseId`.
- **payments**:
  - Key is `PAY_ref` (`payRef`).
  - LEFT JOIN `paymentProject` to get `projectId`.
  - Filters: `supplierOfferId`, `projectId` and `status`.
- **complaints**: optional `status` filter; sort newest first.
- **messages**:
  - Optional `counterpartyUserId`; sort by `Msent_time`.
  - IDs must be numbers, because `groupMessagesIntoThreads` compares with `===`.

## Phase 2 — Frontend: render the dashboard from API data

Replace the dead-end at `frontend/src/pages/admin/AdminPage.jsx:194`. Do this as two parts:

1. **Adapter.** A new `frontend/src/pages/admin/apiWorkspace.js` exposes `buildAdminWorkspace(resource.data, me)`.
   It converts the mapped API lists into the state shape that `AdminPreviewShell` panels read from
   `initialData()` (`frontend/src/pages/admin/demoData.js:365`):
   - Resolve user IDs to names through the `users` list.
   - Turn message threads into `messages[].thread[]`.
   - Fill collections the page doesn't load (tasks, quotations, supplierOffers) with `[]`.
2. **Shared rendering.** Split `AdminPreviewShell` so the panel rendering takes `state` and an
   `onCommand` callback. Preview mode passes `executeDemoCommand`. API mode passes a command
   dispatcher that calls the real services and reloads the resource. Until Phase 3, that dispatcher
   rejects actions that have no endpoint yet with a "not available yet" notice.

Ending this phase: the Admin sees real data, and actions are visibly unavailable instead of faked.

## Phase 3 — Admin write actions with no pending business decision

Add one endpoint at a time, each with its own entry in the Phase 2 command dispatcher:

| Action | Endpoint | Rules |
|---|---|---|
| Resolve / reopen complaint | `PATCH /complaints/{comId}/status` `{status}` (ADM-016) | `Open`↔`Resolved`; 404 if missing |
| Send message | `POST /messages` `{recipientId, subject, body}` (COMM-002) | Sender comes from the session; `recipientId ≠ me`, recipient must exist and be Active; `Msent_time = now` |
| Schedule inspection | `POST /inspections` (ADM-006) | Project exists; engineer is Active; inspection and work-request links in one transaction; default status `Scheduled` |
| Issue material request | `POST /company-material-requests` (ADM-012) | `adminId` comes from the session; unique `materialCode`; reject `qty` fields; header and lines in one transaction; status `Open` |
| Verify payment | `PATCH /payments/{payRef}/verify` `{status:"Verified"}` (ADM-015) | One transaction sets status, `Admin_id = session user` and `Verification_date = now`; 409 if already decided. **`Rejected` returns 501 until BD-01** |
| Change account status | `PATCH /accounts/{id}/status` | Already built; just wire it into the dispatcher |

**Stay 501 on purpose** (the roadmap forbids faking these):
- ADM-005 create project and ENG-001 project PATCH (BD-15).
- ADM-014 create payment (BD-01).
- ADM-019/020 create warehouse and create material (BD-18).
- The recipient allow-list for non-Admin senders (BD-17).

## Phase 4 — Per-role scoping (needed for the other dashboards, not for Admin)

Open the same GET endpoints to the roles listed in API-ENDPOINTS.md, scoped in the repository `where`:
- Client: own projects and complaints.
- Engineer: projects they lead or supervise; inspections they conduct.
- Supplier: own payments; open material requests.
- Materials: readable by Engineer and Supplier too.

## Supporting work

- **Dev seed:** `backend/scripts/seed.ts` only checks the connection today. Add synthetic data for
  dev only (refuses `NODE_ENV=production`, the same rule as now): one client, engineer, supplier,
  quotation, project, inspection, materials, warehouse, request, offer, payment, complaint and
  messages. Without it, every list is empty and there is nothing to look at.
- **Tests:** one integration suite per module in `backend/tests/integration/<x>.test.ts`, following
  `auth.test.ts`:
  - Skip when `TEST_DATABASE_URL` is unset.
  - TRUNCATE the module's tables.
  - Seed an Admin with `createAccount`.
  - Use `request.agent` to sign in.
  - Assert the envelope and DTO, filters, 401 when signed out, 403 for a non-Admin, and for writes
    the 409/404/422 cases plus the transaction rollback.

## Verification

1. `npm run typecheck`, `npm test` and `npm run test:integration` in `backend/`.
2. Run the frontend unit tests with `node --test` over all `*.test.js` in `frontend/`.
3. `npm run db:seed`, then start both servers. Sign in as `admin@example.com` in the browser pane:
   - Every request in the network log returns 200, and the dashboard shows the seeded rows.
   - Resolving a complaint, sending a message and verifying a payment each persist after a reload.
   - Gated actions show "not available yet".

## Suggested order

Phase 0 → Phase 1 + seed → Phase 2 → Phase 3, one action at a time → Phase 4.
Phases 0–2 are what turn the "not yet available" screen into a working read-only dashboard.
