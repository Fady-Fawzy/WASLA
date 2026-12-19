# Frontend Deduplication & Grouped Views — Handoff Summary (`ForCLaude.md`)

## 1. Objective & Scope
Restructured **8 flat table views** across the Admin and Engineer portals so repeated parent entities (projects, warehouses, company material requests, suppliers) are never duplicated across rows as database size grows.

- **Strict constraint honored:** **Frontend-only** (`frontend/src/**`). Zero backend files or API contracts were modified (`git diff -- backend/` is empty; `backend/src/generated/` was pre-existing untracked Prisma output).
- **Pre-existing uncommitted files preserved:**
  - `frontend/src/components/AccountPage.css` (untouched by this work)
  - `frontend/src/pages/admin/AdminPage.jsx` (untouched by this work)
  - `.claude/launch.json` (untouched by this work)
  - User's uncommitted edit in `frontend/src/pages/admin/OverviewPanels.jsx` (`extra={!clientTab && action}` on `<Panel title="Finance overview" ...>`) was preserved.

---

## 2. File Inventory

### New Files Created (22 files)
| View | Pure Data Model | Unit Tests | React UI Component |
| :--- | :--- | :--- | :--- |
| **Project Stock** (`/admin/project-stock`) | `frontend/src/pages/admin/projectStockModel.js` | `frontend/src/pages/admin/projectStockModel.test.js` | `frontend/src/pages/admin/ProjectStock.jsx` |
| **1. Warehouses** (`/admin/warehouses`) | `frontend/src/pages/admin/warehouseModel.js` | `frontend/src/pages/admin/warehouseModel.test.js` | `frontend/src/pages/admin/Warehouses.jsx` |
| **2. Supplier Offers** (`/admin/supplier-offers`) | `frontend/src/pages/admin/supplierOffersModel.js` | `frontend/src/pages/admin/supplierOffersModel.test.js` | `frontend/src/pages/admin/SupplierOffers.jsx` |
| **3. Overview Stock Balances** (`/admin`) | Reuses `warehouseModel.js` + `projectStockModel.js` | Covered above | `frontend/src/pages/admin/StockBalancesGrouped.jsx` |
| **4. Engineer Site Stock** (`/engineer/materials`) | `frontend/src/pages/engineer/engineerSiteStockModel.js` | `frontend/src/pages/engineer/engineerSiteStockModel.test.js` | `frontend/src/pages/engineer/EngineerSiteStock.jsx` |
| **5. Tasks & Assignments** (`/admin/tasks-assignments`) | `frontend/src/pages/admin/tasksModel.js` | `frontend/src/pages/admin/tasksModel.test.js` | `frontend/src/pages/admin/TasksAssignments.jsx` |
| **6. Site Inspections** (`/admin/site-inspections`) | `frontend/src/pages/admin/inspectionsModel.js` | `frontend/src/pages/admin/inspectionsModel.test.js` | `frontend/src/pages/admin/SiteInspections.jsx` |
| **7. Payments & Finance** (`/admin/payments` & `/admin`) | `frontend/src/pages/admin/paymentsModel.js` | `frontend/src/pages/admin/paymentsModel.test.js` | `frontend/src/pages/admin/PaymentsGrouped.jsx` |

### Existing Files Modified
- **Wiring:**
  - `frontend/src/pages/admin/Modules.jsx` — wired `ProjectStock`, `Warehouses`, `TasksAssignments`, `SiteInspections`, and passed `detailed` to `Finance` for `/admin/payments`.
  - `frontend/src/pages/admin/FocusedModules.jsx` — replaced inline `SupplierOffers` with re-export from `./SupplierOffers`.
  - `frontend/src/pages/admin/OverviewPanels.jsx` — replaced flat `Stock balances` table with `<StockBalancesGrouped />` and flat `Finance` tables with `<PaymentsGrouped />` (reconciled `activeTab` across admin role switches, kept `extra={!clientTab && action}`).
  - `frontend/src/pages/engineer/EngineerSections.jsx` — replaced flat `Site stock` table with `<EngineerSiteStock key={projectFilter} ... />`.
- **Styles:**
  - `frontend/src/pages/admin/admin.css` — added `.ad-pstock-*`, `.ad-wh-*`, `.ad-so-*`, `.ad-ovstock-*`, `.ad-pay-*` grouped card, summary KPI strip, responsive `@container` table-to-card, dark-mode token, forced-colors, and reduced-motion rules.
  - `frontend/src/pages/engineer/engineer.css` — added `.en-stock-*` grouped card & filter bar styles for the Engineer portal (`.ws-app`).
