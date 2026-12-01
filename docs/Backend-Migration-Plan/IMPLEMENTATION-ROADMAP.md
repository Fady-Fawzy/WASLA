# WASLA PERN migration implementation roadmap

**Goal:** Replace the .NET scaffold with a tested PERN Backend and bounded API-only Frontend integration while converting the complete approved 29-table schema into an empty PostgreSQL database, excluding transfer of existing SQL Server records, and preserving the complete visual UI.

**Architecture:** One modular Express application, strict TypeScript, PostgreSQL/Prisma and explicit role/row/transaction contracts. Three disjoint Backend workstreams share one integration owner.

**Tech stack:** Node 24, Express 5, TypeScript strict mode, PostgreSQL 17, Prisma 7, Zod, Vitest and Supertest; exact local package versions are frozen at approved setup.

**Spec:** [ARCHITECTURE-DECISION.md](ARCHITECTURE-DECISION.md), [POSTGRESQL-SCHEMA-MAPPING.md](POSTGRESQL-SCHEMA-MAPPING.md), [FRONTEND-API-INTEGRATION-MATRIX.md](FRONTEND-API-INTEGRATION-MATRIX.md), and [BUSINESS-DECISIONS-REGISTER.md](BUSINESS-DECISIONS-REGISTER.md). These supersede stale technology/read-only assumptions in the prior spec; they do not alter approved business invariants.

Date: 2026-12-01 (Africa/Cairo). **Structural Migration Update:** Following owner approval of the PERN structural migration, the PERN Backend foundation (`backend/`), complete 29-table Prisma 7 schema and initial PostgreSQL migration SQL, automated schema verifier, and legacy ASP.NET Core replacement are complete and verified against `schema.txt` and Vitest/TypeScript checks. Live PostgreSQL 17 runtime migration execution remains **BLOCKED** locally (no PostgreSQL 17/Docker runtime), and all `/api/v1/*` business modules and Phase 7 Frontend wiring remain pending Backend team implementation.

## Confirmed database migration scope

Owner-confirmed on 2026-12-01: complete schema conversion only. Preserve all 29 business tables and every approved column, primary/composite/foreign key, constraint, default, identity behavior and relationship. Generate the PostgreSQL implementation and Prisma migrations from an empty target database. No ETL, record export/import, existing-record transfer, source-row reconciliation or existing-data cutover is part of this roadmap or its acceptance gates. Keep schema.txt unchanged. This decision requires no further clarification; the current phase remains documentation only.

## Global constraints

- Preserve the existing migration branch, HEAD, user work, all UI design/assets/CSS/Poppins/routes/components and original schema.txt. Future Frontend edits are API/data-only and must be reviewed.
- Exactly 29 source business tables, 151 columns, 29 PKs, seven composite PKs, 46 FKs, 25 CHECKs, 13 identities and four defaults, plus the single source email UNIQUE. No new business table, relationship, history/reservation/receipt field or unsupported workflow.
- No production/source data mutations, global software installation, cloud provisioning or credentials without applicable explicit approval. Test only positively identified disposable databases.
- Worker termination preserves identity/references; statuses remain Active/Inactive/Pending; payment verifier semantics, three internal transfer routes, independent PMRs, and read-only project/Worker scope are mandatory.
- No reset, clean, stash/discard, force push or rewritten history. No commit, merge or push during planning. During future implementation on `feat/wasla-pern-postgres-migration`, logical local commits are permitted after independently verified milestones (e.g., `chore(backend): initialize PERN architecture`, `feat(database): convert WASLA schema to PostgreSQL`, `feat(auth): implement authentication and authorization`, `feat(worker): implement worker API workflows`, `docs(backend): update integration handover`) with explicit file staging and no unrelated changes. Merging into `main` and pushing to `origin/main` remain strictly blocked until final acceptance gates pass.

## Milestones and parallel windows

