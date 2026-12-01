# Testing and acceptance plan — WASLA PERN migration

Date: 2026-12-01 (Africa/Cairo). Status: future test strategy plus current planning-validation evidence. No Backend/Prisma/PostgreSQL implementation or test suite is created or executed by this plan. All proposed test paths/scripts below are future deliverables, not commands claimed available today.

## Current planning verification

All six required inputs exist and were loaded completely. Source DDL was parsed table-by-table, including the separate Worker ALTER TABLE. Current read-only local SQL metadata matched the inspected column types/bounds/nullability/identity flags, PK/UNIQUE key order and 46 FK endpoints/actions. The 25 CHECK names and four default expressions were present. A future per-predicate/boundary PostgreSQL suite remains necessary. Original schema SHA-256 is `7914ff5e0a699fc5bc8514e0e70c2429ae59fc10222e9d8fa1a885642c11662a`.

The earlier discovery recorded 76 passing Frontend Node tests and a successful production build. Those were previous checkpoint results, not newly run tests in this planning phase. This task changes documentation only, so current verification focuses on source/file preservation, complete mapping/endpoint coverage, document links and consistent approval boundaries. No live UI, production readiness, PostgreSQL migration or Backend passing-test claim is made.

## Confirmed schema-only acceptance boundary

Acceptance requires complete conversion of all 29 approved business tables, 151 columns and all keys, constraints, defaults, identities and relationships, with PostgreSQL implementation and versioned Prisma migrations applied to an empty target database. No ETL, record export/import, transfer of existing SQL Server rows, transferred-data checksums or source-record count comparison is required. Test schema behavior with newly created synthetic fixtures only; SQL Server records are not fixture inputs. Preserve schema.txt unchanged. This scope is confirmed and needs no further clarification.

## Test organization and reproducibility

| Suite | Proposed location / owner | Harness | Evidence required |
| --- | --- | --- | --- |
| Pure unit | backend/tests/unit/{identity,site,procurement} / A,B,C | Vitest; fakes allowed for service ports and deterministic clocks | Rule assertions, failure cases and meaningful red-green cycle |
| Database integrity | backend/tests/integration/database / A | Real isolated PostgreSQL, approved migration SQL and direct SQL probes | Actual SQLSTATE/constraint behavior, catalog parity and rollback |
| Domain integration | backend/tests/integration/{identity,site,procurement} / module owner | Real PostgreSQL, owned fixtures and actual repository/service | Multi-table outcomes, concurrency and transaction boundaries |
| HTTP contracts | backend/tests/contracts/<domain> / module owner | Supertest against injectable real app factory + actual test DB | Methods/paths/payload/status/envelope/error/scoping |
| Security | backend/tests/security / A with B/C cases | Real app, test cookies, approved session store and actual DB | Authentication, CSRF/CORS, role/row policy, secret exclusion/revocation |
| Frontend contracts | Existing Node tests plus targeted new cases / page owner | Existing test runner/mocked HTTP for client behavior | Mapping/paging/state/errors with no fake successful persistence |
| Browser/E2E | Existing frontend/scripts/verify-ui*.browser.js plus live cases / A,B,C | Real API and isolated PostgreSQL; deterministic visible fixture content | All six portals, interactions, route/visual/accessibility regression evidence |

Use Node/Express/Prisma/DB version pins recorded with the test report, a deterministic clock/business date, and a separate database per worker/run. Before any future destructive test setup, positively verify server/host/database/test-mode ownership and disallow dev/production/source targets. Migrate an empty database with versioned migrations; do not substitute db push. Parallel race tests need separate real connections and committed setup, not a single rolled-back connection. Session/recovery tests use the approved real store adapter; in-memory stubs cannot prove production revocation/distributed behavior.

## Database acceptance gates

| Gate | Exact acceptance evidence | Failure that blocks release |
| --- | --- | --- |
| DB-01 complete model | 29 business tables/models and 151 exact source→target column rows | Missing/invented model/column or unexplained type/nullability change |
| DB-02 primary keys | All 29 named PKs; all seven composite keys retain ordered columns | Simplified, reordered or invented composite/UNIQUE key |
| DB-03 foreign keys | All 46 named FK source/ref columns with NoAction update/delete and non-deferrable behavior | Lost relation, implicit Cascade/SetNull or ignored FK error |
| DB-04 source uniqueness | UQ_UserAccount_Email and no invented project/quotation/winner uniqueness | Email duplicate permitted under approved equality or model changed without approval |
| DB-05 source CHECKs | All 25 named predicates plus valid/boundary-invalid inserts | A CHECK represented only in validation or silently omitted |
| DB-06 defaults/identities | Four defaults and all 13 IDENTITY(1,1) generation policies tested | Different identity override/increment/clock/default semantics without approval |
| DB-07 SQL types | Integer bounds, numeric p/s, string length/Unicode, DATE and timestamp(0) roundtrips | Silent precision loss, date shift, type drift or truncation |
| DB-08 migration repeatability | Reviewed SQL applies to an empty test DB via migrate deploy; fresh clone reproduces it | Manual db push steps, unversioned DDL or non-repeatable local setup |
| DB-09 equality/time | BD-11/12/13 test fixtures and explicit accepted conventions | Unresolved key/zone/decimal semantics concealed by matching counts |
| DB-10 transactional integrity | Deliberate failure on later line/subtype rolls back header and every earlier effect | Partial financial, stock, registration, link or material-line writes |
| DB-11 schema-only boundary | Empty-database Prisma migration plus new synthetic fixtures; source schema hash unchanged | ETL/export/import scripts, copied SQL Server records or a data-transfer prerequisite introduced into this migration |

