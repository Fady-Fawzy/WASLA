# WASLA Backend migration — discovery checkpoint

Observed on 2026-12-01 (Africa/Cairo). This is a discovery inventory, not a
completed migration or production-readiness report.

## Git audit and preservation baseline

| Item | Observed state |
| --- | --- |
| Starting branch | `frontend-fady-fawzy` |
| Starting HEAD | `daca453af9b22f4860cb29c02ea7d3d7c30c824f` |
| Remote main, independently checked with `git ls-remote --heads origin` | Same full HEAD |
| Local main | `d45ac39`, 15 commits behind the cached origin/main |
| Local frontend-fady-fawzy | One commit ahead of origin/frontend-fady-fawzy |
| Remote frontend-fady-fawzy | `400250182b94d54f246f7ef819461596840642b2` |
| develop / origin/develop | `cd71c64cdb9d856231e0feca57c427b850b7ad2a` |
| HEAD vs origin/main | No difference at discovery |
| Approved UI preservation baseline | Entire current HEAD Frontend tree, not local main |
| Baseline Frontend Git tree | `11bd8522d09af37f7ebc90321fcb93523e771444` |
| Existing origin/frontend-fady-fawzy Frontend tree | `12009cb6a1a96697820eae00e5a0e4835803cf41` |
| Working branch created from current HEAD | `feat/wasla-pern-postgres-migration` |
| Staged and unstaged tracked changes at start | None |

The five existing untracked files are the four Markdown files in
`docs/Frontend-Backend-Handover/FINAL-REVISED/` and
`docs/Frontend-Backend-Handover/WASLA-Backend-Handover-Docs-Updated.zip`.
They were retained in place. No reset, clean, stash, history rewrite,
commit, push or merge was performed. No unrelated user files were staged.

The six application areas exist at the baseline: authentication,
Administrator, Client, Engineer, Supplier and Worker. `frontend/src/App.jsx`
contains the auth and five role route groups. `npm run build` emitted each
dashboard bundle, Poppins assets and the current application assets. This
establishes source/build coverage, not a new visual or live API acceptance.

## Documentation selection

The original three `API-*.md` files under
`docs/Frontend-Backend-Handover/` are tracked and retained. Their
`FINAL-REVISED/` counterparts are the newest available candidate versions:
their revision summary records an audit against `daca453`, matches current
source and includes profile and recruitment calls omitted by the earlier
catalog. Their untracked status is not evidence that all owner decisions
inside them have been approved.

The original DDL `schema.txt` is authoritative for the data model. Actual
HTTP serialization and DTO consumption in `frontend/src/services/` take
precedence over examples that imply unavailable behavior. The revised
catalog's proposals and owner-clarification items remain unapproved.
This checkpoint records the inventory and selected call-path checks; it is
not a claim that all 66 detailed contracts have passed implementation review.

## Existing Backend and database assets

The Backend has `WASLA.sln`, three project files, `Program.cs`,
`appsettings.json` and launch settings. The API targets .NET 10 and references
Domain and Infrastructure; Infrastructure references the EF Core SQL Server
provider. The only mapped endpoint is process-health `GET /health`.
Controller/auth/service/entity/context/migration/test implementations are
absent from tracked Backend source. No operational `/api/v1` endpoint is
implemented. The current configuration has logging only, with no configured
database connection. Database scripts and seeds are reserved directories;
`schema.txt` is the actual complete DDL asset.

Existing README instructions still describe scaffold placeholders and .NET
and will need updating after replacement. No tracked CI implementation was
found in the repository inventory; CI changes must be based on files present
at implementation time, not assumed workflows.

## Local database read-only inspection

Windows service `MSSQLSERVER` is running. Windows-authenticated, read-only
`sqlcmd` metadata queries found local `WASLA_DB` online with collation
`SQL_Latin1_General_CP1_CI_AS`.

The database has 30 physical tables and 156 columns. Excluding SQL Server's
`sysdiagrams` diagram infrastructure yields **29 business tables, 151
columns, 29 primary keys and seven composite primary keys**. Metadata also
reports **46 foreign keys and 25 CHECK constraints**. These counts agree
with the original DDL inventory below. Matching counts alone do not establish
full per-column or per-constraint equivalence.

