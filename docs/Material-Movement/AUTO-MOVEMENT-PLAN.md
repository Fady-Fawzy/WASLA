# Automatic Material Movement — Implementation Plan

| | |
|---|---|
| **Status** | Revised design · **implementation not started** |
| **Base branch** | `Supplier` (head `9a021d2`), work branch `material-auto-movement` |
| **Date** | 2026-12-09 |
| **Hard constraint** | **No database change.** No new tables, columns, constraints, indexes or relationships. Everything runs on the 29 existing tables exactly as `schema.txt` defines them. |
| **Scope** | Backend logic and API (`backend/src/modules/`), Admin and Engineer portals, demo store |

---

## 1. Objective

Every material movement between warehouses and projects is **prepared by the system**. People only **approve or reject** movements.

| Situation | The system prepares | Reviewed by |
|---|---|---|
| A project raises a material request and the warehouse holds the material | **Warehouse → Project** movement | Super Admin, Material Admin |
| A closed project still holds unconsumed material, and an active project has open demand for the **same material code** | **Project → Project** movement | Super Admin, Material Admin |
| A closed project still holds unconsumed material and no project needs it | **Project → Warehouse** movement | Super Admin, Material Admin |

- **Visibility.** Only the **Super Admin** and **Material Admin** see or act on movements. The General Admin, Suppliers, Clients and Workers have no access. `requireAdminType("material")` already enforces this, because the Super Admin always passes it and the General Admin never does.
- **Ordering.** Surplus on a closed project goes to projects that need it first. Only the remainder returns to a warehouse.

### Non-goals
- Warehouse → Warehouse transfers. The existing rule allows at most one warehouse per transfer.
- Automatic supplier purchasing for shortages.
- Any schema change. Where the schema has no place for something, the design either derives it or accepts the limitation; §8 lists every one.

---

## 2. Core Design: Live Suggestions, Recorded on Decision

The schema has two hard limits:
- `MaterialTransfer.Admin_id` is `NOT NULL`, so a transfer row cannot exist without an administrator.
- There is no column that links a transfer to a project material request.

The design therefore splits the work in two:

1. **Suggestions are computed live, not stored.** On every read, the system derives the movements that should happen from data that already exists: open requests, warehouse stock, closed projects' remaining stock, and the transfers already recorded. A suggestion appears in the Material Admin's queue the moment the data calls for it, and disappears the moment it no longer applies (for example, a project is reopened or the stock is gone). Nothing is written until an admin decides.
2. **The decision writes an ordinary transfer** into the existing tables (`MaterialTransfer`, `TransferringDetails`, `TransferredMaterials`):
   - **Approve** → a transfer with `MTstatus = 'Approved'` and `Admin_id` = the approving admin. That is a truthful record, since that admin authorised the movement. Stock moves when it is **Completed** through the existing endpoint (decision D1 = two steps).
   - **Reject** → a transfer with `MTstatus = 'Rejected'` and `Admin_id` = the rejecting admin. The decision is kept, and the engine stops suggesting that movement.

From the admin's point of view nothing changes: pending automatic movements appear by themselves, each with *Approve* and *Reject*.

---

## 3. Definitions (all derived; nothing stored)

Quantities are compared per **material code** in integer thousandths, which matches `NUMERIC(18,3)` exactly.

| Term | Derivation from existing tables |
|---|---|
| **Committed transfer** | `MTstatus IN ('Pending','Approved')`: recorded but not yet moved. `Pending` only occurs for manual transfers |
| **Warehouse available-to-promise** `ATP(w,c)` | `WarehouseMaterial.Available_Quantity` − Σ committed quantities of `c` leaving `w` (type `Warehouse to Project`) |
| **Closed-project surplus** `S(p,c)` | For `Pstatus = 'Completed'`: `Allocated − Consumed` − Σ committed quantities of `c` leaving `p` |
| **Inbound to a project** | Transfer lines with `Destination_project = p`, status `Approved`/`Completed`, dated on or after the earliest non-rejected request of `p` for that code |
| **Covered / delivered** per request line | Inbound quantities allocated **first-in-first-out** to `p`'s non-rejected request lines for `c`, ordered by `PMRdate`, then `PMR_ID`. *Covered* counts `Approved` + `Completed`; *delivered* counts `Completed` only |
| **Open demand** | `Requested − Covered`, for requests of `In progress` projects whose status is not `Rejected`/`Fulfilled` |
| **Shortage** | Open demand that no suggestion can source |

### 3.1 Priority between competing requests
`PMRpriority` (Urgent > High > Normal > Low), then `PMRneeded_by_date` ascending, then `PMRdate` ascending, then `PMR_ID` ascending.