- **Separate Drawer Close Animation Attempt (requested mid-session, still reported broken by user):**
  - `frontend/src/components/DashboardUI.jsx`
  - `frontend/src/components/DashboardUI.css`
  - `frontend/src/pages/admin/admin.css` (removed `backdrop-filter: blur(3px)` on `.ad-app dialog::backdrop`)
  - `frontend/src/styles/dashboardPrimitives.css` (removed `backdrop-filter: blur(3px)` on `.ws-app dialog::backdrop`)

---

## 3. Detailed Summary of All 8 Redesigned Views

### 0. Admin — Project Stock (`/admin/project-stock`)
- **Before:** Flat `DataTable` repeating Project name on every material row, showing raw material codes without material names or units.
- **After (`ProjectStock.jsx` + `projectStockModel.js`):**
  - 4-card KPI summary strip (`Projects with stock`, `Material allocations`, clickable `Low or depleted` filter stat, `Average utilization`).
  - Each project appears **once** as a collapsible card (`name`, `PR-*` ref, `<Badge>` status, location/engineer, material count, low/depleted pills, usage bar).
  - Expanding reveals its stock table (`Material` full name + code + unit linking to `open("material", code)`, `Allocated`, `Consumed`, `Remaining`, `Usage` bar, `Status` chip `Healthy / Low / Depleted`), plus permission-gated `Project details` link (`can(profile, "Projects")`).
  - Search (project, ref, location, or material), status filter, stock-level filter, sort (`Project name`, `Most materials`, `Lowest remaining %`, `Highest consumption`), `Expand all / Collapse all`, and optional `"Include projects without stock"` toggle.

### 1. Admin — Warehouses (`/admin/warehouses`)
- **Before:** Two disconnected tables (`Warehouses` + flat `Warehouse available stock` repeating warehouse name per material).
- **After (`Warehouses.jsx` + `warehouseModel.js`):**
  - Unified into one grouped view with 4 KPIs (`Warehouses`, `Material lines`, clickable `Out of stock` filter stat, `Total capacity`).
  - Each warehouse appears **once** as an expandable card with ref, capacity tag, address, phone (clickable `<ContactLink>` placed in expanded subbar to avoid interactive-inside-button nesting), material count, and out-of-stock alerts.
  - Expanding displays `Material` (name + code), `Unit`, `Available quantity`, and `In stock / Out of stock` chip.
  - Search (warehouse/material), stock filter, sort, and `Expand all / Collapse all`.

### 2. Admin — Supplier Offers (`/admin/supplier-offers`)
- **Before:** Multi-material offers flattened into separate rows (`OF-042/ST-016`, `OF-042/CM-042`), repeating offer ref, supplier, CMR, dates, and status; comparison panel disconnected below.
- **After (`SupplierOffers.jsx` + `supplierOffersModel.js`):**
  - Consolidates flattened multi-line rows into **one offer record per `(requestId, offerRef)`** with summed `totalValue` and stacked material lines (`OfferLinesList`).
  - 4 KPIs (`Supplier offers`, clickable `Awaiting review`, `Accepted / Selected`, `Suppliers`).
  - Segmented pill toggle: **`By request`** (groups offers under each `CMR`, with inline `Compare side-by-side` `<OfferComparison>` when `>= 2` distinct offers exist + `Request details` + `Review offers` links) or **`By supplier`** (groups all offers per supplier).
  - Search, status filter, sort, `Expand all / Collapse all`, and optional `"Include requests without offers"` toggle.

### 3. Admin — Overview → Inventory & materials → Stock balances (`/admin`)
- **Before:** Single flat table combining all warehouse and project stock rows with `"—"` placeholders and repeated location names.
- **After (`StockBalancesGrouped.jsx` wired into `OverviewPanels.jsx`):**
  - Split into two clear collapsible sections (**Warehouses** and **Projects**) with quick links to `/admin/warehouses` and `/admin/project-stock`.
  - Preserves `<AnimatedNumber value={...} delta unit={...} suffix={...} hold={dialogOpen} />` for live transfer delta animations.
  - Search, location/attention scope filter, and `Expand all / Collapse all`.