`sys.partitions` reported zero approximate rows for the observed tables.
Those are metadata estimates from this local database only; no record export,
record migration, data deletion or production database inspection occurred.
Retain the SQL Server database unchanged. The owner has confirmed complete
schema conversion into an empty PostgreSQL database only; no ETL, record
export/import, record transfer or data-cutover procedure is required.

Node `v24.15.0` and npm `11.12.1` are available. `docker`, `psql`, `pg_ctl`
and `initdb` were not found on PATH, and no PostgreSQL/Docker service or
standard installation directory was found in the targeted inspection.
This does not prove no portable installation exists. A real PostgreSQL test
runtime still needs to be provided without an unapproved global install.
No PostgreSQL migration or connectivity gate has run.

## Frontend contract findings

- Cookie transport: the shared HTTP client uses `credentials: include` and
  no default bearer token or CSRF header. Preserve configured credentialed
  CORS and add server-side CSRF protection compatible with the client.
- ProblemDetails: the client consumes JSON error status, title, detail,
  errors, traceId, code and optional account status; 401 clears/restores the
  expired-session UI, while 501 signals an unavailable feature.
- Pagination: services normalize arrays or `{ items, total, page, pageSize }`;
  several shells read only one page. Backend scope must precede pagination.
- Auth: sign-in accepts `{ user, expiresAt }`; current-user and profile calls
  consume a bare account DTO. Never return passwords/hashes or infer a role
  from an untrusted request.
- Account creation: Client and Supplier create Pending account/subtype rows
  transactionally. There is no Applicant subtype or recruitment table.
- Worker: the single `Task_ID` relationship and account deactivation changes
  are explicit. Live Worker commands currently support task start and message
  send, not a durable completion request/review flow.
- Stock: consumption requests contain an absolute `consumedQuantity`, not a
  delta or expected version. Serialization alone cannot resolve stale absolute
  writes without an agreed policy.
- Payment: `Payment.Admin_id` is a required verifier FK, while verification
  date is nullable. Creation currently submits adminId; never reinterpret it
  as the creator or assign an arbitrary verifier.
- Transfers: one seed literal is `Warehouse to Project`. Admin preview debits
  on dispatch and credits on receipt; the schema preview posts both on receipt.
  These conflicting demos do not authorize selecting a production policy.
- PMRs: material lines and Fulfilled are independent of transfer records.
- Profile avatars, recruitment, recovery/revocation and persistent completion
  review need explicit persistence decisions without inventing business tables.

## Mandatory stop for Frontend integration review

The user's request says to document and stop for approval if an API discrepancy
requires a Frontend change. Direct source inspection confirms:

| Source | Existing behavior | Consequence |
| --- | --- | --- |
| `frontend/src/pages/admin/AdminPage.jsx:174` | Unconditional pending-backend screen after nine successful read calls | A new Backend alone cannot activate the main live Admin workspace |
| `frontend/src/pages/client/ClientPage.jsx:130` | Sets project tasks/team/stocks to empty arrays | Returning richer Backend data alone cannot populate those details |
| `frontend/src/pages/client/ClientPage.jsx:153` and `:157` | Edit/cancel raise PendingBackendError locally | Adding the documented endpoints alone cannot enable the buttons |
| `frontend/src/pages/engineer/EngineerPage.jsx:135` and `:158` | Empty taskContextProjects and recipients | Backend data alone cannot populate those client-side structures |
| `frontend/src/services/domains/taskService.js` | Two callers expect incompatible shapes from GET /api/v1/tasks | Agree a query-sensitive compatibility contract or authorize dedicated-endpoint wiring |
| `frontend/src/pages/worker/WorkerPage.jsx:147` | API command handler accepts startTask and message only | Completion submission/review needs agreed persistence and API wiring |

No Frontend correction has been made. The owner can either preserve the strict
read-only scope and accept documented integration limits, or authorize a
separate, tightly bounded API-wiring exception with no visual changes.

## Baseline checks performed

