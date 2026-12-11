# Automatic Material Movement: Implementation Contract

This is the binding contract for implementing [AUTO-MOVEMENT-PLAN.md](AUTO-MOVEMENT-PLAN.md). The backend and the frontend are built in parallel against **this** document. Where the plan and this contract differ, the contract wins.

---

## 0. Absolute prohibitions (database)

The database schema is frozen. Violating any of these is a failed task.

- **Do not create, edit or delete** anything in `backend/src/db/` (`schema.ts`, `relations.ts`, `auth-schema.ts`, `index.ts`), `backend/drizzle/` (SQL or `meta/`), `schema.txt`, `backend/scripts/verify-schema.ts` or `backend/drizzle.config.ts`.
- **Do not run** `db:generate`, `db:migrate`, `drizzle-kit` in any form, `db:push`, or any DDL (`CREATE`, `ALTER`, `DROP`, `TRUNCATE` outside the existing test fixtures) against any database.
- **Do not connect to `wasla_dev`.** Integration tests use `TEST_DATABASE_URL` (`wasla_test`) only, through the existing fixtures.
- Row data may change (inserts and updates through the application, test fixtures). Structure may not.
- After the work, `npm run verify:schema -- --live` must still report **29 tables / 151 columns**.

**Other rules:** do not commit, push or switch branches. Stay on `material-auto-movement`. Touch only the files of your own area (§6).

---

## 1. Vocabulary (existing literals only)

- `MTtype`: `"Warehouse to Project"` | `"Project to Project"` | `"Project to Warehouse"`
- `MTstatus`: `"Pending"` | `"Approved"` | `"Rejected"` | `"Completed"`
- `PMRstatus`: `"Pending"` | `"Approved"` | `"Rejected"` | `"Fulfilled"`
- `PMRpriority`: `"Urgent"` > `"High"` > `"Normal"` > `"Low"`
- `Pstatus`: `"In progress"` | `"On hold"` | `"Completed"`

All quantity arithmetic is done in **integer thousandths**: `Math.round(Number(x) * 1000)`. API values are numbers with at most 3 decimals: `thousandths / 1000`.

---

## 2. Derived quantities

| Name | Definition |
|---|---|
| **Committed transfer** | A transfer with `MTstatus IN ('Pending','Approved')` |
| `ATP(w,c)` | `WarehouseMaterial.Available_Quantity(w,c)` − Σ quantities of code `c` on committed transfers of type `Warehouse to Project` with `Involved_warehouse_id = w`. Never below 0 |
| `surplus(p,c)` | Only for `Pstatus = 'Completed'`: `Allocated − Consumed` − Σ quantities of `c` on committed transfers with `Source_project = p`. Never below 0 |
| **Inbound(p,c)** | Transfer lines of code `c` on transfers with `Destination_project = p` and `MTstatus IN ('Approved','Completed')`, counted only when `MTdate::date >= ` the earliest `PMRdate` of `p`'s non-`Rejected` requests that contain `c` |
| **Coverage (FIFO)** | For project `p` and code `c`, order `p`'s non-`Rejected` request lines for `c` by `(PMRdate, PMR_ID)`. Pour the inbound total into them in that order, each line taking at most its requested quantity. *Covered* pours the `Approved + Completed` inbound; *delivered* pours the `Completed` inbound only |
| **Open demand** of a line | `requested − covered`, only when the PMR status is `Pending` or `Approved` **and** its project is `In progress`; otherwise 0 |

---

## 3. The planner (pure function, deterministic)

Input: open demand lines, `ATP`, `surplus`, rejected decisions and warehouses. Output: `{ suggestions, shortages, awaitingDecision }`.

### 3.1 Order of demand
Sort the open-demand lines by:
1. Priority rank (Urgent=0, High=1, Normal=2, Low=3), ascending
2. `PMRneeded_by_date`, ascending
3. `PMRdate`, ascending
4. `PMR_ID`, ascending
5. `materialCode`, ascending

