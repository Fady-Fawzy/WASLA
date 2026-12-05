# Admin functionality: what is built, and the plan for the rest

## Context

The Administrator has 15 required functions. Phases 0–4 (ADMIN-MODULES-PLAN.md) made the admin page load
real PostgreSQL data and connected the actions that had no open business decision. This plan checks each
of the 15 functions against the code and plans the rest.

The user's decisions:
- Features blocked by open owner decisions get a **proposed default rule**, approved before that phase is built.
- **Client payments** get one small migration: `Payment.Supplier_offer_id` becomes nullable, and a client
  payment is tied to its project through `PaymentProject`.

## Status of the 15 admin functions

✅ built · 🟡 partly built · ❌ not built.

| # | Function | Status | What exists | What is missing |
|---|---|---|---|---|
| 1 | Staff assignment (filter engineers/workers, assign) | 🟡 | Staff directory with filters on `GET /accounts` | Assigning work: `GET /tasks` (ENG-002), worker assignment (ENG-005), project leader (part of ENG-001) |
| 2 | Permission management of users | ✅ (mostly) | `GET /accounts`, `PATCH /accounts/{id}/status` wired; `POST /accounts/staff` on the server | No staff-creation form (BD-10 forbids a new form without approval); department-level admin permissions not enforced (BD-10) |
| 3 | Application review (job + supplier) | 🟡 | Supplier sign-ups: Activate/Reject pending accounts works | Job applications: no table, no `POST /job-applications` or `GET /admin/job-applications` (BD-06) |
| 4 | Work request management | 🟡 | `GET /work-requests` (used by the inspection form) | Not shown in the Work Requests section in live mode; decide request (ADM-003) not built |
| 5 | Site inspection management | ✅ (mostly) | List, schedule, link work requests | Inspection results come from Engineers via ENG-007 (not built), so there is nothing to review yet |
| 6 | Quotations and project initiation | ❌ | Nothing on the server; the UI runs on demo data | `GET /quotations`, create (ADM-004), update a pending quotation, create project (ADM-005, BD-15) |
| 7 | Project monitoring | 🟡 | Status, budget, dates and completion % from `GET /projects` | Client name shows "—"; assigned staff needs tasks/workers |
| 8 | Task schedule monitoring | ❌ | — | `GET /tasks` (ENG-002) |
| 9 | Inventory monitoring | 🟡 | Materials and warehouses lists | Warehouse stock (ADM-009), project stock with allocated/consumed/surplus (ENG-008) |
| 10 | Material transfer management | ❌ | — | List (ENG-012), create (ADM-010, BD-02), approve/advance (ADM-011, BD-03) |
| 11 | Procurement and supplier offer comparison | 🟡 | Company requests: list and issue (all lines) | Supplier offers with lines (SUP-002), offer decision (ADM-013, BD-16); comparison table needs the offers |
| 12 | Financial and payment management | 🟡 | Supplier payments: list and Verify | Record a payment (ADM-014, BD-01), Reject (BD-01), client payments (schema change) |
| 13 | Messages and complaints | ✅ | Inbox, reply, resolve complaints, dates and statuses | Starting a conversation with a new person needs `GET /messages/recipients` (COMM-005) |
| 14 | Reports (projects, workers, payments) | 🟡 | `Reports.jsx` charts the data the page loads | Worker/task charts are empty until `/tasks` loads; a server summary (ADM-021) is optional |
| 15 | Pending accounts (part of 2/3) | ✅ | Activate / Reject | — |

## Plan

Every new endpoint follows the existing pattern:
- `createListRouter` (`backend/src/shared/http/list-route.ts`) for lists, with role scoping in the repository.
- Writes get `requireRole("Administrator")`, use `actorId`/`assertActorIsSession` (`backend/src/shared/http/fields.ts`),
  and run in a transaction with conditional UPDATEs (as `verifyPayment` does, `payments.repository.ts`).
- Shared helpers: `pageQueryFields`, `countRows`, `toPage` (`shared/http/pagination.ts`) and `groupBy`, `toNumber`, `toIso` (`shared/utils/dto.ts`).
- Frontend services already call these paths (`frontend/src/services/domains/*.js`), and the mappers already exist
  (`frontend/src/services/api/mappers.js`). Each new list is loaded in `AdminApiShell` (`AdminPage.jsx`),
  mapped in `buildAdminWorkspace` (`apiWorkspace.js`) into the shape `demoData.js` uses, and each action becomes
  a case in `dispatchAdminCommand`.

### Phase 5 — Remaining read endpoints (no decisions needed)

Covers functions 4, 6 (read), 7, 8, 9, 10 (read), 11 (comparison) and 14.

| Endpoint | Doc | New module | Notes |
|---|---|---|---|
| `GET /quotations` | CLIENT-003 | `modules/quotations` | Admin all, Client own requests; filters `workRequestId`, `status` |
| `GET /tasks` | ENG-002 | `modules/tasks` | Admin all, Engineer leader/supervisor, Client own projects; each task includes its assigned workers |
| `GET /supplier-offers` | SUP-002 | `modules/supplier-offers` | Admin all, Supplier own; `items[]` from OfferContainsMaterial in one query |
| `GET /inventory/warehouse-stock` | ADM-009 | `modules/inventory` | WarehouseMaterial rows |
| `GET /inventory/project-stock` | ENG-008 | `modules/inventory` | Allocated, consumed, surplus = allocated − consumed |
| `GET /project-material-requests` | ENG-010 | `modules/material-requests` | Lines from ProjectMaterialRequestsMaterial |
| `GET /material-transfers` | ENG-012 | `modules/material-transfers` | Details (source/destination/warehouse) and lines |