| Check | Command / evidence | Result |
| --- | --- | --- |
| Existing Frontend tests | `node --test --test-reporter=dot` with all `src/**/*.test.js` files discovered using rg | Exit 0; 76 passing test dots, no failures |
| Existing Frontend production build | `npm run build` in frontend | Exit 0; Vite 8.3.8, 2730 transformed modules; all five dashboard chunks emitted |
| Protected tracked files | `git diff --quiet HEAD -- frontend schema.txt` | Exit 0 before documentation changes |
| Remote base | `git ls-remote --heads origin` | Remote main equals baseline HEAD |
| SQL Server inspection | SELECTs against sys.databases, sys.tables, sys.columns, sys.key_constraints, sys.index_columns, sys.foreign_keys, sys.check_constraints and sys.partitions | Read-only metadata; no business mutation |
| Backend Node build/tests | No Node implementation exists yet | Not run |
| PostgreSQL schema/Prisma/migrations | No target schema or runtime exists yet | Not run |
| Visual/browser regression | No UI source change; browser not exercised at this checkpoint | Not claimed |

The existing Frontend package has no npm test/lint script; its documented
test runner is Node's built-in runner. The build generated ignored `dist/`
artifacts only; no tracked Frontend content was changed.

## Design and next action

See [the proposed design](../superpowers/specs/2026-12-01-wasla-pern-migration-design.md).
After design review and the Frontend boundary decision, write the detailed
implementation plan, then implement the full 29-table PostgreSQL stage and
independent confirmed domains. Payment, stock posting and other unresolved
workflows must remain explicitly blocked until their owner decisions are
resolved. No incomplete workflow or failed critical gate permits a main push.

The remaining appendices are generated from the original source DDL and the
revised catalog. They describe source coverage and candidate requirements,
not implemented PostgreSQL objects or successful HTTP operations.

## Source schema inventory

Raw schema.txt SHA-256: `7914ff5e0a699fc5bc8514e0e70c2429ae59fc10222e9d8fa1a885642c11662a`.

Source totals: 29 tables, 151 columns, 29 PKs, seven composite PKs, 46 FKs, one non-PK UNIQUE constraint, 25 CHECKs, 13 identity columns and four defaults.

| Table | Columns | Primary key | FKs | CHECKs |
| --- | ---: | --- | ---: | ---: |
| `UserAccount` | 7 | `User_ID` | 0 | 0 |
| `Administrator` | 4 | `User_ID` | 1 | 1 |
| `Engineer` | 4 | `User_ID` | 1 | 2 |
| `Client` | 2 | `User_ID` | 1 | 0 |
| `Supplier` | 4 | `User_ID` | 1 | 1 |
| `Worker` | 6 | `User_ID` | 2 | 1 |
| `Warehouse` | 5 | `WAR_ID` | 0 | 1 |
| `Material` | 3 | `MAT_code` | 0 | 0 |
| `WorkRequest` | 7 | `WR_ID` | 1 | 0 |
| `ClientQuotation` | 8 | `CQ_ID` | 2 | 2 |
| `CompanyMaterialRequest` | 6 | `CMR_ID` | 2 | 1 |
| `Project` | 12 | `P_ID` | 2 | 3 |
| `ProjectTask` | 8 | `PT_ID` | 2 | 1 |
| `SiteInspection` | 9 | `SI_ID` | 2 | 1 |
| `Message` | 6 | `M_ID` | 2 | 0 |
| `Complaint` | 6 | `COM_ID` | 1 | 0 |
| `MaterialTransfer` | 5 | `MT_ID` | 1 | 0 |
| `SupplierOffer` | 6 | `SO_ID` | 2 | 1 |
| `Payment` | 8 | `PAY_ref` | 2 | 1 |
| `ProjectMaterialRequest` | 7 | `PMR_ID` | 1 | 1 |
| `WorkRequestSiteInspection` | 2 | `SI_ID, WR_ID` | 2 | 0 |
| `OfferContainsMaterial` | 4 | `Supplier_offer_id, Material_code` | 2 | 2 |
| `CompanyRequestContainsMaterial` | 3 | `Company_material_request_id, Material_code` | 2 | 1 |
| `PaymentProject` | 2 | `PAY_ref` | 2 | 0 |
| `ProjectMaterialRequestsMaterial` | 3 | `Project_material_request_id, Material_code` | 2 | 1 |
| `WarehouseMaterial` | 3 | `Warehouse_id, Material_code` | 2 | 1 |
| `TransferringDetails` | 4 | `Material_transfer_ID` | 4 | 0 |
| `TransferredMaterials` | 3 | `Material_transfer_ID, Material_code` | 2 | 1 |
| `ProjectStock` | 4 | `Project_ID, Material_code` | 2 | 2 |