### 4. Engineer Portal — Materials & Stock → Site stock (`/engineer/materials`)
- **Before:** Flat table repeating project name on every material row when viewing `"All projects"`.
- **After (`EngineerSiteStock.jsx` + `engineerSiteStockModel.js` wired into `EngineerSections.jsx`):**
  - Groups allocated stock by assigned Main Engineer project (active projects ordered first, using `project.displayRef` parity).
  - Respects top `projectFilter` (auto-expands single selected project on initial render via `key={projectFilter}` while remaining collapsible).
  - Preserves `Log consumption` (`open("consumptionForm", "${projectId}:${code}")`) and `Project details` (`open("projects", projectId)`), plus search, health filter, and `Expand all / Collapse all`.

### 5. Admin — Tasks & Assignments (`/admin/tasks-assignments`)
- **Before:** Flat unfiltered table repeating project name for every task.
- **After (`TasksAssignments.jsx` + `tasksModel.js`):**
  - 4 KPIs (`Projects with tasks`, `Total tasks`, clickable `Overdue tasks`, clickable `Unassigned tasks`).
  - Groups tasks by project with overdue/unassigned alerts, completion progress bar, search, status/overdue/unassigned filters, sort (`Project name`, `Most tasks`, `Most overdue`, `Earliest deadline`), and `"Include projects without tasks"` toggle.
  - Preserves live `Assign worker` button and `<AssignWorkerDialog />`.

### 6. Admin — Site Inspections (`/admin/site-inspections`)
- **Before:** Flat unfiltered table repeating project name for every inspection.
- **After (`SiteInspections.jsx` + `inspectionsModel.js`):**
  - 4 KPIs (`Projects with visits`, `Total inspections`, clickable `Scheduled visits`, `Estimated total`).
  - Groups inspections by project with next scheduled date, total estimated cost, linked work requests, conductor, search, status filter, sort, and `"Include projects without inspections"` toggle.
  - Preserves live `Schedule inspection` button and `<ScheduleInspectionDialog />`.

### 7. Admin — Payments & Finance (`/admin/payments` & Overview `Finance`)
- **Before:** Flat unfiltered tables repeating client/project or supplier/offer across installments.
- **After (`PaymentsGrouped.jsx` + `paymentsModel.js` wired into `OverviewPanels.jsx` & `Modules.jsx`):**
  - **Client payments tab:** Grouped by **Project** (showing client name, payment count, pending count, total & verified amounts).
  - **Supplier payments tab:** Grouped by **Supplier** (showing offer count, payment count, pending count, total & verified amounts).
  - Shows 4-KPI summary strip on `/admin/payments` (`detailed` prop) while staying compact on Overview.
  - Preserves role-based `paymentKinds` filtering, `Record payment` button hidden on Client tab (`extra={!clientTab && action}`), and `open("record", p.id)` / `open("project", group.ref)` drawers.

---

## 4. Audit Findings & EXACT Current Working-Tree State (IMPORTANT FOR NEXT SESSION)

A 3-agent parallel audit was run across all changes (Data/API Parity, React/UX, and CSS/Responsive/A11y).

### A. Fixes Already Applied & Verified
1. **Model parity & null/NaN hardening (all 7 models):**
   - `tasksModel.js`: `isOverdue = !isDone && overdue(task)`; recomputes `activeCount` & `nextDue` on filtered results.
   - `paymentsModel.js`: defaults `status = row.status ?? "Pending"` before deriving `isPending`/`isVerified`; guards `paymentRows = []`; recomputes `latestDate`, `offerCount`, `verifiedAmount`, `pendingAmount` on filtered results; avoids duplicating client name in `subtitle` when `project` is null.
   - `supplierOffersModel.js`: null-safe `db` wrapper; excludes expired live `"Submitted"` offers from `isPending`; recomputes `rawOffers`, `requestCount`, `supplierCount`, `lowestOfferValue` (preferring non-expired, non-rejected bids), and `latestIssued` on filtered results; `reviewId: review?.id ?? null`.
   - `engineerSiteStockModel.js`: fixed `engineerPolicy` import (`./engineerState.js`); uses `project?.displayRef || "PR-${pid}"` for live API parity (`PR-01` vs `PR-1`); defaults params `= {}`; `.toFixed(3)` rounding.
   - `projectStockModel.js`, `warehouseModel.js`, `inspectionsModel.js`: finite number guards (`Number.isFinite`), `.toFixed(2)` rounding on totals, `||` name fallbacks, and safe string coercion before `.localeCompare()`.
