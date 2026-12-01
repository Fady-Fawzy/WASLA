# WASLA PERN migration — proposed design

Date: 2026-12-01 (Africa/Cairo).
Status: discovery checkpoint; owner review required before implementation.
Migration branch: `feat/wasla-pern-postgres-migration`.
Base: `daca453af9b22f4860cb29c02ea7d3d7c30c824f`.

## Scope and invariants

Replace the ASP.NET scaffold with a Node.js, Express, strict TypeScript,
PostgreSQL, Prisma and Zod modular monolith. Preserve the original `schema.txt`
unchanged as the authoritative database reference. During this planning and
documentation phase, keep every file under `frontend/` unchanged; during the
future approved implementation phase, bounded API-only Frontend changes
(services, DTO mapping, request/response normalization, API state, error/loading
integration, and replacing demo data with live API data) are permitted, while
all visual design, colors, typography (Poppins), CSS, layout, animations,
components, responsive behavior, assets, and navigation appearance remain
strictly protected. Preserve all 29 business tables and their approved columns,
keys, checks, defaults and relationships. No new business tables or speculative
business relationships are authorized.

The repository currently has only a process-health Backend endpoint. This is
implementation of the documented application API against a migrated schema,
not a port of existing C# business services. Migration completion, a running
API and complete UI integration are separate acceptance claims.

## Contract baseline

Use the current Frontend domain services, HTTP client, mappers and schema
validators as executable wire evidence. Use `schema.txt` for the database
model. The three documents under `docs/Frontend-Backend-Handover/FINAL-REVISED/`
are the newest available candidate handover, audited against the current base;
the audit does not establish that the owner has approved every open proposal.
They contain 66 endpoint IDs: one implemented health check, 39 UI-wired,
13 service-only, seven required but unwired, and six proposed. Preserve the
original and revised handovers, including the existing untracked ZIP.

Adopt existing methods, paths and camelCase JSON; lists use
`{ items, total, page, pageSize }`, failures use `application/problem+json`
including field errors, stable codes and account status where applicable.
Never return success for a blocked operation. Do not silently convert
proposals into approved features. Every implementation stage must finish its
applicable contract review before its endpoint status changes.

## Recommended sequence and alternatives

Use an incremental replacement on the dedicated branch. First build and
verify the complete database conversion, then identity/access, then related
domain groups, then replacement cleanup. Keep the existing C# scaffold until
the replacement passes its gates. Node modules can coexist in `backend/`
during development; the C# files are removed only in the final cleanup stage.

A one-step replacement would remove the only existing runnable Backend
before database and HTTP verification. A mechanical scaffold conversion
would leave the actual business API absent. The incremental approach provides
reviewable database and domain milestones while retaining the original
Frontend and Backend until replacement is proven.

## Database stage

Produce `backend/prisma/schema.prisma`, version-controlled SQL migrations,
test-only fixtures, a safe development seed, a PostgreSQL Compose service,
and `docs/Database/PostgreSQL-Schema-Migration-Report.md`.

Preserve physical table and column spelling, using Prisma mapping annotations
where TypeScript names differ. Prefer a PostgreSQL `dbo` namespace so the
source schema name is preserved as well. Explicitly set restrictive FK
actions to match the source; Prisma defaults must not introduce cascades or
nullable-FK `SET NULL` behavior absent from the approved DDL.

Map `INT` to PostgreSQL integer, `BIT` to boolean, `NVARCHAR(n)` to varchar(n),
`NVARCHAR(MAX)` to text, `DECIMAL(p,s)` to numeric(p,s), `DATE` to date and
`DATETIME2(0)` to timestamp(0) without time zone. Identity columns remain
database-generated. Preserve all source defaults, including Pending account
creation and Worker availability. Put the 25 source CHECK constraints in SQL
migrations. Do not add an account-status CHECK that was not in the source.

Keep financial and quantity arithmetic in Prisma Decimal/database numeric.
Serialize dates and decimals according to the existing consumers and cover
their boundary values in HTTP tests. Source timestamps contain no offset;
agree the API timezone convention before treating them as UTC instants.

The local SQL Server database uses `SQL_Latin1_General_CP1_CI_AS`. Plain
PostgreSQL text equality is not equivalent. The migration report must
explicitly test and document email/material/payment-reference equality,
uniqueness and string-FK behavior, including case, accents and trailing
spaces. Do not claim full semantic equivalence from matching object counts.

Automate comparison of all 151 columns, 29 primary keys, seven composite
keys, 46 foreign keys, one non-PK UNIQUE constraint, 25 CHECK constraints,
13 identities and four column defaults across the source, Prisma, migration
SQL and a real empty PostgreSQL test database. Include per-object names,
types, precision/scale, nullability, defaults and referential actions.
Prisma migration metadata is infrastructure, not a thirtieth business model.
SQL Server `sysdiagrams` is diagram-tool infrastructure and is excluded.

