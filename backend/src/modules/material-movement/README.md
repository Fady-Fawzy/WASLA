# Module: `material-movement`

- **Spec:** `docs/Material-Movement/IMPLEMENTATION-CONTRACT.md` (binding) and `AUTO-MOVEMENT-PLAN.md` (rationale)
- **Endpoints:** `GET /material-movements/suggestions`, `POST /material-movements/suggestions/decision`
- **Owned Database Tables:** none. Reads `ProjectMaterialRequest(+Material)`, `WarehouseMaterial`, `ProjectStock`, `Project`, `Warehouse`, `MaterialTransfer`, `TransferringDetails`, `TransferredMaterials`. Writes a transfer (the three transfer tables) on a decision, and `PMRstatus` on a refresh. No schema change.
- **Access:** Super Admin and Material Admin (`requireRole("Administrator")` + `requireAdminType("material")`); everyone else, the General Admin included, gets `403`.

## How it works

Suggestions are **computed live, never stored**. Each read derives, from the rows that already exist, the movements that should happen: one suggestion per open request (`RQ:pmr{id}`) that combines every source serving it (closed-project surplus and warehouses), and Project to Warehouse for surplus nobody needs. A decision writes ordinary transfers, **one per source** (a transfer holds one quantity per material and one source): **Approve** records `Approved` transfers with the approver as `Admin_id` (stock moves later, when the existing `PATCH /material-transfers/:id/status` completes each); **Reject** records `Rejected` ones, which the planner then respects per source.

| File | Responsibility |
|---|---|
| `allocation.ts` | Pure rules, no database: demand order, warehouse picking, surplus-first planner, FIFO coverage, request status step, suggestion keys. Integer thousandths everywhere |
| `movement.queries.ts` | Set-based reads returning plain rows in thousandths. No rules |
| `movement.service.ts` | `computeSuggestions`, `decideSuggestion`, `refreshProjectRequests`, `requestCoverage`, `lockMaterialCodes`, `assertSourceCanGive` |
| `movement.routes.ts` | The two routes, zod `strictObject` body |

## Rules (contract §2 to §5)

- **ATP(w,c)** = `Available_Quantity` minus `Pending`/`Approved` Warehouse to Project lines leaving `w`; **surplus(p,c)** (Completed projects only) = allocated minus consumed minus committed lines leaving `p`. Never below 0.
- **Two passes.** Pass 1 offers closed-project surplus to **every** eligible request (not its own project, no rejected `PP(src,dest,c)`): each line takes from the largest surplus first (ties by project ID), up to its open quantity and the project's full current surplus. The surplus is not reserved between requests, so two cards can offer the same bag; whichever is approved first commits it (the Approved transfer reduces the surplus), and the others change on the next live read (a stale approval gets `409 SUGGESTION_CHANGED`). Pass 2 fills what is still open from warehouses in the demand order (priority, needed-by date, request date, request ID, code): one that covers the whole line, highest ATP, ties lowest ID; otherwise split from the highest down. Unmet quantity is a shortage.
- **One suggestion per request.** Its `sources` list projects first (by ID) then warehouses (by ID), each with its own lines; `lines` are the per-code totals. `type` is the source's type, or `Combined to Project` when there are several; `sourceProjectId` and `warehouseId` are filled only for a single source. Project to Warehouse suggestions carry their one source too.
- **Leftover surplus** is the part of a closed project's surplus that no open request could use: `surplus - min(surplus, total open quantity of eligible demand lines of that code)`. It returns to the warehouse of the latest Completed Warehouse to Project transfer of that code into the project, else the lowest warehouse ID; with no warehouse, or after a rejected Project to Warehouse decision, it is `awaitingDecision`.
- **Rejected decisions** (a `Rejected` transfer) are read as `WP(w,dest,c)` (only when dated on or after the request's date), `PP(src,dest,c)` and `PW(src,c)`.
- **Coverage (FIFO):** inbound lines (`Approved`/`Completed` transfers to a project, dated on or after its earliest non-rejected request for the code) are poured into that project's requests by `(PMRdate, PMR_ID)`. Covered counts Approved and Completed; delivered counts Completed only.
- **Refresh (monotonic):** every line delivered gives `Fulfilled`; a `Pending` request with every line covered gives `Approved`; otherwise unchanged. `Rejected` is never touched.

## Decision safety

`decideSuggestion` runs in one transaction: advisory lock per material code (`pg_advisory_xact_lock(hashtext('wasla:material:' || code))`, ascending order), recompute, then compare. Key missing gives `404 SUGGESTION_NOT_FOUND` (also what the second of two identical simultaneous approvals gets); same key with different totals or different `sources` (the body must carry the `sources` the admin saw) gives `409 SUGGESTION_CHANGED`. Approve records one `Approved` transfer per source and returns `{ transfers: [...] }`; Reject records one `Rejected` transfer per source. Approving also share-locks the destination (must be In progress, else `409 TRANSFER_DESTINATION_INACTIVE`) and every source project (must still be Completed, else `409 SUGGESTION_CHANGED`). Manual transfers (`createMaterialTransfer`) take the same locks, so they cannot overbook what a suggestion relies on.

## Other changes this feature made

- `material-requests`: administrators can only set `Rejected`; list lines carry `coveredQuantity`, `deliveredQuantity`, `shortageQuantity`.
- `material-transfers`: list is administrators only; manual create checks stock (`409 INSUFFICIENT_STOCK`); Approved and Completed need an In progress destination and refresh its requests; shared row helpers live in `transfer-records.ts`.