Frontend work:
- Load these lists in `AdminApiShell`.
- Map them in `buildAdminWorkspace`, filling `tasks`, `quotations`, `supplierOffers`, `stocks`, `requests` and transfers.
- Show work requests as Work Requests section rows.
- Fill the project client name through quotation → work request.

### Phase 6 — Admin writes with no open decision

| Action | Endpoint | Rules |
|---|---|---|
| Decide work request | `POST /work-requests/{id}/decision` (ADM-003) | Only `Pending` → `Approved`/`Rejected`; conditional UPDATE; 409 if already decided |
| Create quotation | `POST /quotations` (ADM-004) | Request must be `Approved`; valid-until ≥ issue date; amount ≥ 0; status `Pending`; several quotations per request allowed |
| Update quotation | `PATCH /quotations/{id}` (new; listed as Proposed in the catalog) | Only while `Pending`; dates, amount and summary |
| Assign / release worker | `PATCH /workers/{id}/assignment` (ENG-005), Admin only for now | Worker Active; task's project `In progress`; one task per worker; sets `Wavailability` |

The UI already has the drawers and buttons for these in preview mode (Details.jsx / Reviews.jsx). Wire them to the
dispatcher. Add a create/edit quotation form to `AdminForms.jsx`, following `ScheduleInspectionDialog`.

### Phase 7 — Blocked features, with proposed defaults (each needs your approval before it is built)

| Feature | Decision | Proposed default |
|---|---|---|
| Create project from quotation (ADM-005) | BD-15 | Only from an `Accepted` quotation that has no project yet; admin picks the leader (Active engineer) and dates; status `In progress`, 0%; the work request stays `Approved` |
| Update project (ENG-001, admin part) | BD-15 | Admin may change the leader, target date and status (`In progress`/`On hold`/`Completed`); `Completed` sets the actual end date |
| Decide supplier offer (ADM-013) | BD-16 | Accepting one offer rejects the other `Submitted` offers on that request and sets the request to `Awarded`; only before or on the closing date |
| Create transfer (ADM-010) | BD-02 | Types: `Warehouse to Project`, `Project to Project`, `Project to Warehouse`; status `Pending` |
| Approve / advance transfer (ADM-011) | BD-03 | `Pending → Approved → Completed`; stock moves once, on `Completed`, in one transaction (source must have the quantity) |
| PMR status (ADM-017) | BD-14 | `Pending → Approved/Rejected → Fulfilled`, independent of transfers |
| Record supplier payment (ADM-014) and Reject | BD-01 | Recorded as `Pending` with `Admin_id` = recording admin; verifying or rejecting overwrites `Admin_id` with the deciding admin and sets `Verification_date` |
| Job applications | BD-06 | New `JobApplication` table (name, email, phone, position, skills, years, status, date); admin Accept creates a Pending staff account via the existing `createAccount`; Reject marks it rejected; delete after 12 months |
| Department permissions | BD-10 | Keep the current rule (Finance admins see Finance only); every other admin has full access |

### Phase 8 — Client payments (approved schema change)

- Migration `drizzle/0001_client_payments.sql`:
  - Drop NOT NULL on `Payment.Supplier_offer_id`.
  - Update `schema.ts` and `schema.txt` to match.
  - Update the parity proof in `npm run verify:schema`.
- A CHECK cannot look at another table, so the server enforces the rule:
  - `POST /payments` with `kind: "client"` writes `Payment` (no offer) and its `PaymentProject` row in one transaction.
  - `kind: "supplier"` requires a supplier offer.
- `GET /payments` gains a `kind` filter. Supplier scoping stays as it is; supplier payments still need an offer.
- Frontend:
  - The Finance section shows client and supplier payments separately.
  - Add a record-payment form (status `Pending`, then Verify).
- Depends on the BD-01 default from Phase 7.

### Phase 9 — Reports and staff creation

- Reports work from the Phase 5 data client-side. A server summary `GET /reports/summary` (ADM-021) is
  added only if the page is too slow with 100-row pages (BD-09).
- Staff creation form for `POST /accounts/staff`, only after BD-10 approval.

### Order

Phase 5 → 6 → approve the Phase 7 defaults → 7 → 8 → 9. Phases 5 and 6 can start now.

## Verification

For each phase:
- **Backend:**
  - `npm run typecheck` and `npx vitest run` in `backend/`.
  - Add integration tests to `admin-lists`, `admin-writes` and `role-scoping` for new lists, writes, 403/404/409/422 cases and transaction rollback.
- **Frontend:** `node --test $(git ls-files '*.test.js')`, extending `apiWorkspace.test.js` for the new mappings and dispatcher cases.
- **Data:**
  - Extend `scripts/seed-bulk.ts` for any new table or kind, such as job applications and client payments.
  - `npm run db:counts` shows 10+ rows per table.
- **Browser:** sign in as the admin and open each section:
  - It shows real rows.
  - Each new action persists after a reload.
  - Blocked actions still say "not available yet" until their phase ships.