Owner-confirmed scope (2026-12-01): convert the complete approved 29-table
schema, including every column, primary/composite/foreign key, constraint,
default, identity behavior and relationship, into an empty PostgreSQL database
through version-controlled Prisma migrations. Preserve schema.txt unchanged.
The source database and its records remain untouched. Do not perform ETL,
record export/import or transfer existing SQL Server records; no data-transfer
or existing-data cutover deliverable is required. This decision is confirmed
and requires no further clarification.

## Application boundaries

Use the requested domain folders, with routes, controllers, services,
repositories, validation and types only where they have real responsibilities.
Routes enforce authentication, role scope and validation. Controllers handle
HTTP. Services own business invariants and transaction boundaries.
Repositories encapsulate Prisma access; shared infrastructure owns errors,
logging, response helpers and constants. Do not create empty template files.

| Ownership group | Domains | Shared contract |
| --- | --- | --- |
| Identity and communication (Developer A) | auth, users, administrators, clients, engineers, messages, complaints (plus Prisma schema coordination, shared infrastructure, and Worker termination/profile writes inside `users` under the shared lock contract) | Actor identity, Active status, safe account DTOs, ownership rules |
| Client and site execution (Developer B) | work-requests, quotations, projects, tasks, inspections, workers | Scoped project policy, transaction helpers, project/task/worker DTOs |
| Procurement and stock (Developer C) | inventory, material-requests, material-transfers, supplier-offers, suppliers, payments | Decimal policy, locked stock operations, verifier semantics |

These are boundaries for the three Backend developers, not separate services.
One application composition root registers each module; developers should not
need to edit another domain's private repository. Shared interfaces must be
agreed before concurrent implementation. No subagents have been delegated.

## Identity and security

The existing browser sends `credentials: include`; preserve HttpOnly cookie
transport. Bearer-only auth is not recommended because it would replace the
established cookie transport unnecessarily. Use a modern salted password hash
that fits `Upassword`, explicit allowed origins and credentialed CORS, secure
headers, login rate limiting, strict Zod validation, redacted logs and
centralized safe ProblemDetails errors.

The session/revocation store remains an explicit design decision: the
approved schema has no session or token store. Recommend an infrastructure
session store for production revocable sessions rather than adding business
tables. Approve that infrastructure before provisioning it or adding its
production dependency. A signed cookie alone must not be described as fully
revocable after logout. Recovery also needs an approved token lifecycle and
mail provider. Block those capabilities honestly until supported.

Every protected request rechecks current account status and role. Resolve
roles from subtype membership and reject ambiguous/missing roles rather than
guessing; SQL does not enforce subtype exclusivity. Derive actor IDs from
authentication, never from submitted `adminId`, `senderId` or `clientId`.
Enforce row ownership before filtering/paging and return minimal permitted
directory fields. Client-side guards do not establish authorization.

Cookie-backed mutations require CSRF protection. Because bounded API-only
Frontend wiring is permitted in the future implementation phase, recommend a
session-bound synchronizer CSRF token fetched via proposed infrastructure route
`GET /api/v1/auth/csrf` and sent via `X-CSRF-Token` on mutations, reinforced by
configured Origin/Referer and JSON content-type validation. Test preflight,
missing/invalid CSRF tokens, missing/untrusted origins and form-style requests.
Deployment origins, cookie lifetime and SameSite policy must be explicit
configuration, not permissive defaults.

## Confirmed domain invariants

- Account statuses are exactly Active, Inactive and Pending. Pending and
  Inactive accounts cannot access protected application areas.
- Worker deactivation atomically changes status to Inactive, clears Task_ID
  and Assignment_date, and disables availability. Preserve both account rows,
  the User_ID and every referencing record.
- Worker assignment is one nullable FK. Main Engineer and Task Supervisor
  have distinct scopes derived from Leader_eng_id and Supervisor_eng_id.
- On hold and Completed projects reject operational writes. Exclude On hold
  projects from active calculations; only the authorized Administrator may
  reactivate one.
- Workers cannot approve completion or change other workers' tasks. A durable
  completion-review workflow is not yet defined by the handover; it must not
  be implemented as direct Worker completion or an invented history table.
- Payment.Admin_id denotes only the verifying Administrator. The non-null
  constraint and nullable Verification_date leave pre-verification/rejection
  persistence unresolved. Do not use the creator as a fake verifier.
- Internal transfers support exactly Warehouse-to-Project,
  Project-to-Warehouse and Project-to-Project, using the existing nullable
  project/warehouse fields. No warehouse-to-warehouse or supplier-delivery
  behavior is implied.