Worker FK counts include the separate ALTER TABLE FK_Worker_ProjectTask.

## Per-table original columns

These declarations retain source type, length/precision and nullability. The four
defaults declared on continuation lines are Ucreation_date = SYSDATETIME(),
Uacc_status = Pending, Wavailability = 1 and Pcompletion_percent = 0.

### UserAccount

```sql
User_ID INT IDENTITY(1,1) NOT NULL
Uname NVARCHAR(150) NOT NULL
Uphone_number NVARCHAR(20) NULL
Upassword NVARCHAR(255) NOT NULL
Uemail NVARCHAR(254) NOT NULL
Ucreation_date DATETIME2(0) NOT NULL
Uacc_status NVARCHAR(30) NOT NULL
```

### Administrator

```sql
User_ID INT NOT NULL
Atitle NVARCHAR(100) NOT NULL
Adepartment NVARCHAR(100) NOT NULL
Asalary DECIMAL(18,2) NOT NULL
```

### Engineer

```sql
User_ID INT NOT NULL
ENGspecialization NVARCHAR(150) NOT NULL
ENGyear_of_exp INT NOT NULL
ENGsalary DECIMAL(18,2) NOT NULL
```

### Client

```sql
User_ID INT NOT NULL
Caddress NVARCHAR(500) NOT NULL
```

### Supplier

```sql
User_ID INT NOT NULL
Stax_reg_no NVARCHAR(50) NOT NULL
Srating DECIMAL(3,2) NULL
Saddress NVARCHAR(500) NOT NULL
```

### Worker

```sql
User_ID INT NOT NULL
Wsalary DECIMAL(18,2) NOT NULL
Wskills NVARCHAR(MAX) NULL
Wavailability BIT NOT NULL DEFAULT 1
Task_ID INT NULL
Assignment_date DATE NULL
```

### Warehouse

```sql
WAR_ID INT IDENTITY(1,1) NOT NULL
WARname NVARCHAR(150) NOT NULL
WARaddress NVARCHAR(500) NOT NULL
WARcapacity DECIMAL(18,3) NOT NULL
WARphone NVARCHAR(20) NULL
```

### Material

```sql
MAT_code NVARCHAR(50) NOT NULL
MATname NVARCHAR(200) NOT NULL
MATunit_of_measure NVARCHAR(50) NOT NULL
```

### WorkRequest

```sql
WR_ID INT IDENTITY(1,1) NOT NULL
WRtitle NVARCHAR(200) NOT NULL
WRdescription NVARCHAR(MAX) NOT NULL
WRsite_address NVARCHAR(500) NOT NULL
WRsubmission_date DATETIME2(0) NOT NULL
WRstatus NVARCHAR(50) NOT NULL
Client_id INT NOT NULL
```

### ClientQuotation

```sql
CQ_ID INT IDENTITY(1,1) NOT NULL
CQissue_date DATE NOT NULL
CQvalid_until_date DATE NOT NULL
CQproposed_total_amount DECIMAL(18,2) NOT NULL
QCsummary NVARCHAR(MAX) NULL
QCdecision_status NVARCHAR(50) NOT NULL
Admin_id INT NOT NULL
Work_request_id INT NOT NULL
```

### CompanyMaterialRequest

```sql
CMR_ID INT IDENTITY(1,1) NOT NULL
CMRclosing_date DATE NULL
CMRissue_date DATE NOT NULL
CMR_status NVARCHAR(50) NOT NULL
Admin_id INT NOT NULL
Warehouse_id INT NOT NULL
```