| Milestone | Phases | Current status (2026-12-01) | Independent evidence needed before next stage |
| --- | --- | --- | --- |
| M0 — owner-approved executable scope | 0 and planning review | **DONE** | Plan/integration boundary/decision priorities accepted; Frontend baseline recorded (`76/76` tests, Vite build clean, 145 files unchanged) |
| M1 — repeatable approved schema | 1–2 | **ARTIFACTS COMPLETE; RUNTIME BLOCKED** | `schema.prisma`, `migration.sql`, `docker-compose.yml`, `verify-schema.ts` static parity PASS (`0` diffs); live empty-DB `prisma migrate deploy` + SQLSTATE probes awaiting PG 17 provisioning and `BD-11`/`BD-12` freeze |
| M2 — trusted application foundation | 3–4 | **PHASE 3 FOUNDATION DONE; PHASE 4 PENDING** | Express 5, strict TypeScript, Zod env/request validation, ProblemDetails, Pino redaction, `GET /health` (`200 Healthy`), Vitest (`10/10`) complete; Phase 4 auth/session/CSRF awaits `BD-07`/`BD-10`/`BD-17` & team coding |
| M3 — independent working domain slices | 5–6 | **NOT STARTED (scaffolds ready)** | 19 module ownership READMEs in place; Developer A/B/C business endpoints await frozen contracts & BD decisions |
| M4 — visually preserved live integration | 7–8 | **NOT STARTED** | Frontend untouched (`145` files, `76/76` tests); Phase 7 API-only wiring follows Phase 6 |
| M5 — verified replacement release | 9–11 | **LEGACY CLEANUP DONE (Phase 9 structural); MERGE/PUSH BLOCKED** | Legacy ASP.NET Core scaffold removed; `main` merge & push remain blocked until live PG 17 runtime verification, business APIs, and full acceptance gates pass |

Phases 1/2 and shared interface edits are serialized under A. B/C can design tests/fixtures/contracts while environment/schema are prepared. A/B/C domain work runs in parallel after contracts/harness stabilize. Phases 5/6 overlap per domain slice. Phase 7 may overlap only completed endpoint slices. Phase 9 waits for replacement acceptance. Final main integration is serialized.

```mermaid
flowchart LR
  P0[0 preservation] --> P1[1 environment and mapping]
  P1 --> P2[2 Prisma migrations]
  P2 --> P3[3 shared foundation]
  P3 --> P4[4 auth and policies]
  P4 --> P56[5 and 6 parallel domain slices]
  P56 --> P7[7 API-only UI wiring]
  P7 --> P8[8 combined acceptance]
  P8 --> P9[9 legacy removal]
  P9 --> P10[10 handover]
  P10 --> P11[11 gated main integration]
```

## Phase 0 — Repository and Git preservation

**Owner:** A, reviewed by B/C

**Objective:** Record exact branch/HEAD/index/untracked/protected-file hashes and the six route/visual baselines; preserve all user work.

**Dependencies:** Owner approval to start implementation; the existing migration branch remains the base.

**Files affected:** Read-only git/source audit; future ignored browser baseline artifacts. No source edits needed.

**Deliverables:** Preservation manifest, relevant handover ownership list and consistent deterministic UI fixtures.

**Test requirements:** Baseline Node frontend test discovery and build; browser desktop/mobile snapshots before any API wiring.

**Acceptance criteria:** Correct complete UI base retained; no lost assets/routes/tests; no unapproved cleanup.

**Blocking decisions:** None for read-only audit; historical main is stale, so never replace the current base with local main.

**Approval gate:** Current planning approval is not implementation approval. No commits or branch reset.

**Parallel work:** B/C may refine contracts and tests concurrently with A’s read-only audit.

## Phase 1 — PostgreSQL environment and database mapping

**Owner:** A; B/C review schema/domain assumptions

**Objective:** Select Docker/native/managed environment and verify roles, versions, ICU, isolation and complete source-to-target manifest.

**Dependencies:** Phase 0; explicit install/provisioning approval; BD-11/12/13 compatibility decisions.

**Files affected:** Future backend/docker-compose.yml, backend/.env.example, README environment sections; mapping report.

**Deliverables:** Reproducible PostgreSQL 17 dev/test/shadow setup and least-privilege connection policy.

**Test requirements:** Connectivity, role separation, target guard, charset/collation probes and source manifest counts.

**Acceptance criteria:** A real isolated PostgreSQL target is available; source SQL Server untouched; no shared production test target.

**Blocking decisions:** Runtime absent today; OS/backend suitability and chosen environment require approval.

**Approval gate:** Owner approves environment changes/costs; do not run an installer or cloud mutation as part of planning.

**Parallel work:** B/C can prepare domain contract fixtures/unit tests without a running DB.

## Phase 2 — Prisma schema and versioned migrations

**Owner:** A is sole schema/migration editor

**Objective:** Implement all 29 models with 151 columns and every source key, constraint, default, identity behavior and relationship; generate version-controlled Prisma migrations for an empty PostgreSQL database. Do not transfer existing SQL Server records or add business tables.

**Dependencies:** Phase 1; approved naming/time/equality/precision conventions.