For each named PK/UNIQUE, assert direct-DB duplicate failure (23505). For each FK, assert invalid child plus referenced-parent delete/update failure (23503). For every CHECK, use otherwise valid required fields/FKs and assert 23514 only on the invalid boundary; exercise nullable branches separately. Required-column failure is 23502. Raw probes should use the PostgreSQL client’s error code/constraint name; ORM wrappers may expose different application codes. Catalog counts alone are insufficient.

Preserve source permissiveness where the DDL is permissive: UserAccount has no status CHECK; ProjectStock checks nonnegative quantities separately and does not constrain consumed<=allocated; TransferringDetails has no route CHECK; Project.Client_quotation_id is not UNIQUE. Direct-DB tests must not expect invented constraints. Separately prove the corresponding stricter service rules and authority checks. Prisma migration metadata is not a thirtieth business table.

## Backend build, contract and infrastructure gates

| Gate | Future command/interface | Required result |
| --- | --- | --- |
| BE-01 strict compilation | npm run typecheck → tsc --noEmit | Strict mode enabled; zero diagnostics, no broad any escape to bypass DTOs |
| BE-02 Prisma validation | npx prisma validate | All 29 mapped models/relations valid for selected PostgreSQL/Prisma versions |
| BE-03 generated client | npx prisma generate | Generation succeeds from the versioned schema; client/CLI/adapter versions agree |
| BE-04 schema verification | npm run verify:schema | Full source/Prisma/migration/live-catalog manifest diff accepted; all required counts exact |
| BE-05 suites | npm run test:unit / test:integration / test:security / test:contracts | All applicable tests execute and pass; skipped critical tests fail acceptance |
| BE-06 production build | npm run build | Compiled Node application starts with validated non-secret test configuration |
| BE-07 liveness/readiness | Real HTTP GET /health and proposed GET /ready | Compatible Healthy process response; readiness checks DB/required session store and returns safe 503 on outage |
| BE-08 request pipeline | Supertest unknown route, malformed JSON, invalid payload, overlarge body, safe internal error | Consistent JSON/ProblemDetails/status, no stack/query/secret leakage |
| BE-09 contract completeness | One fixture/test mapping for each accepted endpoint ID; proposals tracked separately | No documented implementation claim without route/service/DB evidence |
| BE-10 install/runtime parity | Fresh backend npm ci + locked versions/build/test startup | No global package, undocumented manual configuration or production seed password |

These npm scripts are to be created during implementation. The present Backend has no Node package, so they must not be reported as run/passing now. Format/lint checks are added and run when configured, without deleting or masking meaningful test/build diagnostics.

## Security acceptance gates

| Gate | Scenario | Required outcome |
| --- | --- | --- |
| SEC-01 unauthenticated | Every protected route without session | 401; no domain data/effect |
| SEC-02 statuses | Correct password for Pending/Inactive; existing cookie after deactivation | 403 with stable ACCOUNT_PENDING/ACCOUNT_INACTIVE where applicable; no protected access |
| SEC-03 roles | Forged role/admin/sender/client IDs and ambiguous subtype membership | Reject/derive identity server-side; no privilege escalation or guessed subtype |
| SEC-04 object scope | Client/Supplier/Worker/Engineer requests another user/project/task ID | Consistent approved 403/404 concealment; no leaked fields, counters or mutation |
| SEC-05 supervisor boundary | Supervisor attempts leader operations; Worker tries Completed or another task | Denied; Main Engineer permission never inferred from generic Engineer role |
| SEC-06 account fields | Profile/staff/status requests try salary/department/role/assignment escalation | Role-specific allowlist; only explicit authorized provisioning/lifecycle operations |
| SEC-07 sessions | Login rotation/fixation, cookie flags, logout/replay, expiration, store outage | Rotated protected cookie; invalidated/rejected old session; fail closed |
| SEC-08 CSRF/CORS | Missing/invalid token, malicious/missing origin, form-style request, allowed preflight | Mutation denied without token/trusted source; approved cross-origin credentials work |
| SEC-09 recovery | Unknown email, token expiry/reuse, reset race, old sessions after reset | Non-enumerating response only when real delivery workflow exists; one-time token; old credential fingerprint rejected |
| SEC-10 sensitive output | Auth/directory/role projections, errors and logs | No passwords/hashes/tokens/cookies/DSNs or unnecessary compensation/PII |
| SEC-11 rate/validation | Repeated sign-in/recovery, malformed/excessive input, injection strings | Agreed 429/422/400 behavior, bounded work; parameterized queries |
| SEC-12 department policy | Unknown Admin department, Finance calling People/Inventory routes | Approved code/config matrix enforced; no non-Finance→CEO fallback |

