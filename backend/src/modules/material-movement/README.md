# Module: `material-movement`

- **Spec:** `docs/Material-Movement/IMPLEMENTATION-CONTRACT.md` (binding) and `AUTO-MOVEMENT-PLAN.md` (rationale)
- **Endpoints:** `GET /material-movements/suggestions`, `POST /material-movements/suggestions/decision`
- **Owned Database Tables:** none. Reads `ProjectMaterialRequest(+Material)`, `WarehouseMaterial`, `ProjectStock`, `Project`, `Warehouse`, `MaterialTransfer`, `TransferringDetails`, `TransferredMaterials`. Writes a transfer (the three transfer tables) on a decision, and `PMRstatus` on a refresh. No schema change.
- **Access:** Super Admin and Material Admin (`requireRole("Administrator")` + `requireAdminType("material")`); everyone else, the General Admin included, gets `403`.

## How it works

Suggestions are **computed live, never stored**. Each read derives, from the rows that already exist, the movements that should happen: Warehouse to Project for open requests, Project to Project for the surplus of closed projects, Project to Warehouse for surplus nobody needs. A decision writes an ordinary transfer: **Approve** records an `Approved` transfer with the approver as `Admin_id` (stock moves later, when the existing `PATCH /material-transfers/:id/status` completes it); **Reject** records a `Rejected` one, which the planner then respects.

| File | Responsibility |
|---|---|
| `allocation.ts` | Pure rules, no database: demand order, warehouse picking, surplus-first planner, FIFO coverage, request status step, suggestion keys. Integer thousandths everywhere |
| `movement.queries.ts` | Set-based reads returning plain rows in thousandths. No rules |
| `movement.service.ts` | `computeSuggestions`, `decideSuggestion`, `refreshProjectRequests`, `requestCoverage`, `lockMaterialCodes`, `assertSourceCanGive` |
| `movement.routes.ts` | The two routes, zod `strictObject` body |

## Rules (contract §2 to §5)

- **ATP(w,c)** = `Available_Quantity` minus `Pending`/`Approved` Warehouse to Project lines leaving `w`; **surplus(p,c)** (Completed projects only) = allocated minus consumed minus committed lines leaving `p`. Never below 0.
- **Demand order:** priority (Urgent, High, Normal, Low), needed-by date, request date, request ID, code. Surplus of closed projects first (largest first, ties by project ID), then warehouses (one that covers the whole line, highest ATP, ties lowest ID; otherwise split from the highest down). Unmet quantity is a shortage.
- **Leftover surplus** returns to the warehouse of the latest Completed Warehouse to Project transfer of that code into the project, else the lowest warehouse ID; with no warehouse, or after a rejected Project to Warehouse decision, it is `awaitingDecision`.
- **Rejected decisions** (a `Rejected` transfer) are read as `WP(w,dest,c)` (only when dated on or after the request's date), `PP(src,dest,c)` and `PW(src,c)`.
- **Coverage (FIFO):** inbound lines (`Approved`/`Completed` transfers to a project, dated on or after its earliest non-rejected request for the code) are poured into that project's requests by `(PMRdate, PMR_ID)`. Covered counts Approved and Completed; delivered counts Completed only.
- **Refresh (monotonic):** every line delivered gives `Fulfilled`; a `Pending` request with every line covered gives `Approved`; otherwise unchanged. `Rejected` is never touched.

## Decision safety

`decideSuggestion` runs in one transaction: advisory lock per material code (`pg_advisory_xact_lock(hashtext('wasla:material:' || code))`, ascending order), recompute, then compare. Key missing gives `404 SUGGESTION_NOT_FOUND` (also what the second of two identical simultaneous approvals gets); same key with different lines gives `409 SUGGESTION_CHANGED`. Approving also share-locks the destination (must be In progress, else `409 TRANSFER_DESTINATION_INACTIVE`) and the source project (must still be Completed, else `409 SUGGESTION_CHANGED`). Manual transfers (`createMaterialTransfer`) take the same locks, so they cannot overbook what a suggestion relies on.

## Other changes this feature made

- `material-requests`: administrators can only set `Rejected`; list lines carry `coveredQuantity`, `deliveredQuantity`, `shortageQuantity`.
- `material-transfers`: list is administrators only; manual create checks stock (`409 INSUFFICIENT_STOCK`); Approved and Completed need an In progress destination and refresh its requests; shared row helpers live in `transfer-records.ts`.