2. **React state & UX fixes:**
   - Reconciled dynamic `<Select>` values against current `options` across `ProjectStock.jsx`, `SupplierOffers.jsx`, `TasksAssignments.jsx`, `SiteInspections.jsx`, `PaymentsGrouped.jsx` (prevents silent 0-result filter desync when options change).
   - Fixed stale `tab` state in `OverviewPanels.jsx` `Finance` across admin role switches (`const activeTab = tabs.includes(tab) ? tab : tabs[0]`).
   - Added missing `suffix={item.unit ? \` ${item.unit}\` : ""}` to `<AnimatedNumber>` in `StockBalancesGrouped.jsx`.
   - Sanitized `cardId` strings (removed spaces) across all 7 admin views.
   - Fixed impure nested state setter in `ProjectStock.jsx` (`toggleEmptyProjects`) and included both `depleted` & `low` counts in its summary subtext.
   - Guarded search auto-expand across all 8 views (`normalized.length >= 2 && matched.length > 0 && matched.length <= 5`) for large-DB performance.
   - Fixed `SupplierOffers.jsx` `"Compare side-by-side"` to require `group.offers.length >= 2` (2+ distinct offers) and `"Lowest total"` to skip expired/rejected bids.
   - Fixed `EngineerSiteStock.jsx` so single-project selection starts expanded yet stays toggleable (`key={projectFilter}` + initial state) and displays `matchedByMaterialOnly` hints.
3. **CSS fixes already written into `admin.css` & `engineer.css`:**
   - Fixed `.ad-app .ad-pstock-stat` specificity so clickable summary stat `<button>`s no longer lose their background/border to `.ad-app button { background: none; border: 0; }`.
   - Fixed `.en-stock-filters` full flex/grid layout (Engineer portal doesn't load `admin.css`'s `.ad-filters`).
   - Fixed `.en-stock-identity { flex: none; }` at `<= 760px` (prevented 290px tall collapsed mobile cards in Engineer).
   - Fixed `.ws-app .en-stock-table-wrap` specificity collisions (`tbody` mobile padding, `[data-match="true"]` hover, `th { border-top: 0; }`).
   - Fixed `@container (max-width: 740px)` `white-space: normal` on numeric cells, full-card `tr[data-match="true"]` highlight, `.ad-so-lines-cell { grid-column: 1 / -1; }`, `.ad-pstock-page .ad-panel-head { flex-wrap: wrap; }`, `.ad-pstock-meta { flex-wrap: wrap; }`, `.ad-pstock-toggle` min-height (`32px` desktop / `44px` mobile), `.ad-app .ad-so-compare-btn` & `.ad-app .ad-ovstock-more` specificity, `650px` padding alignment, `@media (forced-colors: active)`, and `prefers-reduced-motion`.

---

### B. PENDING / MID-TRANSITION ITEMS (Session Stopped Here — Fix First!)

> **CRITICAL SYNC WARNING:** Right before the session stopped, `admin.css` and `engineer.css` were updated to prepare for semantic HTML/a11y markup changes in the 8 JSX components, **but the JSX components were NOT yet updated to match these new class names**:
> - In `admin.css`:
>   - `.ad-pstock-stat > div` was renamed to `.ad-pstock-stat > .ad-pstock-stat-copy`
>   - `.ad-pstock-stat span` was renamed to `.ad-pstock-stat-label`
>   - `.ad-pstock-heading-row h3` was renamed to `.ad-pstock-title` (and `.ad-pstock-card-heading` was added)
> - In `engineer.css`:
>   - `.en-stock-heading-row h3` was renamed to `.en-stock-title` (and `.en-stock-card-heading` was added)
>
> **Until the JSX files below are updated (or those 4 CSS selectors are matched), stat card labels/layout and card `<h3>` font-size will not match the renamed CSS classes!**

#### Exact Remaining JSX Checklist (from Auditor #3):
1. **Sync stat card markup** in `ProjectStock.jsx`, `Warehouses.jsx`, `SupplierOffers.jsx`, `TasksAssignments.jsx`, `SiteInspections.jsx`, `PaymentsGrouped.jsx`:
   - Change `<div>` inside `.ad-pstock-stat` (both `<div>` and `<button>` variants) to `<span className="ad-pstock-stat-copy">`.
   - Add `className="ad-pstock-stat-label"` to the label `<span>` wrapping the title + `<small>`.