## Business-rule and concurrency acceptance

| Gate | Test setup / action | Exact invariant |
| --- | --- | --- |
| BR-01 registration | Force subtype insert failure after UserAccount create | Neither row persists; duplicate-email race yields one account and proper conflict |
| BR-02 Worker termination | Terminate assigned Active Worker; concurrently attempt assignment | Account/Worker IDs and references remain; Inactive, null task/date, false availability atomically |
| BR-03 assignment | Two Engineers assign one available Worker simultaneously; release another project’s Worker | At most one winning current assignment; unauthorized release denied; no history table |
| BR-04 project lifecycle | Invoke every operational write for On hold/Completed; unauthorized reactivation | Read-only enforced server-side; only approved Admin reactivates On hold; active stats exclude it |
| BR-05 task scope | Own Pending start vs another/completed/inactive task | Only own allowed Pending→In progress succeeds; Worker cannot approve completion |
| BR-06 quote acceptance | Two pending unexpired sibling quotations accepted on separate DB connections | One accepted result; competing response 409; no auto-created project |
| BR-07 project creation | Two creates consume same accepted quotation concurrently | Service serializes one creation; no invented source UNIQUE; forbidden/invalid-state create rejected |
| BR-08 task create plus assignment | First HTTP create succeeds, second assignment fails or times out | UI recognizes existing task and deliberate assignment recovery; no blind duplicate create |
| BR-09 inspection links | Invalid conducting Engineer or later WR link on inspection create | Entire header/link transaction rolls back; no pre-project P_ID=NULL inspection |
| BR-10 PMR | Duplicate/invalid material line; independent Fulfilled transition when approved | Header/lines atomic; requested quantities unchanged; no transfer FK or implicit stock write |
| BR-11 transfer routes | Every approved direction plus all-null, warehouse-only, both projects+warehouse, same project | Exactly three valid combinations; no warehouse-to-warehouse/supplier receipt |
| BR-12 transfer timing | Agreed Dispatch/Receipt steps from approved fixture balances | Only approved posting point changes source/destination; no sample-preview policy leaks |
| BR-13 transfer retry | Concurrent repeated dispatch/receipt and out-of-order transitions | At most one debit/credit per legitimate transition; no stage regression/reposting |
| BR-14 transfer rollback | Insufficient second material line, destination creation race, opposite transfers | No partial line/balance/status write; sorted locks/bounded retries; consumed balance untouched |
| BR-15 consumption CAS | Two requests read same base and submit new absolute totals; race with a transfer | One valid conditional write; stale base conflicts; consumed never exceeds allocation |
| BR-16 procurement | Supplier spoofing, closed CMR, material absent from CMR, duplicate lines | Session-owned offer, approved Open/date policy, unique valid priced/quantity lines; no CMR quantity invented |
| BR-17 offer decision | Expired/already decided offer; proposed CMR closure/winners | Approved owner policy only; no automatic stock receipt/payment/transfer |
| BR-18 payment | Pending create under unresolved verifier semantics; duplicate verify after approved design | No arbitrary verifier; blocked flow produces no saved success; real verification actor/time atomic |
| BR-19 communication | Worker/Supplier out-of-scope recipient; own historical conversation | One listing/sending policy, minimal display contacts, no synthetic durable unread/thread state |
| BR-20 optional persistence | Avatar/application/review/recovery request before storage approval | Honest unavailable/validation response, no fake ID/echoed saved image or invented account/table |

In race tests, assert final stored balances, entity counts and states, not only HTTP status. Include injected transaction failures and serialization/deadlock retry bounds. A unit mock cannot prove DB integrity. Do not claim network-level exactly-once creation for requests that have no approved idempotency key/domain uniqueness.

## Frontend acceptance gates

