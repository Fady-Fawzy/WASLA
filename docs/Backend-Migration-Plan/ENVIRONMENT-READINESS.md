# PostgreSQL environment readiness and setup recommendation

Date: 2026-12-01 (Africa/Cairo). Status: `backend/docker-compose.yml` (PostgreSQL 17 service with named volume & healthcheck) and `backend/.env.example` are now created, and the PERN Backend + Prisma 7 project is initialized in `backend/`. However, **no local PostgreSQL 17 or Docker runtime is installed on this machine**, so live database execution remains blocked. No global installation, cloud provisioning, or SQL Server mutation was performed.

## Verified local facts

| Check | Observed result | Limit |
| --- | --- | --- |
| node --version / npm --version | v24.15.0 / 11.12.1 | Existing runtime, no install/update needed for planning |
| Get-Command docker, psql, initdb, pg_ctl | No match on PATH | Does not prove no portable copy exists |
| Targeted standard install folders / service inventory | No PostgreSQL or Docker installation/service identified | No broad profile/application deletion or modification |
| SQL Server | MSSQLSERVER running; local WASLA_DB accessible with Windows auth | Read-only metadata queries only; source retained |
| Operating system | Microsoft Windows 11 Pro, 64-bit, version 10.0.26300 | Docker eligibility still needs supported build/backend checks |
| Hardware metadata | HypervisorPresent=true, approximately 23.7 GiB RAM | Does not prove WSL version/features or Docker daemon readiness |
| Database collation | SQL_Latin1_General_CP1_CI_AS | Source parity testing is BD-12 |
| Existing Backend connection | Legacy ASP.NET Core / `appsettings.json` removed; replaced with `backend/.env.example`, `backend/prisma.config.ts`, `backend/docker-compose.yml`, and `backend/src/config/env.ts` | PERN project + Prisma 7 config generated; no local PostgreSQL 17 instance running yet |
| Local backend npm dependencies | `backend/package.json` & `backend/package-lock.json` installed locally (310 packages; Prisma `7.10.1`, Express `5.3.0`, Zod `4.6.7`, Vitest `5.1.2`, Supertest `7.3.2`, TypeScript `5.9.3`) | Installed locally inside `backend/`; zero global packages installed |

## Required dependencies vs. optional tools

The planned PERN Backend uses Node.js, Express, TypeScript, PostgreSQL, Prisma, Zod, Vitest, and Supertest. No SQL Server-to-PostgreSQL data migration environment or ETL toolchain is required.