### 3.2 Source order for each unit of demand
1. **Closed-project surplus first** (Project → Project). This clears stranded stock and avoids a round trip through a warehouse.
2. **Warehouse stock next** (Warehouse → Project). A single warehouse that covers the whole line is preferred: the highest ATP, ties going to the lowest `WAR_ID`. Otherwise the line is split from the highest ATP down.
3. **The remainder is a shortage**, shown on the request.
4. **Surplus that no demand takes** → Project → Warehouse, to the warehouse that last supplied that code to that project, falling back to the lowest `WAR_ID` (D4).

### 3.3 Rejected decisions are respected
A suggestion is **not** offered again when a `Rejected` transfer already records the same decision:
- **Warehouse → Project:** same warehouse, destination project and code, dated on or after the request. The engine tries the next warehouse instead, or reports a shortage.
- **Project → Project:** same source project, destination project and code. The engine tries the next needy project, then the warehouse.
- **Project → Warehouse:** same source project and code. The stock stays on the closed project, flagged *surplus awaiting decision*.

---

## 4. Workflows

### 4.1 Engineer raises a request (unchanged API)
`POST /api/v1/project-material-requests` works exactly as today. The new request immediately becomes open demand, and the next read of the suggestions queue includes the movements that serve it. No extra write is needed.

### 4.2 A project is closed (unchanged API)
`PATCH /api/v1/projects/:projectId` with `status: "Completed"` works exactly as today. From then on, the project's remaining stock is surplus, and the queue shows its Project → Project and Project → Warehouse suggestions.

**Reopening** a project makes its surplus suggestions vanish automatically, because the project is no longer `Completed`. Nothing needs cancelling, and movements already `Approved` stand.

### 4.3 Admin decides
| Action | Writes | Effect |
|---|---|---|
| **Approve** suggestion | `MaterialTransfer` (`Approved`, `Admin_id` = admin, `MTtype` per direction) + `TransferringDetails` + `TransferredMaterials` | Quantity is committed. ATP/surplus fall, and the request line counts it as *covered* |
| **Reject** suggestion | The same three rows with `MTstatus = 'Rejected'` | The decision is recorded, and §3.3 rules apply |
| **Complete** (existing `PATCH /material-transfers/:mtId/status`) | Existing stock movement | Then the destination project's requests are refreshed (§4.4) |
| Reject a whole request (existing, `Rejected` only) | `PMRstatus = 'Rejected'` | Its open demand disappears from the queue |

**Safety on approval.** Inside the approval transaction the engine takes a transaction-scoped advisory lock per material code, in sorted order, recomputes the suggestion, and compares it with what the admin saw (the client sends the lines it displayed). If anything changed, the response is `409 SUGGESTION_CHANGED` and the UI reloads the queue. The existing guarded `UPDATE`s at completion still make a negative balance impossible.

### 4.4 Request status is maintained automatically (existing values)
After a suggestion is approved and after a transfer is completed, the destination project's requests are re-derived:
- **`Approved`**: every line fully *covered*.
- **`Fulfilled`**: every line fully *delivered*.
- **`Pending`**: anything less.

Manual *Approve* and *Mark fulfilled* on requests are removed. Manual *Reject* stays.

---

## 5. Database: How the Existing Tables Are Used

**No DDL, no migration, no change to `schema.txt`, `schema.ts`, `relations.ts` or `verify-schema.ts`.**

| Table / column | Use |
|---|---|
| `MaterialTransfer.MTtype` | `Warehouse to Project` / `Project to Project` / `Project to Warehouse` (existing literals) |
| `MaterialTransfer.MTstatus` | `Approved` / `Rejected` / `Completed` for automatic movements; `Pending` only for manual ones (existing literals) |
| `MaterialTransfer.Admin_id` | The admin who **approved or rejected** an automatic movement, or who **created** a manual one |
| `MaterialTransfer.MTdate` | Decision time; also orders inbound transfers for the FIFO coverage |
| `TransferringDetails`, `TransferredMaterials` | Unchanged meaning |
| `ProjectMaterialRequest.PMRstatus` | `Pending` / `Approved` / `Fulfilled` maintained by the system; `Rejected` by an admin |
| `ProjectStock`, `WarehouseMaterial` | Read for ATP and surplus; written only by the existing completion code |

---

## 6. Backend Design

### 6.1 New module `backend/src/modules/material-movement/`
| File | Responsibility |
|---|---|
| `allocation.ts` | **Pure functions**, no database: demand ordering, warehouse picking, surplus distribution, FIFO coverage, suggestion keys |
| `movement.queries.ts` | Read queries: open requests and lines, ATP per warehouse and code, surplus per closed project, inbound transfer lines, rejected decisions |
| `movement.service.ts` | `computeSuggestions(db)`, `decideSuggestion(db, actor, key, expectedLines, decision)`, `refreshProjectRequests(tx, projectIds)`, `requestCoverage(db, projectIds)` |
| `movement.routes.ts` | HTTP routes (§6.3) |
| `README.md` | Module contract |