### 3.2 Serving each line, in that order (the pools shrink as they are used)
1. **Closed-project surplus first:** candidates `p` with `surplus(p,c) > 0`, `p ≠ destination`, and no rejected `PP(p, dest, c)` decision. Order by surplus descending, then `P_ID` ascending. Take as much as possible from each in turn.
2. **Warehouses next:** candidates `w` with `ATP(w,c) > 0` and no rejected `WP(w, dest, c)` decision dated on or after this request's `PMRdate`.
   - If any candidate has `ATP ≥ remaining`, take everything from the one with the highest ATP (ties: lowest `WAR_ID`).
   - Otherwise take from candidates in ATP-descending order (ties: lowest `WAR_ID`) until the line is met or the candidates run out.
3. **Anything still unmet** becomes a shortage: `{ pmrId, projectId, materialCode, quantity }`.

### 3.3 Leftover surplus, for each `(p,c)` with `surplus > 0` after §3.2, by `P_ID` then code
1. If a rejected `PW(p, c)` decision exists → `awaitingDecision { projectId: p, materialCode: c, quantity, reason: "rejected" }`.
2. Otherwise choose the **return warehouse**: the `Involved_warehouse_id` of the latest `Completed` `Warehouse to Project` transfer into `p` that contains `c` (by `MTdate` descending, then `MT_ID` descending). Fall back to the lowest `WAR_ID` in `Warehouse`. If no warehouse exists at all → `awaitingDecision { ..., reason: "no-warehouse" }`.
3. Otherwise → a `PW` allocation.

### 3.4 Rejected decisions
A rejected decision is any transfer with `MTstatus = 'Rejected'`. It is read from `TransferringDetails` and `TransferredMaterials`:
- `WP(w, dest, c)`: type `Warehouse to Project`, with `MTdate::date` kept for the date test in §3.2
- `PP(src, dest, c)`: type `Project to Project`
- `PW(src, c)`: type `Project to Warehouse`

### 3.5 Grouping allocations into suggestions
Quantities of the same code within one suggestion are summed.

| Type | Key | Groups by | `reason` |
|---|---|---|---|
| Warehouse to Project | `WP:w{W}:p{DEST}:pmr{ID}` | warehouse + request | `{ kind: "request", pmrIds: [ID] }` |
| Project to Project | `PP:p{SRC}:p{DEST}` | source + destination | `{ kind: "closing", projectId: SRC, pmrIds: [sorted unique] }` |
| Project to Warehouse | `PW:p{SRC}:w{W}` | source + warehouse | `{ kind: "closing", projectId: SRC, pmrIds: [] }` |

- `priority` = the highest priority among the demand lines the suggestion serves; `null` for `PW`.
- Lines are sorted by `materialCode`.
- Suggestions are sorted by priority rank (`null` last), then `key`.

---

## 4. HTTP API (under `/api/v1`, cookie session, existing error format)

### 4.1 `GET /material-movements/suggestions`
**Access:** `requireRole("Administrator")` + `requireAdminType("material")`. That admits the Material Admin and the Super Admin; the General Admin gets `403`, and every other role gets `403`.

Response `200`:
```json
{
  "suggestions": [{
    "key": "WP:w1:p3:pmr7",
    "type": "Warehouse to Project",
    "sourceProjectId": null,
    "destinationProjectId": 3,
    "warehouseId": 1,
    "lines": [{ "materialCode": "CM-042", "quantity": 12.5 }],
    "reason": { "kind": "request", "pmrIds": [7] },
    "priority": "High"
  }],
  "shortages": [{ "pmrId": 7, "projectId": 3, "materialCode": "ST-016", "quantity": 4 }],
  "awaitingDecision": [{ "projectId": 5, "materialCode": "CM-042", "quantity": 2, "reason": "rejected" }]
}
```

### 4.2 `POST /material-movements/suggestions/decision`
**Access:** same as §4.1.

Body (strict):
```json
{ "key": "WP:w1:p3:pmr7", "decision": "Approve", "lines": [{ "materialCode": "CM-042", "quantity": 12.5 }] }
```
- `decision` is `"Approve"` or `"Reject"`.
- `lines` are the lines the admin saw.

