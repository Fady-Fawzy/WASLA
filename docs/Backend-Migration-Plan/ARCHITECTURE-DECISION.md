# WASLA PERN architecture decision and review

Date: 2026-12-01 (Africa/Cairo). Status: recommended blueprint awaiting owner approval. This phase authorizes documentation only. No Backend/Frontend source, Prisma file, SQL schema, installed software or Git history may be changed.

## Evidence, precedence and current state

The six required input files exist and were read in full: `docs/Backend-Migration/Discovery.md`; the prior `docs/superpowers/specs/2026-12-01-wasla-pern-migration-design.md`; `schema.txt`; and the three `FINAL-REVISED/API-*.md` documents. An earlier displaced text splice in `Discovery.md` was repaired during final documentation synchronization, and all claims were independently verified against current source and SQL metadata. Preserve all input files in place. The owner-approved Frontend policy authorizes bounded API-only Frontend wiring in the future implementation phase while strictly prohibiting visual modifications, superseding the prior permanent read-only restriction. It does not authorize source changes now.

Verified repository: branch `feat/wasla-pern-postgres-migration`, HEAD `daca453af9b22f4860cb29c02ea7d3d7c30c824f`. Starting tracked/staged changes: none. Seven pre-existing untracked documents/archive files are preserved. The current Frontend tree at HEAD is `11bd8522d09af37f7ebc90321fcb93523e771444`; local main is not the migration base. Backend `Program.cs:1–9` maps controllers and `/health` only; there are no business controllers, authentication, Prisma or DbContext implementations. `frontend/src/App.jsx:12` onward retains auth and the five dashboard route groups.

`schema.txt` is the model authority: 29 tables, 151 columns, 29 PKs, seven composite PKs, 46 FKs, 25 CHECKs, one additional UNIQUE, 13 identities and four defaults. Full mapping and live metadata comparison are in [POSTGRESQL-SCHEMA-MAPPING.md](POSTGRESQL-SCHEMA-MAPPING.md). The revised API documents describe 66 IDs, not 66 implemented Backend endpoints: one C# health route, 39 UI-wired, 13 service-only, seven required/unwired and six proposals. Technical .NET advice in the old tracker (`API-INTEGRATION-STATUS.md:114,153`) is superseded by this PERN plan; its observed wire contracts remain evidence.

## Confirmed database migration scope

Owner-confirmed on 2026-12-01: convert the complete approved 29-business-table SQL Server schema to PostgreSQL, preserving every column, primary/composite key, foreign key, constraint, default, identity behavior and relationship. Generate the PostgreSQL implementation and version-controlled Prisma migrations for an empty target database. Existing SQL Server records are excluded: no ETL, export/import, record transfer or record-count reconciliation is required or permitted by this migration. Preserve schema.txt unchanged as the authoritative reference. This scope decision is confirmed and needs no further clarification; implementation still awaits the existing planning-phase approval.

## Recommended architecture