### Project

```sql
P_ID INT IDENTITY(1,1) NOT NULL
Pname NVARCHAR(200) NOT NULL
Plocation NVARCHAR(500) NOT NULL
Papproved_budget DECIMAL(18,2) NOT NULL
Pstatus NVARCHAR(50) NOT NULL
Pcompletion_percent DECIMAL(5,2) NOT NULL
Pactual_end_date DATE NULL
Ptarget_date DATE NOT NULL
Pstart_date DATE NOT NULL
Leader_eng_id INT NOT NULL
Assignment_date DATE NOT NULL
Client_quotation_id INT NOT NULL
```

### ProjectTask

```sql
PT_ID INT IDENTITY(1,1) NOT NULL
PTname NVARCHAR(200) NOT NULL
PTdescription NVARCHAR(MAX) NULL
PTstart_date DATE NOT NULL
PTdeadline_date DATE NOT NULL
PTtask_status NVARCHAR(50) NOT NULL
Supervisor_eng_id INT NOT NULL
Project_ID INT NOT NULL
```

### SiteInspection

```sql
SI_ID INT IDENTITY(1,1) NOT NULL
SIdate DATETIME2(0) NOT NULL
SIdescription NVARCHAR(MAX) NOT NULL
SInotes NVARCHAR(MAX) NULL
SIestimated_cost DECIMAL(18,2) NOT NULL
SIstatus NVARCHAR(50) NOT NULL
Cond_Engineer_ID INT NOT NULL
Assignment_date DATE NOT NULL
P_ID INT NOT NULL
```

### Message

```sql
M_ID INT IDENTITY(1,1) NOT NULL
Mbody NVARCHAR(MAX) NOT NULL
Msubject NVARCHAR(255) NOT NULL
Msent_time DATETIME2(0) NOT NULL
Sender_ID INT NOT NULL
Recipient_ID INT NOT NULL
```

### Complaint

```sql
COM_ID INT IDENTITY(1,1) NOT NULL
COMbody NVARCHAR(MAX) NOT NULL
COMsubject NVARCHAR(255) NOT NULL
COMsent_date DATETIME2(0) NOT NULL
COMstatus NVARCHAR(50) NOT NULL
Comp_User_ID INT NOT NULL
```

### MaterialTransfer

```sql
MT_ID INT IDENTITY(1,1) NOT NULL
MTdate DATETIME2(0) NOT NULL
MTstatus NVARCHAR(50) NOT NULL
MTtype NVARCHAR(50) NOT NULL
Admin_id INT NOT NULL
```

### SupplierOffer

```sql
SO_ID INT IDENTITY(1,1) NOT NULL
SOsubmission_date DATETIME2(0) NOT NULL
SOstatus NVARCHAR(50) NOT NULL
SOvalidity_days INT NOT NULL
Supplier_id INT NOT NULL
Company_material_request_id INT NOT NULL
```

### Payment

```sql
PAY_ref NVARCHAR(100) NOT NULL
PAYamount DECIMAL(18,2) NOT NULL
PAYdate DATETIME2(0) NOT NULL
PAYstatus NVARCHAR(50) NOT NULL
PAYvalidation_link NVARCHAR(2048) NULL
Supplier_offer_id INT NOT NULL
Admin_id INT NOT NULL
Verification_date DATETIME2(0) NULL
```

### ProjectMaterialRequest

```sql
PMR_ID INT IDENTITY(1,1) NOT NULL
PMRstatus NVARCHAR(50) NOT NULL
PMRpriority NVARCHAR(30) NOT NULL
PMRdate DATE NOT NULL
PMRnotes NVARCHAR(MAX) NULL
PMRneeded_by_date DATE NOT NULL
Project_ID INT NOT NULL
```

### WorkRequestSiteInspection

```sql
SI_ID INT NOT NULL
WR_ID INT NOT NULL
```

### OfferContainsMaterial

```sql
Supplier_offer_id INT NOT NULL
Material_code NVARCHAR(50) NOT NULL
Qty DECIMAL(18,3) NOT NULL
Unit_Price DECIMAL(18,2) NOT NULL
```