Inside **one transaction**:
1. `SELECT pg_advisory_xact_lock(hashtext('wasla:material:' || code))` for each code in `lines`, in ascending code order.
2. Recompute the planner inside the transaction.
3. If the key is absent → `404 SUGGESTION_NOT_FOUND`. If the lines differ (codes or thousandths) → `409 SUGGESTION_CHANGED`.
4. Insert `MaterialTransfer` with `MTdate = now`, `MTstatus = "Approved"` or `"Rejected"`, `MTtype = type` and `Admin_id = the signed-in admin`. Then insert `TransferringDetails` (the ends per type, as in the existing `TYPE_ENDS`) and the `TransferredMaterials` lines.
5. On Approve with a destination project → **refresh that project's requests** (§5).

Response `201`: the existing `MaterialTransferDto` (same shape `listMaterialTransfers` returns). Validation errors → `422`, per the existing `validateRequest`.

### 4.3 Changed existing endpoints
| Endpoint | Change |
|---|---|
| `GET /project-material-requests` | Every item line gains `coveredQuantity`, `deliveredQuantity` and `shortageQuantity` (numbers; shortage is this line's sum in the planner's `shortages`; 0 when none). Engineers' scoping is unchanged |
| `PATCH /project-material-requests/:pmrId/status` | Body `{ status: "Rejected" }` only. Any other value → `422`. Rejecting still requires the request to be `Pending`, as today (`409 REQUEST_STATUS_CONFLICT` otherwise). No stock moves |
| `GET /material-transfers` | **Administrators only** (Material/Super). Engineers now get `403` (D5) |
| `POST /material-transfers` (manual) | Inside a transaction with the code locks from §4.2. Warehouse source: each line needs `ATP ≥ quantity`. Project source: each line needs `Allocated − Consumed − committed outbound ≥ quantity`. Otherwise `409 INSUFFICIENT_STOCK`. Still created `Pending` with `Admin_id` = creator |
| `PATCH /material-transfers/:mtId/status` | On `Approved` and `Completed`, if `Destination_project` is set and that project is not `In progress` → `409 TRANSFER_DESTINATION_INACTIVE`. After `Completed` → refresh the destination project's requests (§5) |

---

## 5. Request status refresh (monotonic)

For project `p`, compute coverage for every non-`Rejected` request. Then, for each request whose status is `Pending` or `Approved`:
- If every line has `delivered ≥ requested` → `Fulfilled`.
- Else, if the status is `Pending` and every line has `covered ≥ requested` → `Approved`.
- Otherwise leave it unchanged.

The refresh never downgrades a status and never touches `Rejected`.

---

## 6. Areas and file ownership

### Backend agent: owns `backend/src/modules/**`, `backend/src/routes/index.ts` and `backend/tests/**`
- New: `backend/src/modules/material-movement/allocation.ts` (pure §3 planner + FIFO), `movement.queries.ts`, `movement.service.ts`, `movement.routes.ts`, `README.md`.
- Modify: `material-transfers/*`, `material-requests/*`, `routes/index.ts`, plus the existing tests that encode the old behaviour (manual PMR Approve/Fulfilled, engineers listing transfers).
- New tests: `backend/tests/unit/material-allocation.test.ts` and `backend/tests/integration/material-movement.test.ts`, covering the plan's §10 scenarios 1–9.

### Frontend agent: owns `frontend/src/**`
- Implements against §4 exactly.
- Demo mode: `frontend/src/services/demo/` gets a **JavaScript port of the §3 planner and §5 refresh**, so demo and server behave the same, plus seed data that shows at least one suggestion of each type.
- UI per plan §7. Engineers see line status:
  - `delivered ≥ requested` → *Delivered*
  - `covered ≥ requested` → *In transit*
  - `shortage > 0` → *Shortage*
  - otherwise → *Awaiting approval*

Neither agent edits the other's area, `docs/` or anything in §0.