```ts
// allocation.ts — quantities in integer thousandths
export type Qty = number;
export interface DemandLine { pmrId: number; projectId: number; code: string; open: Qty;
  priority: "Urgent" | "High" | "Normal" | "Low"; neededBy: string; requestedOn: string }
export function compareDemand(a: DemandLine, b: DemandLine): number;
export function pickWarehouses(need: Qty, atp: { warehouseId: number; atp: Qty }[]):
  { picks: { warehouseId: number; quantity: Qty }[]; shortage: Qty };
export function fifoCoverage(lines: { pmrId: number; requested: Qty }[], inbound: Qty): Map<number, Qty>;
export function planMovements(input: PlanInput): Suggestion[];   // the whole §3.2/§3.3 algorithm

export interface Suggestion {
  key: string;            // deterministic, e.g. "WP:w3:p7:pmr12", "PP:p3:p7", "PW:p3:w1"
  type: "Warehouse to Project" | "Project to Project" | "Project to Warehouse";
  sourceProjectId: number | null; destinationProjectId: number | null; warehouseId: number | null;
  lines: { materialCode: string; quantity: number }[];
  reason: { kind: "request"; pmrIds: number[] } | { kind: "closing"; projectId: number };
}
```

### 6.2 Changes to existing code (no change to any table)
| File | Change |
|---|---|
| `material-transfers/material-transfers.repository.ts` | After `Completed`, call `refreshProjectRequests` for the destination project. Completion also checks the destination project is still `In progress` (`409 TRANSFER_DESTINATION_INACTIVE`). Manual creation checks ATP (`409 INSUFFICIENT_STOCK`) |
| `material-requests/project-material-requests.repository.ts` | The list DTO gains per-line `coveredQuantity`, `deliveredQuantity` and `shortageQuantity` (derived). The status change accepts `Rejected` only |
| `material-requests/project-material-requests.routes.ts` | `statusBody` → `z.enum(["Rejected"])` |
| `routes/index.ts` | Mount `/material-movements` |
| `projects`, `inventory` | **No change** |

### 6.3 API (under `/api/v1`)
| Method & path | Purpose | Access |
|---|---|---|
| `GET /material-movements/suggestions` | Live queue: suggestions, shortages, and surplus awaiting decision | Super / Material Admin |
| `POST /material-movements/suggestions/decision` | Body `{ key, decision: "Approve" \| "Reject", lines }`. Returns the recorded transfer. `409 SUGGESTION_CHANGED` / `409 SUGGESTION_NOT_FOUND` | Super / Material Admin |
| `GET /project-material-requests` | Adds the coverage fields | unchanged |
| `PATCH /project-material-requests/:pmrId/status` | `Rejected` only | Super / Material Admin |
| `PATCH /material-transfers/:mtId/status` | Unchanged contract; adds request refresh and destination check | Super / Material Admin |

### 6.4 Performance
The queue is computed from a handful of set-based queries: open request lines, warehouse stock, closed-project stock, committed transfer lines, and rejected decisions. It then runs in memory. For the current data sizes (hundreds of rows) this is milliseconds. If it ever becomes slow, the first remedy is caching per request cycle, not schema changes.

---

## 7. Frontend Changes

| Area | File(s) | Change |
|---|---|---|
| Admin → Material Transfers | `pages/admin/Modules.jsx` (`TransfersModule`), `Reviews.jsx`, `Details.jsx`, `operations.js` | A new **Suggested movements** section above the existing queue. Each card shows the direction, source and destination, lines, why (*request PMR-12* / *project PR-3 closed*), and *Approve* / *Reject* with confirmation. Shortages and *surplus awaiting decision* are listed beneath |
| Admin → Project Material Requests | `Modules.jsx` (`RequestDecision`, `REQUEST_NEXT`, `REQUEST_CONFIRM`) | Per-line covered / delivered / shortage. Reject only |
| Admin → Overview | `OverviewPanels.jsx` | *Pending transfers* KPI also counts suggestions |
| Engineer portal | `EngineerSections.jsx`, `EngineerDetails.jsx` | Per-line request status: *Awaiting approval* / *In transit* / *Delivered* / *Shortage* (D5) |
| Services | `services/domains/inventoryService.js`, `services/api/mappers.js`, `pages/admin/apiWorkspace.js`, `AdminPage.jsx` | Suggestions list and decision calls, plus the coverage fields |
| Demo mode | `services/demo/schemaDemoStore.js` | Uses the same pure `allocation` rules, so demo and server agree |
| Navigation | `pages/admin/navigation.js` | Update the legacy *material surplus* message |