### CompanyRequestContainsMaterial

```sql
Company_material_request_id INT NOT NULL
Material_code NVARCHAR(50) NOT NULL
Target_unit_price DECIMAL(18,2) NOT NULL
```

### PaymentProject

```sql
PAY_ref NVARCHAR(100) NOT NULL
Project_ID INT NOT NULL
```

### ProjectMaterialRequestsMaterial

```sql
Project_material_request_id INT NOT NULL
Material_code NVARCHAR(50) NOT NULL
Quantity DECIMAL(18,3) NOT NULL
```

### WarehouseMaterial

```sql
Warehouse_id INT NOT NULL
Material_code NVARCHAR(50) NOT NULL
Available_Quantity DECIMAL(18,3) NOT NULL
```

### TransferringDetails

```sql
Material_transfer_ID INT NOT NULL
Source_project INT NULL
Destination_project INT NULL
Involved_warehouse_id INT NULL
```

### TransferredMaterials

```sql
Material_transfer_ID INT NOT NULL
Material_code NVARCHAR(50) NOT NULL
Quantity DECIMAL(18,3) NOT NULL
```

### ProjectStock

```sql
Project_ID INT NOT NULL
Material_code NVARCHAR(50) NOT NULL
Allocated_Quantity DECIMAL(18,3) NOT NULL
Consumed_Quantity DECIMAL(18,3) NOT NULL
```

## Endpoint migration inventory

Source category counts: 1 source-implemented health endpoint, 39 UI-wired,
13 service-only, seven required/unwired and six proposed. All /api/v1
Backend operations are currently absent. Category is a documentation state,
not proof of owner approval or implementation.