| Component | Classification | Current machine status (2026-12-01) | Role in implementation phase |
| --- | --- | --- | --- |
| Node.js (`v24.15.0`) & npm (`11.12.1`) | **Required** (local runtime) | Available (`C:\Program Files\nodejs\`) | Runs future PERN Backend, Prisma CLI, TypeScript compiler, Vitest, and existing Frontend |
| Git | **Required** (local VCS) | Available (`C:\Program Files\Git\cmd\git.exe`) | Branch management, milestone commits on `feat/wasla-pern-postgres-migration`, and gated `main` integration |
| PostgreSQL 17 (isolated dev/test/shadow instances) | **Required** (database runtime) | **Not available** (`psql`, `postgres`, `pg_isready`, and PostgreSQL service absent) | Target database for the 29-table converted schema, Prisma migrations, and real-DB integration tests |
| Express, TypeScript, Prisma, Zod, Vitest, Supertest | **Required** (project-local `backend/` npm dependencies) | **Installed locally** in `backend/node_modules/` with `backend/package-lock.json` | Prisma `7.10.1`, Express `5.3.0`, Zod `4.6.7`, Vitest `5.1.2`, Supertest `7.3.2`, TypeScript `5.9.3`; zero global packages |
| Docker Desktop & Docker Compose | **Optional** (recommended container runner) | **Not available** (`docker` absent; `C:\Program Files\Docker` absent) | Recommended reproducible way to run pinned PostgreSQL 17 and optional Redis; native Windows PostgreSQL 17 or isolated managed dev PostgreSQL are valid alternatives |
| Redis (or equivalent revocable session store) | **Optional until BD-07 approval** (required for production session revocation) | Not installed / not provisioned | Production-grade revocable session and password-recovery token store once BD-07 is approved |
| Local SMTP sandbox (e.g., Mailpit) | **Optional** (conditional on BD-07) | Not installed | Local verification of password-recovery email delivery if BD-07 enables email recovery |
| GUI database client (pgAdmin / DBeaver) | **Optional** | Not checked / not required | Developer convenience for inspecting PostgreSQL tables alongside `psql` and Prisma Studio |
| Playwright browser harness | **Optional for Backend-only / Required for Phase 7–8 visual QA** | Existing Frontend scripts present (`frontend/scripts/verify-ui*.browser.js`) | Multi-viewport visual and interaction regression verification during Phase 7–8 |

## Options and recommendation

| Option | Setup requirements | Advantages for three developers | Security/operational costs | Recommendation |
| --- | --- | --- | --- | --- |
| Docker Desktop with Compose | Explicit owner install approval; supported Windows/WSL2 or Hyper-V backend, virtualization, disk/RAM, license eligibility and updated installer | Reproducible pinned PostgreSQL major/image, disposable tests, predictable CI parity; separate local DB/container per developer | Exposes a daemon and persistent volumes; restrict port binding; control test cleanup and resource use | Recommended after approval and preflight |
| Native Windows PostgreSQL | Explicit installation/service/account approval and supported installer/version | Runs without Docker; straightforward local psql and independent DBs | More manual version/ICU/config/backup parity; test isolation/cleanup needs careful role separation | Preferred fallback if owner declines Docker/WSL workload |
| Managed development PostgreSQL | Explicit external provisioning/cost/region/access approval, TLS, network policy, role/database permissions | No local database installation; shared schema visibility | Network latency, credentials, cost, shadow-DB restrictions, accidental shared-data modification | Alternative when no local install is allowed, using isolated dev/test databases, never production |

Docker is not installed merely because HypervisorPresent is true. Before an approved install, verify current WSL/backend requirements, Windows support and subscription applicability in [Docker’s Windows installation guide](https://docs.docker.com/desktop/setup/install/windows-install/). No global package installer or installation command is run during this phase.

Recommend PostgreSQL major 17 for a supported, explicit compatibility baseline across local/CI/deployment. This is not the newest-major claim. Pin the reviewed current patch and immutable image digest when environment setup is approved, and record it in the acceptance report. Verify ICU availability and the same collation library/version in all environments before accepting BD-12. Do not use an unpinned latest tag. [PostgreSQL 17 documentation and supported-version listing](https://www.postgresql.org/docs/17/index.html).

## Confirmed empty-database target

Provision only a new/empty PostgreSQL development or test database for the approved complete 29-table schema and Prisma migrations. Do not initialize it from SQL Server record exports, copied datasets or existing IDs/sequence positions. No ETL or record transfer is required. Approved seeds and fixtures are newly created synthetic data for testing schema/application behavior. Preserve schema.txt and the SQL Server database unchanged. This scope decision is confirmed and needs no clarification.

## Connection and isolation design

- Bind the development PostgreSQL port only to 127.0.0.1, for example host 5433 to container 5432. Containers use their internal service hostname, not localhost. Do not publish SQL Server or PostgreSQL to the LAN/internet for convenience.
- Each developer uses its own local database, e.g. wasla_dev_a, wasla_dev_b, wasla_dev_c. Keep migration/shadow/test databases distinct. CI uses a separate PostgreSQL service/container with no production credentials.
- Runtime role has only required DML/read permissions in dbo; migration role owns permitted DDL; shadow/test provisioning roles are confined to designated disposable databases. Runtime credentials must not be superuser or able to create/drop unrelated databases.
- Development containers use explicit named persistent volumes with documented ownership/backups. Test containers/databases are explicitly labeled disposable. No volume removal, migrate reset, drop or cleanup is authorized by this planning document.
- Managed connections require certificate validation and explicit allowlisting/private networking where supported. Keep actual connection strings in ignored local env or an approved secret manager; no credentials in Git, logs, Frontend VITE variables, screenshots or email.

## Proposed environment variables

These names are a future `.env.example` contract. All secrets below are intentionally unspecified. No .env file is created here.

| Variable | Purpose / proposed local policy |
| --- | --- |
| NODE_ENV | development/test/production, validated exactly |
| PORT | 5080 for compatibility with current VITE_API_BASE_URL default |
| DATABASE_URL | Runtime PostgreSQL role and wasla_dev_<owner>, schema dbo |
| MIGRATION_DATABASE_URL | Dedicated CLI DDL role; Prisma config uses it for approved migration commands |
| SHADOW_DATABASE_URL | Dedicated disposable shadow DB; never equal to runtime/source/production target |
| TEST_DATABASE_URL / TEST_MIGRATION_DATABASE_URL | Isolated test runtime/DDL roles; distinct from every dev/production database |
| ALLOWED_ORIGINS | Exact approved origins; local 5173 and optional preview 4173; no wildcard |
| SESSION_STORE_URL | Approved infrastructure store only after BD-07; Redis is recommended, not provisioned |
| SESSION_SECRET | Random secret managed outside Git; no default value |
| SESSION_IDLE_SECONDS / SESSION_ABSOLUTE_SECONDS / REMEMBER_ME_SECONDS | Owner-approved lifetimes; architecture’s values are proposals |
| COOKIE_NAME / COOKIE_SECURE / COOKIE_SAMESITE | Separate development HTTP and production HTTPS policy; production HttpOnly/Secure, Path=/ |
| CSRF_HEADER_NAME | Proposed X-CSRF-Token; exact header/CORS/rotation contract frozen with the team |
| DB_TIME_ZONE / BUSINESS_TIME_ZONE | Approved BD-11 convention; DATE stays calendar-only |
| LOG_LEVEL / TRUST_PROXY | Validated deployment values; trust proxy only for known infrastructure, not true blindly |
| RECOVERY_TOKEN_TTL_SECONDS / MAIL_PROVIDER_* | Approved recovery/mail design only; no token/provider secret defaults |
| AVATAR_STORAGE_* / RECRUITMENT_STORAGE_* | Only if BD-08/06 select approved infrastructure; not required for independent text profile/read modules |
| VITE_API_BASE_URL | Public base URL only; never DB/session/mail secrets |

Example URL shape only: `postgresql://wasla_app:REPLACE_LOCALLY@127.0.0.1:5433/wasla_dev_a?schema=dbo`. REPLACE_LOCALLY is a template marker, not a provided password. URL-encode reserved password characters using appropriate tooling without printing the real URL. Backend env validation must reject missing production secrets and unsafe target reuse.

## Development and test database strategy

Use a separate test server/container where practical, or at minimum a distinct explicitly disposable database per test worker. A test setup guard must compare host/port/database against the application target, require an explicit test mode and a name matching `wasla_test_<unique-run-id>`, and reject known dev/production/source targets. A name check alone is insufficient. Provision/drop only these positively identified resources after future approval. Never use WASLA_DB, an existing developer database or another developer’s fixtures for test cleanup.

Run full migrations from empty PostgreSQL once per integration-worker database; seed deterministic non-sensitive role/domain fixtures explicitly. Wrap suitable tests in transactions/rollback, but use committed fixtures and independent connections for real concurrency/isolation tests. Prisma shadow database must be separate from test and application data; managed providers may need a pre-provisioned shadow DB or separate dev workflow. Do not run migrate dev against production.

## Backend migration commands and safety gates

The commands below exist in `backend/package.json`:

```text
npm ci                         # backend-only local locked dependencies (310 packages installed locally)
npm run prisma:validate        # PASS: prisma validate via prisma.config.ts
npm run prisma:generate        # PASS: Prisma Client 7.10.1 generated to src/generated/prisma
npm run verify:schema          # PASS: static parity (schema.txt <-> schema.prisma <-> migration.sql)
# Once PostgreSQL 17 / Docker is provisioned:
docker compose up -d postgres  # starts isolated PostgreSQL 17 via backend/docker-compose.yml
npm run prisma:migrate:deploy  # applies committed migrations to an empty PostgreSQL 17 database
npm run verify:schema -- --live
npm run test:integration
```

`prisma.config.ts` selects `MIGRATION_DATABASE_URL` / `DATABASE_URL` (and optional `SHADOW_DATABASE_URL`). Prisma v7 (`prisma@7.10.1`, `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`) is pinned together in `backend/package.json` and `backend/package-lock.json`. No `db push` substitute, automatic destructive reset, execution of `schema.txt` against SQL Server, ETL, or export/import/transfer of existing SQL Server records is permitted. See [schema mapping](POSTGRESQL-SCHEMA-MAPPING.md), [verification report](../../Database/PostgreSQL-Schema-Verification.md), and [acceptance plan](TESTING-AND-ACCEPTANCE-PLAN.md).

## Outstanding approvals and readiness exit criteria

Provision Docker/native/managed PostgreSQL 17 (using `backend/docker-compose.yml` or approved local/managed instance) before running `prisma migrate deploy` and `test:integration`. Approve `BD-11` time, `BD-12` equality, `BD-13` decimal contracts, and `BD-07` session/recovery infrastructure before freezing production storage and auth behavior. Live PostgreSQL 17 runtime verification remains **BLOCKED** locally until PostgreSQL 17 is available. SQL Server remains untouched and available for read-only reference.