- PMRs and their material lines stay independent of transfers. Fulfilled
  requires no transfer ID. Do not add reservations, surplus, partial delivery
  tracking or implicit stock mutations.

Quotation acceptance locks the parent request/related quotations to prevent
accepted siblings. Project creation serializes use of its quotation without
inventing a schema UNIQUE constraint. Worker assignment locks the Worker and
rechecks the project/task scope. Inventory transactions lock source and
destination rows in a stable order, recheck available balances, and use
validated transitions to prevent duplicate posting. Retry serialization
failures with a bounded policy. Cumulative consumption needs an approved
stale-write policy; a row lock alone cannot detect stale absolute totals.

## Explicit owner decisions and Frontend boundary

Owner-approved Frontend boundary (synchronized with
`docs/Backend-Migration-Plan/ARCHITECTURE-DECISION.md` and
`FRONTEND-API-INTEGRATION-MATRIX.md`): **bounded API-only Frontend changes are
permitted in the future implementation phase, while all visual modifications
are strictly prohibited.** No Frontend edits are authorized during this
planning phase. The following source facts define the exact bounded API-only
wiring required during Phase 7:

1. `AdminPage.jsx:174` renders an unconditional pending-integration gate after
   successful API hydration; future API-only wiring injects live data/commands
   into the identical visual workspace via a data adapter.
2. `ClientPage.jsx:130` discards loaded project details into empty task/team/
   stock arrays; lines 153 and 157 reject edit/cancel locally; future API-only
   wiring connects `CLIENT-006`, `CLIENT-007`, `CLIENT-008`, and `COMM-005`.
3. `EngineerPage.jsx:135,158` sets empty project context and recipient data;
   task-save API handling drops description; future API-only wiring connects
   `ENG-013`, `COMM-005`, and scoped task context/worker projections.
4. `GET /api/v1/tasks` has two callers requiring different shapes: a paged
   task list and a Worker assignment composite. Recommend adopting dedicated
   `WRK-002` (`GET /api/v1/workers/me/assignment`) via a bounded `taskService`
   URL update so `GET /api/v1/tasks` stays a consistent paged collection.
5. Worker API commands currently handle startTask and messages only. Neither
   the handover nor the approved schema defines a completion-review request
   representation. Keep structured completion review explicitly blocked (BD-05)
   until the owner approves a persistence design; do not add unauthorized UI.

Other independently tracked decisions are payment pre-verification and
rejection attribution; transfer literals and debit/credit timing; PMR
transitions; cumulative-consumption concurrency; staff provisioning and Admin
department/recipient policy; recovery/session persistence; avatar storage;
recruitment persistence/retention; paging and task/contact projections.
The observed transfer seed uses `Warehouse to Project`; no live business rows
were inspected to establish approved literals for all three directions.

## Verification and release gates

Each domain stage uses meaningful service tests plus Supertest contracts and
real PostgreSQL integration/security tests. Test empty-database migrations,
object parity, invalid FK/PK/UNIQUE/CHECK writes, rollback, concurrent updates,
duplicate processing, cross-user access and sensitive-field exclusion.
Mocks are not database-integrity evidence. All test databases must be
explicitly disposable and isolated from SQL Server and production.

Before final cleanup require strict compilation, Prisma validation/client
generation, empty-database migration, unit/integration/security/contract
tests, production build, live health and database readiness. Preserve
`GET /health` compatibility; check database readiness separately.

After replacement passes, remove only the tracked .NET implementation and
proven generated .NET artifacts, update Backend/root documentation and
tooling, and re-run affected checks. Never remove database references,
handover documents, Frontend files or unrelated user work.

No commits, merges, or pushes are authorized during this planning phase.
During future approved implementation on `feat/wasla-pern-postgres-migration`,
the team may create logical local commits after independently verified
milestones (with explicit file staging, no unrelated changes, no history
rewriting, and no force pushes). Before merging into `main` or pushing to
`origin/main`, run every applicable final acceptance gate, inspect the full
diff, fetch/reconcile remote `main`, preserve all Frontend UI work during
integration, rerun checks after merge, then push without force. Any blocking
decision or failed critical gate prevents merging into `main` or pushing
unverified implementation.

## Current checkpoint and next action

Only discovery, planning, and final-review documentation has been added. There
is no Node Backend, PostgreSQL schema migration or completed API yet. Complete
29-table schema conversion is required; existing-record migration is excluded
from scope. Bounded API-only Frontend wiring is approved for the future
implementation phase while all visual design stays protected. C# is retained.
Nothing has been committed, staged, deployed or pushed.

Await owner approval of the synchronized blueprint and environment setup, then
execute Phases 0–2 (preservation baseline, PostgreSQL setup, and full 29-table
schema conversion), followed by independent confirmed domain stages. Keep
blocked operations explicitly blocked; do not claim the full migration complete
while they remain.