| ID | Operation | HTTP method | Route | Catalog classification | Current Backend |
| --- | --- | --- | --- | --- | --- |
| `AUTH-001` | Sign in | `POST` | `/api/v1/auth/sign-in` | B (UI-Wired) | Not implemented |
| `AUTH-002` | Register Client | `POST` | `/api/v1/auth/register/client` | B (UI-Wired) | Not implemented |
| `AUTH-003` | Register Supplier | `POST` | `/api/v1/auth/register/supplier` | B (UI-Wired) | Not implemented |
| `AUTH-004` | Get current user / restore session | `GET` | `/api/v1/auth/me` | B (UI-Wired) | Not implemented |
| `AUTH-005` | Sign out | `POST` | `/api/v1/auth/sign-out` | B (UI-Wired) | Not implemented |
| `AUTH-006` | Request password recovery | `POST` | `/api/v1/auth/forgot-password` | B (UI-Wired) | Not implemented |
| `AUTH-007` | Reset password with token | `POST` | `/api/v1/auth/reset-password` | B (UI-Wired) | Not implemented |
| `AUTH-008` | Backend health check | `GET` | `/health` | A (Backend Implemented) | Existing C# process health; replacement not implemented |
| `AUTH-009` | Change password (signed-in) | `POST` | `/api/v1/auth/change-password` | D (Proposed) | Not implemented |
| `AUTH-010` | Update own profile | `PATCH` | `/api/v1/auth/me/profile` | B (UI-Wired) | Not implemented |
| `CLIENT-001` | List work requests | `GET` | `/api/v1/work-requests` | B (UI-Wired) | Not implemented |
| `CLIENT-002` | Create work request | `POST` | `/api/v1/work-requests` | B (UI-Wired) | Not implemented |
| `CLIENT-003` | List client quotations | `GET` | `/api/v1/quotations` | B (UI-Wired) | Not implemented |
| `CLIENT-004` | Decide client quotation | `POST` | `/api/v1/quotations/{cqId}/decision` | B (UI-Wired) | Not implemented |
| `CLIENT-005` | List projects | `GET` | `/api/v1/projects` | B (UI-Wired) | Not implemented |
| `CLIENT-006` | Update pending work request | `PATCH` | `/api/v1/work-requests/{wrId}` | C (Required — Not Implemented) | Not implemented |
| `CLIENT-007` | Cancel pending work request | `POST` | `/api/v1/work-requests/{wrId}/cancel` | C (Required — Not Implemented) | Not implemented |
| `CLIENT-008` | Get project detail with tasks, team & stock | `GET` | `/api/v1/projects/{projectId}` | C (Required — Not Implemented) | Not implemented |
| `ENG-001` | Update project (completion / status) | `PATCH` | `/api/v1/projects/{projectId}` | B (UI-Wired) | Not implemented |
| `ENG-002` | List project tasks | `GET` | `/api/v1/tasks` | B (UI-Wired) | Not implemented |
| `ENG-003` | Create project task | `POST` | `/api/v1/tasks` | B (UI-Wired) | Not implemented |
| `ENG-004` | Update task status | `PATCH` | `/api/v1/tasks/{taskId}/status` | B (UI-Wired) | Not implemented |
| `ENG-005` | Assign or release worker single task | `PATCH` | `/api/v1/workers/{workerUserId}/assignment` | B (UI-Wired) | Not implemented |
| `ENG-006` | List site inspections | `GET` | `/api/v1/inspections` | B (UI-Wired) | Not implemented |
| `ENG-007` | Update / complete site inspection | `PATCH` | `/api/v1/inspections/{siId}` | B (UI-Wired) | Not implemented |
| `ENG-008` | List project stock | `GET` | `/api/v1/inventory/project-stock` | B (UI-Wired) | Not implemented |
| `ENG-009` | Set cumulative project stock consumption | `PATCH` | `/api/v1/inventory/project-stock/{projectId}/{materialCode}/consumption` | B (UI-Wired) | Not implemented |
| `ENG-010` | List project material requests | `GET` | `/api/v1/project-material-requests` | B (UI-Wired) | Not implemented |
| `ENG-011` | Create project material request | `POST` | `/api/v1/project-material-requests` | B (UI-Wired) | Not implemented |
| `ENG-012` | List internal material transfers | `GET` | `/api/v1/material-transfers` | B (UI-Wired) | Not implemented |
| `ENG-013` | Update task status & description | `PATCH` | `/api/v1/tasks/{taskId}` | C (Required — Not Implemented) | Not implemented |
| `WRK-001` | Get worker single assignment composite | `GET` | `/api/v1/tasks?workerUserId={workerUserId}` | B (UI-Wired) | Not implemented |
| `WRK-002` | Dedicated worker self-assignment endpoint | `GET` | `/api/v1/workers/me/assignment` | D (Proposed) | Not implemented |
| `SUP-001` | List company material requests | `GET` | `/api/v1/company-material-requests` | B (UI-Wired) | Not implemented |
| `SUP-002` | List supplier offers | `GET` | `/api/v1/supplier-offers` | B (UI-Wired) | Not implemented |
| `SUP-003` | Submit supplier offer | `POST` | `/api/v1/supplier-offers` | B (UI-Wired) | Not implemented |
| `SUP-004` | List supplier payments with verification data | `GET` | `/api/v1/payments` | B (UI-Wired) | Not implemented |
| `SUP-005` | Update submitted supplier offer | `PATCH` | `/api/v1/supplier-offers/{soId}` | D (Proposed) | Not implemented |
| `ADM-001` | List user accounts | `GET` | `/api/v1/accounts` | B (UI-Wired) | Not implemented |
| `ADM-002` | Update account status and clear a terminated Worker's current assignment | `PATCH` | `/api/v1/accounts/{userId}/status` | B (Service-Only) | Not implemented |
| `ADM-003` | Decide work request (`Approved`/`Rejected`) | `POST` | `/api/v1/work-requests/{wrId}/decision` | B (Service-Only) | Not implemented |
| `ADM-004` | Create client quotation | `POST` | `/api/v1/quotations` | B (Service-Only) | Not implemented |
| `ADM-005` | Create project from accepted quotation | `POST` | `/api/v1/projects` | B (Service-Only) | Not implemented |
| `ADM-006` | Create / schedule site inspection | `POST` | `/api/v1/inspections` | B (Service-Only) | Not implemented |
| `ADM-007` | List warehouses | `GET` | `/api/v1/warehouses` | B (UI-Wired) | Not implemented |
| `ADM-008` | List materials catalog | `GET` | `/api/v1/materials` | B (UI-Wired) | Not implemented |
| `ADM-009` | List warehouse stock | `GET` | `/api/v1/inventory/warehouse-stock` | B (Service-Only) | Not implemented |
| `ADM-010` | Create internal material transfer | `POST` | `/api/v1/material-transfers` | B (Service-Only) | Not implemented |
| `ADM-011` | Advance internal transfer status (stock timing open) | `PATCH` | `/api/v1/material-transfers/{mtId}/status` | B (Service-Only) | Not implemented |
| `ADM-012` | Create company material request | `POST` | `/api/v1/company-material-requests` | B (Service-Only) | Not implemented |
| `ADM-013` | Decide supplier offer (`Accepted`/`Rejected`) | `POST` | `/api/v1/supplier-offers/{soId}/decision` | B (Service-Only) | Not implemented |
| `ADM-014` | Record supplier payment (pre-verification persistence blocked) | `POST` | `/api/v1/payments` | B (Service-Only) | Not implemented |
| `ADM-015` | Verify or reject supplier payment (rejection attribution open) | `PATCH` | `/api/v1/payments/{payRef}/verify` | B (Service-Only) | Not implemented |
| `ADM-016` | Update complaint status (`Open`/`Resolved`) | `PATCH` | `/api/v1/complaints/{comId}/status` | B (Service-Only) | Not implemented |
| `ADM-017` | Update PMR status independently of internal transfers | `PATCH` | `/api/v1/project-material-requests/{pmrId}/status` | C (Required — Not Implemented) | Not implemented |
| `ADM-018` | Provision internal staff account | `POST` | `/api/v1/accounts/staff` | C (Required — Not Implemented) | Not implemented |
| `ADM-019` | Manage warehouses (create/update) | `POST` / `PATCH` | `/api/v1/warehouses` / `/api/v1/warehouses/{warId}` | D (Proposed) | Not implemented |
| `ADM-020` | Manage materials catalog (create) | `POST` | `/api/v1/materials` | D (Proposed) | Not implemented |
| `ADM-021` | Management reports aggregate summary | `GET` | `/api/v1/reports/summary` | D (Proposed) | Not implemented |
| `COMM-001` | List direct messages | `GET` | `/api/v1/messages` | B (UI-Wired) | Not implemented |
| `COMM-002` | Send direct message | `POST` | `/api/v1/messages` | B (UI-Wired) | Not implemented |
| `COMM-003` | List complaints | `GET` | `/api/v1/complaints` | B (UI-Wired) | Not implemented |
| `COMM-004` | Submit complaint | `POST` | `/api/v1/complaints` | B (UI-Wired) | Not implemented |
| `COMM-005` | List authorized message recipients | `GET` | `/api/v1/messages/recipients` | C (Required — Not Implemented) | Not implemented |
| `REC-001` | Submit Worker or Engineer application | `POST` | `/api/v1/job-applications` | B (UI-Wired) | Not implemented |
| `REC-002` | List recruitment applications | `GET` | `/api/v1/admin/job-applications` | B (UI-Wired) | Not implemented |

## Confirmed scope correction — 2026-12-01

Convert the entire approved 29-business-table SQL Server schema to PostgreSQL, preserving all columns, primary/composite/foreign keys, constraints, defaults, identity behavior and relationships. Generate PostgreSQL implementation and Prisma migrations from an empty database. Existing SQL Server records are excluded: do not perform ETL, export/import or record transfer. Preserve `schema.txt` unchanged as the authoritative reference. This owner-confirmed decision supersedes any earlier suggestion of a possible existing-record migration and requires no further clarification.

**Frontend preservation boundary update:** Subsequent owner direction resolved the Frontend boundary above: **bounded API-only Frontend changes are permitted in the future implementation phase, while all visual/CSS/layout/design/asset modifications are strictly prohibited.** No Frontend source edits are authorized during this planning and documentation phase. See `docs/Backend-Migration-Plan/FRONTEND-API-INTEGRATION-MATRIX.md` and `docs/Backend-Migration-Plan/ARCHITECTURE-DECISION.md`. This update changes documentation only.