---

## 8. Limitations Accepted to Keep the Schema Unchanged

| # | Limitation | Why | Impact |
|---|---|---|---|
| L1 | An approved transfer does not record that it was suggested by the system; it looks like any transfer the admin created | No origin column | The UI labels automatic suggestions *before* the decision. History shows the approving admin |
| L2 | The link from a transfer to the exact request it serves is **derived** (FIFO by project, code and date), not stored | No link table | If a manual transfer is sent to a project, it counts toward that project's open requests. That is usually right, since the material arrived |
| L3 | A rejection's **reason** is not stored | No note column | The UI asks for confirmation only |
| L4 | Pending suggestions reserve nothing until approved | Nothing is written before a decision | A newer *Urgent* request can take stock that an older *Normal* one would have got. This is the intended priority rule, and approval re-checks it under a lock |
| L5 | No timestamp for when an admin approved vs. completed | `MTdate` holds the decision time only | Completion time is not shown |

---

## 9. Edge Cases

| Case | Handling |
|---|---|
| Two admins approve overlapping suggestions at once | Advisory locks per code plus recompute-and-compare: the second gets `409 SUGGESTION_CHANGED` |
| Stock changes between approval and completion | The existing guarded completion returns `409 INSUFFICIENT_STOCK`, and nothing moves |
| The destination project is closed or on hold before completion | `409 TRANSFER_DESTINATION_INACTIVE` |
| A project is closed, reopened and closed again | Suggestions are recomputed each time. Committed movements are subtracted, so nothing is duplicated |
| Consumption is logged on a closed project | Already impossible (`assertProjectInProgress`) |
| A request is rejected after partial coverage | Its share of inbound material flows (FIFO) to the project's later requests for the same code |
| No warehouse exists when surplus must return | The suggestion is not produced. The surplus shows *no warehouse available* |

---

## 10. Testing

**Unit** (`backend/tests/unit/material-allocation.test.ts`): priority order; single-warehouse preference and split; surplus-before-warehouse; remainder to the return warehouse; FIFO coverage; rejected decisions skipped; 3-decimal precision.

**Integration** (`backend/tests/integration/material-movement.test.ts`):
1. A request with stock → one Warehouse → Project suggestion. The General Admin, Supplier, Client and Worker get `403`.
2. Approve → an `Approved` transfer with the approver as `Admin_id`, and the suggestion is gone. Complete → stock moves once, and the request becomes `Fulfilled`.
3. Two requests compete for limited stock → the higher priority one is served, and the other shows a shortage.
4. Closing with surplus and a needy project → Project → Project suggestion, with the remainder Project → Warehouse.
5. Rejecting a Project → Project suggestion → the next project, or the warehouse, is suggested instead.
6. Reopening removes the surplus suggestions.
7. Concurrent approvals → exactly one succeeds, and the other gets `409 SUGGESTION_CHANGED`.
8. A destination made inactive before completion → `409`, and nothing moves.
9. `npm run verify:schema -- --live` still reports **29 tables / 151 columns**, proving the schema is untouched.

Plus the existing suites, the frontend tests and build, and a browser walkthrough with Material Admin, General Admin and engineer accounts.

---

## 11. Delivery Plan

| Phase | Deliverable | Exit criteria |
|---|---|---|
| **1** | `allocation.ts` + unit tests | All allocation rules covered |
| **2** | `movement.queries.ts` + `movement.service.ts` + routes | Integration tests 1–8 pass |
| **3** | Changes to transfers and requests (refresh, Reject-only, coverage DTO) | Existing suites green, and the schema check still reports 29/151 |
| **4** | Frontend (admin, engineer, demo store) | Frontend tests, build and browser walkthrough pass |

One commit per phase on `material-auto-movement`. **Nothing is merged into `main` without the owner's explicit instruction.**

---

## 12. Decisions

| ID | Decision | Status |
|---|---|---|
| D0 | No database change; work on the existing schema | **Owner instruction** |
| D1 | Two steps: Approve, then Complete on receipt | Accepted |
| D2 | When a project requests, active projects' surplus is not a source; only closed projects' surplus is | Accepted |
| D3 | A shortage is flagged, not purchased automatically | Accepted |
| D4 | Surplus returns to the warehouse that last supplied that code to that project, else the lowest `WAR_ID` | Accepted |
| D5 | Engineers see their request lines' status, not the movement queue | Accepted |
| D6 | Manual *New transfer* stays for Super / Material Admin | Accepted |
| D7 | **New:** closed-project surplus is used **before** warehouse stock to serve open demand | Proposed: confirm |