2. **Fix invalid HTML5 nesting & WAI-ARIA accordion headings** across all 8 components (`ProjectStock.jsx`, `Warehouses.jsx`, `SupplierOffers.jsx`, `StockBalancesGrouped.jsx`, `TasksAssignments.jsx`, `SiteInspections.jsx`, `PaymentsGrouped.jsx`, `EngineerSiteStock.jsx`):
   - Wrap `<button className="ad-pstock-trigger">` (or `en-stock-trigger`) inside `<h3 className="ad-pstock-card-heading">` (`<h4 className="ad-pstock-card-heading">` inside `StockBalancesGrouped.jsx` since its sections use `<h3>`).
   - Inside the trigger `<button>`, use only phrasing `<span>` elements (no `<h3>`, `<div>`, or `<p>`), with `<span className="ad-pstock-title">{title}</span>` (or `en-stock-title`).
   - Generate `const bodyId = useId();` inside each card and set `aria-controls={expanded ? bodyId : undefined}` (eliminates dangling `aria-controls` when collapsed).
   - Remove prohibited `aria-label` from generic `<div>`s (`ad-pstock-header-usage`, `en-stock-header-usage`); add `role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}` on `UsageBar`.
3. **Fix table semantics & mobile reflow markup** across all 8 components:
   - Change `<span className="ad-cell-value">` to `<div className="ad-cell-value">` (fixes `<div>`/`<ul>` inside `<span>`, matching `DataTable`).
   - Add `tabIndex={0} role="region" aria-label="..."` on `.ad-table-wrap` and explicit ARIA table roles (`role="table"`, `role="rowgroup"`, `role="row"`, `role="columnheader"`, `role="cell"`) so mobile `@container (max-width: 740px)` preserves VoiceOver semantics and keyboard horizontal scrolling.
   - `SupplierOffers.jsx`: add `className="ad-so-lines-cell"` to the `Materials & pricing` `<td>`, and `aria-controls={comparing ? compareId : undefined}` + `id={compareId}` on the inline comparison drawer.
   - `EngineerSiteStock.jsx`: add `data-role="action"` to the Action `<td>`.
   - `Warehouses.jsx`: wrap phone number text in `<span dir="ltr">` for RTL BiDi safety.
4. **Optional UX follow-ups noted by Auditors:**
   - **Multi-line offer detail drawer (`Details.jsx:331-370` + `SupplierOffers.jsx`):** Clicking `offer.offerRef` opens `open("supplierOffer", offer.primaryLineId)`, which currently shows only the first flattened line in `Details.jsx` (and looks up `material(request.code)` instead of `offerRow.code`). Consider enhancing `Details.jsx` to display all lines of a multi-line `offerRef` or linking individual lines in `OfferLinesList`.
   - **Auto-expand filter awareness:** `handleQueryChange` currently checks unfiltered `groups` rather than active-filter-scoped groups.
5. **Separate Unresolved Issue — Right-Side Drawer Close Animation:**
   - User reported that the right-side detail drawer (`Dialog drawer` in `DashboardUI.jsx` / `Details.jsx`) stutters/glitches when closing in Brave.
   - Attempted changes in `DashboardUI.jsx` (gated `holdSheetEntry` to touch/mobile viewports, added `data-closing="true"`, `translate3d` exit, synchronous `el.close()` on exit finish, guarded `handleNativeClose`) and removed `backdrop-filter: blur()` in `DashboardUI.css` / `admin.css` / `dashboardPrimitives.css`.
   - **User reported the closing motion is STILL broken after those edits.** Needs live DevTools/timeline inspection in Brave (check `<StepTransition>` / `motion/react` inside `Details.jsx`, `AdminPage.jsx` `closeDetails()` focus/scroll effects, CSS `dialog[open]` top-layer close timing, and `DashboardUI.jsx` `requestClose` vs React unmount).

---

## 5. Verification Commands (Run After Finishing Section 4B)
```powershell
# Run all frontend unit tests (138 tests currently passing prior to final CSS edit)
node --test (Get-ChildItem -Path frontend/src -Recurse -Filter *.test.js | Select-Object -ExpandProperty FullName)

# Production Vite build
Push-Location frontend; npm run build; Pop-Location

# Confirm zero backend modifications
git diff -- backend/
```