Use one modular Express application and one PostgreSQL business database. Recommended baseline: the existing Node 24 runtime, Express 5, TypeScript strict mode, Prisma 7, PostgreSQL 17, Zod and Vitest/Supertest. PostgreSQL 17 is a deliberately supported compatibility baseline, not a claim to be the newest major. Freeze compatible exact dependency versions and a database image digest during the approved environment stage, using a local lockfile; no package installation occurs now. Node 24 is within the current Prisma 7 supported Node ranges ([official requirements](https://docs.prisma.io/docs/orm/v7/reference/system-requirements)).

Keep physical `dbo` names and source scalar identifiers in the initial Prisma mapping. DTO mapping is an explicit boundary, so Frontend camelCase contracts do not dictate SQL naming. Use real foreign keys, named relations/constraints, parameterized queries and customized SQL migrations for unsupported features. Do not add business tables, inferred UNIQUE constraints, status enums or delete cascades. No microservices, event bus, generic CRUD generator or cross-domain repository dumping ground is required.

```mermaid
flowchart LR
  UI[Existing React UI] --> API[Express routes and controllers]
  API --> Guard[Session, Active status, role and row policy]
  Guard --> Svc[Domain services and transaction boundaries]
  Svc --> Repo[Module repositories and explicit DTO projections]
  Repo --> PG[(PostgreSQL 29 business tables)]
  Guard -. proposed infrastructure, approval required .-> Sessions[(Revocable session store)]
```

### Proposed file ownership and layout

```text
backend/
  package.json, package-lock.json, tsconfig.json, prisma.config.ts
  .env.example, .gitignore, README.md, Dockerfile, docker-compose.yml
  prisma/schema.prisma, prisma/migrations/, prisma/seed.ts
  src/app.ts, src/server.ts
  src/config/env.ts, src/config/database.ts
  src/middleware/authenticate.ts, authorize.ts, validate.ts
  src/middleware/error-handler.ts, not-found.ts, csrf.ts
  src/shared/errors/, logger/, responses/, utils/, constants/, types/
  src/shared/policies/project-access.ts
  src/shared/contracts/{identity,project-access,inventory}.ts
  src/routes/index.ts
  src/modules/{auth,users,administrators,clients,engineers}/
  src/modules/{work-requests,quotations,projects,tasks,inspections,workers}/
  src/modules/{inventory,material-requests,material-transfers}/
  src/modules/{supplier-offers,suppliers,payments,messages,complaints}/
  scripts/verify-schema.ts
  tests/unit/{identity,site,procurement}/
  tests/integration/{database,identity,site,procurement}/
  tests/security/, tests/contracts/, tests/fixtures/
```

This is a future file map, not files created by planning. `prisma.config.ts` is needed for the selected Prisma generation’s configuration; verify its exact datasource/adapter syntax before implementation. Recruitment/storage adapters are added only after BD-06 approval, not as fake populated modules. Do not create empty six-file module templates.

| Layer | Responsibility | Must not do |
| --- | --- | --- |
| Routes | Method/path, authenticate/authorize/validate, controller dispatch | Business-state transitions or raw SQL |
| Controllers | Read validated HTTP input, call service, return DTO/status/ProblemDetails | Trust submitted actor IDs or orchestrate multi-table writes |
| Services | Domain invariants, ownership policy, transactions and conflict handling | Serialize ORM entities directly or call another domain’s private repository |
| Repositories | Parameterized Prisma queries, locks and explicit projections using passed transaction | Own independent nested transactions or HTTP responses |
| Validation/types | Strict Zod input schemas, SQL bounds and public request/response contracts | Treat UI validation as authorization |
| Shared infrastructure | Env validation, safe logs, errors, actor types, clock, transaction client and policy ports | Grow into one global business-service file |

## Shared interfaces to freeze before parallel work

The integration owner publishes these TypeScript contracts, with schema/DTO fixtures reviewed by all three developers. Signatures are a design contract, not implemented functions:

```typescript
type Role = 'Administrator' | 'Client' | 'Engineer' | 'Supplier' | 'Worker';
type AccountStatus = 'Active' | 'Inactive' | 'Pending';
interface Actor { userId: number; role: Role; accStatus: AccountStatus; department?: string }
interface Page<T> { items: T[]; total: number; page: number; pageSize: number }
interface Problem { title: string; status: number; detail: string; traceId: string;
  code: string; errors?: Record<string, string[]>; accStatus?: AccountStatus }
type DbTx = Prisma.TransactionClient;
interface ProjectAccess {
  requireRead(tx: DbTx, actor: Actor, projectId: number): Promise<void>;
  requireOperational(tx: DbTx, actor: Actor, projectId: number, action: string): Promise<void>;
}
interface WorkerAssignmentView { worker: UserAccountDto; assignedTask: ProjectTaskDto | null;
  project: WorkerProjectDto | null; supervisor: ContactDto | null;
  mainEngineer: ContactDto | null; isReadOnly: boolean }
```

`Prisma` is the future generated client namespace; UserAccountDto/ProjectTaskDto/ContactDto/WorkerProjectDto are explicit schemas frozen against the matrix, not untyped passthrough objects. Role-scoped projections must exclude compensation from lookup contacts. Stock APIs retain decimal values as exact strings internally; public precision is BD-13. Repositories receive DbTx from the service so cross-table operations share one transaction.

## Authentication, session restoration and security

The real client uses cookie credentials (`apiClient.js:91` onward), not bearer tokens. Recommend an opaque random session identifier in an HttpOnly, Secure, Path=/ cookie, rotated after login; use a revocable infrastructure store such as Redis only after BD-07 infrastructure/cost approval. Do not add session or refresh-token business tables. An in-memory development store is explicitly non-production and cannot pass production revocation gates. Fail closed if a required session store is unavailable. [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

Approve idle/absolute/remember-me lifetimes before deployment; suggested starting values are 30 minutes idle, 12 hours absolute and 30 days for explicit remember-me, not settled business policy. Every protected request reloads current account status and subtype membership. Reject ambiguous/missing roles. Recheck permission and project state inside sensitive write transactions. Termination invalidates subsequent access even if a previous session cookie survives.

Recommend Argon2id with a vetted Node implementation, benchmarked parameters and a complete encoded hash within Upassword length 255. Never store or log passwords, session IDs, reset tokens or hashes; do not expose them in DTOs. Use generic invalid-credential responses, rate limiting and safe audit events. Dependency necessity and native/runtime compatibility must be checked before adding the hashing/session packages. [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

Now that future API-only wiring is allowed, recommend a session-bound synchronizer CSRF token, fetched through a proposed infrastructure `GET /api/v1/auth/csrf` response `{ csrfToken }`, sent as `X-CSRF-Token` on mutations. Support pre-authentication CSRF for login/registration; rotate/refetch the token when the session rotates and clear it on logout. Require trusted Origin/Referer and JSON where applicable; reject missing/invalid tokens. This planned infrastructure endpoint is additional to the original 66 catalog IDs and must be frozen with the team. SameSite and CORS are defense in depth, not substitutes for the token. [OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

Prefer same-origin production hosting through a reverse proxy. Configure exact development origins http://localhost:5173 and, when used, http://localhost:4173; allow credentials and only required headers/methods, including X-CSRF-Token. Never combine wildcard origins with credentialed CORS. Local HTTP may use a distinct development cookie configuration; production requires HTTPS. Cross-site hosting and third-party-cookie behavior must be tested before choosing SameSite=None. See [environment readiness](ENVIRONMENT-READINESS.md).

AuthContext currently turns failed bootstrap into unauthenticated state (`AuthContext.jsx:24–54`) and globally treats 401 as session expiry (`apiClient.js:116`, `AuthContext.jsx:64`). Future API wiring must distinguish an anonymous bootstrap/invalid sign-in from expiration of an established session. Propagate structured ACCOUNT_PENDING/ACCOUNT_INACTIVE denials into existing account gates without unlocking a workspace. Logout clears local state even on transport failure, but only confirmed server invalidation proves revocation.

## Authorization and domain rules

- Status vocabulary stays exactly Active/Inactive/Pending. Public registration creates Pending Client/Supplier plus UserAccount atomically. Internal staff provisioning, self-deactivation and returns to Pending need BD-10 policy.
- Worker termination sets account Inactive, Task_ID NULL, Assignment_date NULL and availability false atomically. Keep both rows and every reference; no history table.
- A Main Engineer is identified by Project.Leader_eng_id; a Task Supervisor by ProjectTask.Supervisor_eng_id. A supervisor cannot create project-wide tasks, allocate arbitrary workers, consume project stock or see unrelated projects merely through the Engineer role.
- On hold and Completed projects are operationally read-only. Only an authorized Admin may reactivate On hold; On hold is excluded from active calculations. Planning projects need explicit start policy, not an automatic exemption.
- Worker commands remain self-assignment read, Pending-to-In-progress start and authorized messages. No direct Worker completion. Current workerState.js:186–192 explicitly rejects completion/log requests; BD-05 must settle persistent review representation.
- Payment.Admin_id is exclusively Verified By Admin and remains NOT NULL. Do not use recording actor/client input as a verifier. Payment pre-verification/rejection remains BD-01 blocked.
- Transfers use exactly the three approved source/destination/warehouse combinations. No warehouse-to-warehouse or supplier receipt is implied. BD-02/03 settle literals, stages and stock posting.
- PMRs retain their lines and requested quantities independently of MaterialTransfer. Fulfilled needs no transfer FK and does not implicitly move stock. BD-14 settles transitions.

## Transactions, concurrency and retries

| Operation | Transaction and lock strategy | Required proof |
| --- | --- | --- |
| Registration/profile | UserAccount plus exactly one subtype in one DB transaction; email UNIQUE conflict maps to 409 | No orphan on subtype failure; no role/salary edits through profile |
| Worker termination/assignment | Lock UserAccount then Worker, then relevant Project and Task in a documented consistent order; reread Active/project scope before writing | Concurrent termination cannot restore availability or assignment; two assignments cannot both win |
| Quotation acceptance | Lock WorkRequest parent before sibling quotation check/update | Concurrent acceptances produce one winner; loser 409; no auto-project |
| Project creation | Lock accepted quotation before checking/creating project | One service-created project per approved quote without inventing source UNIQUE |
| Transfers | Read immutable routing, then lock involved Project rows in ID order, transfer header, then sorted stock tuples; recheck stage and post all effects together | Retry of a posted transition cannot debit/credit twice; no negative/overconsumed source |
| Consumption | Expected-value compare-and-set or agreed version/ETag, plus stock row lock and project check | Stale absolute totals conflict; a lock alone is not sufficient (BD-04) |
| PMR/CMR/offer creation | Header plus unique material lines in one transaction | Invalid line/FK rolls back whole create |
| Payment verify | Lock payment, recheck Finance authority/current state, set real verifier and time together | Duplicate verification blocked; whole flow awaits BD-01 |

Freeze one integration-owned order: affected UserAccount IDs ascending → Worker IDs ascending → WorkRequest → ClientQuotation → Project IDs ascending → ProjectTask IDs ascending → transfer header → stock tuples sorted by kind/location/material. A workflow skips unused classes and rechecks state after locking; immutable transfer routing can be read before locks to identify Project IDs. Account/Worker operations must not acquire shared locks in reverse order. Use short transactions, bounded serialization/deadlock retries (maximum three attempts), and never replay an external effect as if a DB retry made it idempotent. Creation requests without a unique domain key are not automatically safe to retry. Existing two-call task-create/assignment needs explicit partial-success handling, not a claim of cross-request atomicity.

## HTTP and errors

Preserve /api/v1 paths, JSON field names and health compatibility. Use 201 for confirmed creates, 200 for DTO reads/updates, 204 or the established ok response for logout, 400 for malformed JSON, 422 field validation, 401 absent/invalid session, 403 policy/CSRF denial, JSON 404 for concealed/not-found resources, 409 lifecycle/concurrency conflicts, 429 rate limiting and sanitized 500. Blocked/unimplemented capabilities must not return successful fake payloads; 501 with a stable unavailable code is a proposed explicit contract to freeze for blocked routes.

No arbitrary entity serialization. Public projections exclude Upassword, tokens and unnecessary salaries. Separate sender identity from authorized recipient selection. Health `/health` remains process liveness/plain text for compatibility; a proposed `/ready` probe checks DB and required session dependencies and is not an original catalog feature. Safe logs use traceId, action/result and allowed actor identifiers, with configured redaction and no request-body dumping.

## Integration and approval boundary

Recommend the dedicated Worker `/api/v1/workers/me/assignment` endpoint and a bounded taskService change. Keep GET /tasks a paged task collection. Keep all presentational JSX, CSS, assets, Poppins, animations, navigation, responsive behavior and routes. The current AdminPreviewShell cannot simply be rendered in production: it creates demo state, derives the profile from a Finance/CEO switch and executes local commands (AdminPage.jsx:285–343). Extract a shared presentational shell with data/actions injected, preserving the exact markup and preview path; live hydration/commands must never import seed state as persisted data.

All exact future Frontend file changes and every endpoint are assigned in [FRONTEND-API-INTEGRATION-MATRIX.md](FRONTEND-API-INTEGRATION-MATRIX.md). The three developers and integration owner are assigned in [THREE-DEVELOPER-WORK-DISTRIBUTION.md](THREE-DEVELOPER-WORK-DISTRIBUTION.md); phases and gates are in [IMPLEMENTATION-ROADMAP.md](IMPLEMENTATION-ROADMAP.md).

Approve the plan and environment before implementation. Resolve affected BD entries before enabling their workflows; independent approved modules can proceed afterward. This planning deliverable is complete when the synchronized migration plan documents and `FINAL-REVIEW/` audit suite are mutually consistent with zero source, database, or Git mutations. Full migration completion remains blocked until actual migrations, API/security/domain tests, Frontend visual checks, legacy cleanup and release gates pass. Do not commit, merge, push or start implementation during this documentation phase; during future implementation on `feat/wasla-pern-postgres-migration`, logical local commits are permitted after independently verified milestones, while merging into `main` and pushing to `origin/main` remain strictly gated on final acceptance.