| Gate | Verification | Pass criterion |
| --- | --- | --- |
| FE-01 existing tests | In frontend, discover all src/**/*.test.js with rg and run Node’s built-in runner | Every existing test retained and passing; current package has no npm test script |
| FE-02 production build | npm run build in frontend | Auth plus all five dashboard bundles/routes/assets build successfully |
| FE-03 exact edit boundary | Review every changed Frontend hunk against the matrix | Data/API/state-only change; no CSS/assets/Poppins/layout/navigation/animation change |
| FE-04 Admin live state | Successful authorized reads, real empty reads, forbidden department, command failures | Existing visual workspace appears with live data; no unconditional successful-load gate, seed fallback or default CEO identity |
| FE-05 Client details/buttons | Open project tabs; edit/cancel eligible request; conflict/server failure | Real tasks/team/stocks; existing button contracts work and report truthful failures |
| FE-06 Engineer context | Supervisor-only project, crew, description save, stale stock form | Scoped contexts/worker projections/recipients present; description persists; stale update conflicts visibly |
| FE-07 Worker | Assignment/null/reassignment/deactivation/read-only states | Composite is coherent and account fields refresh; start only, authorized messages; no invented completion feature |
| FE-08 Supplier | Multi-page offers/payments/material/warehouse joins | Correct owner-specific data and factual names; no invented received stock |
| FE-09 transport and auth | CSRF rotation, anonymous bootstrap, bad login, expired session, status denial, logout failure | Existing gates/errors/loading are reused correctly; no false authenticated/expired state or automatic mutation retry |
| FE-10 profile and optional flows | Text update bare DTO; photo/application/reset while blocked or after approved setup | Same identity/role verified, error states truthful, persistence roundtrip proven before success |
| FE-11 paging/contacts | At least two pages with tied sort dates, empty/failing pages and former contacts | No lost/duplicate items, infinite fetch, wrong whole-workspace count or unauthorized directory exposure |
| FE-12 demo isolation | PROD with mode=dev-preview/flags and successful empty live collections | No demo store/identity switcher/fallback mutation; development preview still works under DEV only |
| FE-13 visual/interaction | Before/after browser snapshots with identical fixtures at desktop/mobile; existing supported theme/RTL/reduced-motion states | No unauthorized visual diff, lost drawers/dialogs/cards/tables/keyboard/focus/navigation/responsive behavior |
| FE-14 routes and empty/errors | Existing auth/admin/client/engineer/supplier/worker routes, nested paths, retry/offline/403/404/501 | No removed route/functionality; existing empty/loading/error components correctly reflect real state |

Example existing Frontend test command for future verification (PowerShell):

```powershell
$waslaTestFiles = @(rg --files src -g "*.test.js" | Sort-Object)
node --test $waslaTestFiles
npm run build
```

Browser visual proof is required before claiming visual completion. Use the repository’s current browser checks where practical and real authenticated API fixtures. A role guard or a mocked service test is not E2E authorization evidence. Keep baseline/output artifacts in established ignored verification locations, not staged build output.

## Git and release acceptance gates

| Gate | Required evidence |
| --- | --- |
| GIT-01 preservation | Starting/final branch, HEAD, index, tracked/untracked hashes; no deleted/overwritten user work |
| GIT-02 intended diff | Only intended migration paths and individually reviewed API-only Frontend hunks; no unrelated refactor |
| GIT-03 secrets/artifacts | Explicit staged-file audit; no .env credentials, tokens, build artifacts, temporary screenshots/logs or user ZIP included blindly |
| GIT-04 commit and release timing | No commit/merge/push during planning. During future implementation on `feat/wasla-pern-postgres-migration`, logical local commits are permitted only after independently verified milestones (explicit staging, no unrelated changes, no history rewriting). Merging into `main` and pushing to `origin/main` strictly require all mandatory final acceptance gates to pass (no force push) |
| GIT-05 legacy | Replacement passes before C#/sln/csproj/config cleanup; original schema/UI/references retained; no legacy archive workaround |
| GIT-06 main integration | Fetch/reconcile latest origin/main, stop UI conflicts, non-destructive integration, repeat required gates after merge, never force-push |
| GIT-07 reporting | Exact hashes/remote/push result plus actual schema/build/test/UI/legacy evidence; unresolved work remains visible |

## Evidence report and completion rule

Future acceptance reports record commit/tree, dependency/runtime/database versions, migration checksum, exact command, target identity without secrets, test counts, failures/skips and artifact location. Store executed schema proof at `docs/Database/PostgreSQL-Schema-Migration-Report.md`. Label mocks, source inspection and live integration separately. Owner decisions BD-01 through BD-18 remain open until recorded; a blocked mandatory workflow prevents the full migration/main-release claim unless the owner explicitly changes its acceptance scope.

Current deliverable verification stops at the synchronized planning documentation and `FINAL-REVIEW/` audit suite, with unchanged source files, database state, and Git history. No Backend implementation, install, migration, legacy deletion or code change follows automatically.