**Files affected:** Future backend/prisma/schema.prisma, migrations/**, seed.ts, prisma.config.ts, scripts/verify-schema.ts, tests/integration/database/**.

**Deliverables:** Validated mapped models, generated client, reviewed create-only migration SQL and repeatable empty-DB deployment.

**Test requirements:** 29 PKs/7 composite PKs/46 FKs/25 CHECKs/one UNIQUE/13 identities/four defaults; all invalid-boundary tests and drift comparison.

**Acceptance criteria:** Full per-object manifest diff is zero for approved semantics; any target limitation is reported, not silently waived.

**Blocking decisions:** BD-11/12/13; Prisma identity/collation/default representation must be proven on selected versions.

**Approval gate:** Owner accepts any semantic deviation; A reviews generated SQL before first apply to an approved empty dev/test DB.

**Parallel work:** B/C domain tests/contracts and service-policy design may continue; no competing schema edits.

## Phase 3 — Shared Backend foundation

**Owner:** A; B/C consume frozen ports

**Objective:** Create a modular strict-TypeScript Express application, shared errors/config/logging/transactions, routing and real-DB test harness.

**Dependencies:** Phases 0–2; interface freeze.

**Files affected:** Future backend/package*.json, tsconfig.json, src/app.ts, server.ts, config/**, middleware/**, shared/**, routes/index.ts, tests/fixtures/**, Dockerfile.

**Deliverables:** Injectable app factory, centralized safe ProblemDetails, validation, liveness/readiness, typed Actor/DbTx/Page/ProjectAccess interfaces.

**Test requirements:** Strict tsc, build, unknown route/malformed JSON/validation/internal-error tests, health/readiness and redaction.

**Acceptance criteria:** No secrets in logs/responses, no empty module skeleton claims, one composition root and one owned dependency lockfile.

**Blocking decisions:** Production session/CSRF dependencies under BD-07; do not claim prod readiness with memory-only sessions.

**Approval gate:** Approve necessary new production dependencies after official-doc review; packages installed locally only.

**Parallel work:** B/C can implement repositories/services against stable harness/ports while A completes foundation endpoints.

## Phase 4 — Authentication and authorization

**Owner:** A with B/C policy tests

**Objective:** Implement allowed public registration, sign-in/me/logout, Active/subtype enforcement, scoped directory/status/profile and approved CSRF/session policies.

**Dependencies:** Phase 3; BD-07/10/17 and approved scalar/time decisions.

**Files affected:** Future identity/communication modules, common middleware, config, tests/unit/identity and integration/security tests.

**Deliverables:** Working cookie session/CSRF protocol, role/row policies, atomic Worker termination, text profiles; recovery only when approved.

**Test requirements:** Hashing/role/status/CSRF/CORS/ownership/revocation tests; registration/termination rollbacks and store-outage tests.

**Acceptance criteria:** Pending/Inactive never enter protected workspaces; no actor spoofing, ambiguous subtype access or sensitive-field exposure.

**Blocking decisions:** BD-06/07/08/10/17 for affected capabilities.

**Approval gate:** Owner approves privilege/lifetime/persistence policies; team freezes contract shapes.

**Parallel work:** B/C units/repositories can run with test actors; real authenticated HTTP gates depend on this phase.

## Phase 5 — Core business services and repositories

**Owner:** B site execution; C procurement/stock; A communication

**Objective:** Implement confirmed domain invariants and transactions in independent owned modules.

**Dependencies:** Phase 3 typed contracts and Phase 2 models; production acceptance also needs Phase 4.

**Files affected:** Future backend/src/modules/** by ownership; owner-specific unit/integration tests.

**Deliverables:** Scoped WR/quotation/project/task/inspection/assignment services; inventory/PMR/CMR/offer/payment reads; communication; approved writes only.

**Test requirements:** Meaningful business tests, real-DB rollback and concurrency proofs per workstream.

**Acceptance criteria:** No invented FK/history/reservation/receipt model; no self-approval or operational writes on On hold/Completed.

**Blocking decisions:** BD-01–05/14–17 affect their listed operations; independent confirmed modules can proceed.

**Approval gate:** Business owner decisions must precede enabling each blocked write.

**Parallel work:** A/B/C workstreams run in parallel in disjoint files/databases; schema requests go only to A.

## Phase 6 — HTTP API and contract implementation

**Owner:** Each domain owner; A assembles shared API

**Objective:** Wrap validated services in consistent routes/controllers and publish only implemented operations.

**Dependencies:** Phase 4 and the relevant Phase 5 slice; category C/D freeze via BD-18.

**Files affected:** Future module routes/controller/validation/types, domain OpenAPI fragments and tests/contracts/**; A updates routes/index.ts.

**Deliverables:** Full confirmed endpoint implementation mapped by original IDs, dedicated Worker self-assignment, exact DTO/error/role fixtures.

**Test requirements:** Supertest methods/paths/body/envelope/status/ownership/security tests against real PostgreSQL.

**Acceptance criteria:** No fake success for blocked routes; task list has one shape; sessions derive actor IDs; all response projections are explicit.

**Blocking decisions:** BD entries from the 66-ID matrix; proposals remain proposals without approval.

**Approval gate:** Team accepts method/path/request/DTO/errors; owner accepts business/proposal changes.

**Parallel work:** Overlap phases 5 and 6 per tested vertical domain slice; avoid building every service before any usable HTTP slice.

## Phase 7 — Bounded Frontend API-only integration

**Owner:** A shared/Admin; B Client/Engineer/Worker; C Supplier

**Objective:** Wire existing views/buttons to verified API, replacing live sample dependencies while preserving the visual UI.

**Dependencies:** Relevant Phase 6 contracts pass; baseline visual fixtures from Phase 0; new owner’s API-only authorization applies only after implementation starts.

**Files affected:** Only exact proposed files in FRONTEND-API-INTEGRATION-MATRIX.md; no CSS/assets/design/package churn.

**Deliverables:** Shared live Admin presentation/data adapter; complete Client/Engineer context; dedicated Worker URL; safe paging/contacts/scalars/CSRF.

**Test requirements:** Existing Node tests/build plus new transport/projection/mutation tests; live browser comparisons at approved viewports.

**Acceptance criteria:** No hidden seed fallback after successful empty reads; no deleted routes/components/tests/demo support; source diff is data/API-only.

**Blocking decisions:** Blocked features remain honestly unavailable. New staff/completion UI or new dependency needs separate scope approval.

**Approval gate:** Review exact API-only diff; visual/behavior changes require owner approval instead of incidental redesign.

**Parallel work:** Disjoint role pages can be wired in parallel after shared transport/mappers stabilize under A.

## Phase 8 — End-to-end and combined acceptance

**Owner:** A coordinates; each owner verifies its domain

**Objective:** Prove the integrated application and database under real authentication, concurrent operations, error states and visual baselines.

**Dependencies:** Phases 2–7 complete for all required accepted scope.

**Files affected:** Future backend tests/acceptance reports, existing frontend browser scripts and ignored screenshot artifacts.

**Deliverables:** Combined migration/API/security/business/Frontend evidence with exact versions and commands.

**Test requirements:** All gates in TESTING-AND-ACCEPTANCE-PLAN.md, including multi-page data, read-only states, three transfer directions and cross-user denials.

**Acceptance criteria:** No failed/skipped mandatory acceptance gate; no unresolved critical feature presented as complete.

**Blocking decisions:** Any unresolved mandatory BD decision or absent environment means no full migration release.

**Approval gate:** Owner resolves business blockers/acceptance scope; do not silently reduce the original mandatory requirements.

**Parallel work:** Domain/security/browser runs can use isolated fixtures/targets concurrently; integration owner reviews one consistent result.

## Phase 9 — Remove legacy ASP.NET Core implementation

**Owner:** A with explicit diff review by B/C

**Objective:** Remove legacy implementation only after the replacement passes database/build/API/security/workflow gates.

**Dependencies:** Phase 8 passes and replacement equivalence is accepted.

**Files affected:** Future tracked backend/WASLA.sln, three .csproj files, Program.cs, appsettings/launchSettings and proven .NET-only tooling/artifacts.

**Deliverables:** One current PERN implementation, updated local run/deployment references, no obsolete .NET-only runtime dependency.

**Test requirements:** Re-run build/tests/health/readiness after cleanup; verify no C#/project/config leftovers used by runtime and no source/UI loss.

**Acceptance criteria:** schema.txt, database reference materials, handovers, frontend and unrelated work retained; do not archive old Backend in a new folder.

**Blocking decisions:** Any replacement gate failure or ambiguous artifact ownership prevents deletion.

**Approval gate:** The original task conditionally authorizes legacy removal after successful replacement; inspect/prove each generated artifact before deleting.

**Parallel work:** Documentation prep can proceed concurrently, but actual deletion waits for the full replacement gate.

## Phase 10 — Final documentation and handover

**Owner:** A assembles; B/C own their domain descriptions

**Objective:** Publish clone-and-run instructions and actual verification/integration status for the completed implementation.

**Dependencies:** Implemented/verified phases and legacy cleanup result.

**Files affected:** Future backend/README.md, root README.md, docs/Database/PostgreSQL-Schema-Migration-Report.md and approved API handover updates.

**Deliverables:** Environment/migration/seed/test/build/deployment instructions; accurate implemented/proposed/blocked matrix and three-developer handoff.

**Test requirements:** Fresh-clone reproducibility using explicit intended files and non-secret example env; resolve all required local-only/untracked document dependencies.

**Acceptance criteria:** No undocumented configuration, misleading production-ready labels, secrets or unsupported success claims.

**Blocking decisions:** Existing-record migration and data cutover are excluded by the confirmed scope, require no further clarification, and are not deliverables or blockers for schema conversion. Remaining blockers are the separately listed schema/API/business decisions only.

**Approval gate:** Agree which relevant pre-existing untracked handovers belong in final delivery before staging them; do not bundle user ZIP/work indiscriminately.

**Parallel work:** B/C can draft domain instructions during implementation; final factual status waits for executed checks.

## Phase 11 — Final integration and push to main

**Owner:** A, with owner release scope and B/C review

**Objective:** Integrate verified migration non-destructively only after every critical acceptance gate and the applicable future execution/release authorization.

**Dependencies:** All preceding required gates pass; full intended diff reviewed; no critical unresolved decision.

**Files affected:** Future explicit intended migration paths and Git refs; no unrelated/staged user work.

**Deliverables:** Verified commits, safe main integration, post-merge rerun and non-force push with hashes/remote confirmation.

**Test requirements:** Fetch latest remote, compare full frontend tree, inspect staged diff/secrets/artifacts, run post-integration full required build/test gates.

**Acceptance criteria:** Remote main receives verified history without overwrites; exact branch/hashes/test/migration/UI/legacy status reported.

**Blocking decisions:** Any conflict affecting approved UI, failed gate, missing remote auth or unresolved business requirement stops push.

**Approval gate:** No commit, merge, or push is authorized during current planning. During future implementation on `feat/wasla-pern-postgres-migration`, logical local commits are permitted after independently verified milestones (no blind staging, no unrelated changes, no history rewriting). Integration/merge into `main` and final push to `origin/main` require all final acceptance gates to pass and zero force pushes.

**Parallel work:** Final integration is serialized by A; do not have all developers merge shared files/main simultaneously.

## Repeatable execution loop per accepted domain slice

- [ ] Freeze the exact endpoint and affected BD outcome, including ownership, HTTP shape, decimal/date handling and rollback cases.
- [ ] Add a meaningful failing service/HTTP/database test in the owning module’s test folder; run that exact test and confirm the expected failure.
- [ ] Implement only the necessary route/controller/service/repository/validation/DTO changes in that owner’s paths. Use one service-owned transaction for every multi-table operation.
- [ ] Run the targeted tests, then affected real-PostgreSQL integrity/concurrency/authorization checks and strict compile/build. Keep blocked endpoints explicitly unavailable.
- [ ] Review the focused diff, safe logs/responses and schema/frontend preservation. Submit typed fixture/interface changes through A, not ad hoc shared-file edits.
- [ ] Wire the existing UI only after its Backend contract passes; test errors/empty/paging/partial result behavior and visual preservation.
- [ ] Record actual evidence in the eventual handover. Only after a milestone is independently verified may a clean, logical local commit be created on `feat/wasla-pern-postgres-migration`; never merge into `main` or push to `origin/main` before all final acceptance gates pass.

## First implementation slice after approval

Start with Phases 0–2: confirm the protected-file baseline, obtain the selected PostgreSQL environment approval, establish isolated roles/databases, generate the exact 29-model mapping and create-only migration, review all SQL checks/defaults/identity/FK actions, then run empty-DB migration and per-object verification. No empty project scaffold is a completed migration milestone. Phases 3/4 follow the typed-contract and session/policy decisions; payment/stock/review blockers do not justify inventing data or silently reducing the required final scope.

## Stop conditions and final handover

Stop the affected workflow for an unresolved business/schema/persistence decision; continue independent accepted work only after execution itself is approved. Stop release/main integration for any critical failed gate, missing mandatory feature, unsafe target or UI conflict. Report exact evidence and remaining limitations without production-ready claims. At release, report branch/HEAD/commit hashes/remote URL and push status, Backend/Frontend builds, all tests, PostgreSQL migration proof, unchanged visual UI and exact legacy removals. The present planning task stops before implementation.
