# WASLA PERN Backend

Modular monolith Backend foundation for **WASLA**, built with **Node.js 24, Express 5, TypeScript (strict mode), PostgreSQL 17, Drizzle ORM, Zod, Vitest, and Supertest**.

> **Current Implementation Scope:**
> - **Implemented:** PERN project structure, Express 5 app factory, Zod environment/request validation, centralized RFC 7807 `ProblemDetails` error handling, Pino redacted logging, `GET /health` plain-text liveness endpoint, Docker Compose for PostgreSQL 17, complete 29-table Drizzle schema (`src/db/schema.ts` + relations in `src/db/relations.ts`), initial SQL migration (`drizzle/0000_initial_wasla.sql`), automated parity verifier (`scripts/verify-schema.ts`), and 19 module ownership scaffolds.
> - **Not Yet Implemented:** `/api/v1/*` business endpoints (owned by Developers A, B, and C), production session/CSRF middleware (pending `BD-07`), and live PostgreSQL 17 runtime verification (blocked locally until PostgreSQL 17 / Docker is installed).

---

## 1. Prerequisites

| Dependency | Requirement | Status on Initial Setup |
| --- | --- | --- |
| **Node.js & npm** | Node `>= 24.0.0`, npm | Required (verified locally: `v24.15.0` / `11.12.1`) |
| **PostgreSQL 17** | Empty isolated dev/test databases | Required for migrations & integration tests (**not installed locally yet**) |
| **Docker Desktop / Compose** | Optional (recommended for local PostgreSQL 17) | Optional (**not installed locally yet**; native PG 17 or managed PG 17 also supported) |

**No SQL Server Record Migration:** Initialize PostgreSQL strictly from an empty database using Drizzle migrations. Never connect to SQL Server `WASLA_DB` or run ETL/data-transfer scripts.

---

### Supplier catalog storage

The supplier portal saves private unit prices and delivery days in files under `~/.wasla/supplier-catalog` on the API host. Set `WASLA_CATALOG_DIR` to a persistent directory outside the web root to override the default. The API account needs read and write access. Back up this directory alongside PostgreSQL and mount the same directory on each API instance. A database backup alone does not include catalog entries.

Entries are scoped to the database host, database name and supplier account. Changing the database host or name changes the storage namespace. Saved prices prefill new offer lines. Delivery days are a private reference, and editing the catalog does not change existing offers.

## 2. Local Setup & PostgreSQL 17 Initialization

```powershell
cd backend
npm ci
Copy-Item .env.example .env
# Edit .env to set POSTGRES_PASSWORD, DATABASE_URL, MIGRATION_DATABASE_URL, and TEST_DATABASE_URL
```

### Start PostgreSQL 17 via Docker Compose (Recommended)
```powershell
docker compose up -d postgres
npm run db:migrate
npm run verify:schema -- --live
```

### Available Commands

| Command | Purpose | Verified Status |
| --- | --- | --- |
| `npm run dev` | Run TypeScript server with `tsx watch` | Foundation ready |
| `npm run build` | Compile strict TypeScript to `dist/` | Verified passing |
| `npm run start` | Run compiled production entrypoint (`node dist/src/server.js`) | Verified passing (`/health` returns `200 Healthy`) |
| `npm run typecheck` | Run `tsc --noEmit` across `src`, `scripts`, `tests`, `drizzle.config.ts` | Verified passing |
| `npm run test` | Run Vitest unit & HTTP foundation tests (`tests/unit`) | Verified passing (`10/10`) |
| `npm run test:integration` | Run Vitest PostgreSQL integration tests (`tests/integration`) | Skips cleanly when `TEST_DATABASE_URL` is unset |
| `npm run db:check` | Check `drizzle/` migration history consistency (`drizzle-kit check`) | Verified passing |
| `npm run db:generate` | Diff `src/db/schema.ts` against the last snapshot and write the next SQL migration into `drizzle/` | Verified (`No schema changes`) |
| `npm run db:migrate` | Apply committed migrations to the target DB using `MIGRATION_DATABASE_URL` (requires PG 17) | Requires live PostgreSQL 17 |
| `npm run db:studio` | Open Drizzle Studio (requires PG 17) | Requires live PostgreSQL 17 |
| `npm run admin:create -- --name "…" --email …` | Create the first Active Administrator (password from `WASLA_ADMIN_PASSWORD` or prompted) | Verified on local PostgreSQL |
| `npm run db:seed` | Run the synthetic-only seed scaffold (refuses production) | Requires live PostgreSQL 17 |
| `npm run verify:schema` | Verify `schema.txt` ↔ Drizzle schema ↔ `drizzle/0000_initial_wasla.sql` parity (add `--live` for PG catalog check) | Static parity verified (`PASS — 0 discrepancies`); live check requires PG 17 |

---

## 3. Architecture & Directory Layout

```text
backend/
├── drizzle/
│   ├── 0000_initial_wasla.sql   # Complete DDL + 25 named CHECKs + 46 NoAction FKs
│   └── meta/                    # drizzle-kit journal + schema snapshot (used to diff future migrations)
├── drizzle.config.ts            # drizzle-kit CLI & datasource configuration
├── scripts/
│   ├── seed.ts                  # Synthetic-only seed scaffold (refuses production)
│   └── verify-schema.ts         # Automated parity verifier against ../schema.txt
├── src/
│   ├── config/                  # env.ts (Zod), logger.ts (Pino redaction), database.ts (Drizzle + node-postgres pool)
│   ├── db/                      # schema.ts (29 tables, dbo), relations.ts, index.ts
│   ├── middleware/              # error-handler.ts, not-found.ts, validate.ts
│   ├── modules/                 # 19 domain module folders with README ownership boundaries
│   ├── routes/                  # index.ts composition root (GET /health)
│   ├── shared/                  # errors/, responses/, constants/, utils/
│   ├── app.ts                   # Injectable Express 5 app factory
│   └── server.ts                # HTTP entrypoint + graceful shutdown
├── tests/
│   ├── unit/                    # HTTP pipeline, /health, error handling, env validation tests
│   └── integration/             # PostgreSQL integration test scaffold
├── .env.example                 # Variable template (never commit real secrets)
├── docker-compose.yml           # PostgreSQL 17 service with named volume & healthcheck
├── Dockerfile
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## 4. Health Endpoint Contract

- `GET /health` returns HTTP `200`, `Content-Type: text/plain; charset=utf-8`, body `"Healthy"`.
- Public, unauthenticated, non-paged process-liveness probe matching existing `frontend/src/services/api/apiClient.js` expectations.

---

## 5. Three-Developer Work Distribution & Rules

See `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md` and each module's `src/modules/<domain>/README.md`:
- **Developer A:** Shared infrastructure, `src/db/` schema & `drizzle/` migrations, `auth`, `users` (including atomic Worker deactivation), `administrators`, `clients`, `engineers`, `messages`, `complaints`, and integration ownership.
- **Developer B:** `work-requests`, `quotations`, `projects`, `tasks`, `inspections`, `workers`.
- **Developer C:** `inventory`, `material-requests`, `material-transfers`, `supplier-offers`, `suppliers`, `payments`.

### Mandatory Domain Invariants & Open Gates
- Preserve `Active` / `Inactive` / `Pending` account statuses; atomic Worker termination clears `Task_ID`, `Assignment_date`, and `Wavailability` while preserving rows and references.
- `Payment.Admin_id` is **Verified By Admin** exclusively (pre-verification workflow blocked on `BD-01`).
- `MaterialTransfer` supports only `Warehouse → Project`, `Project → Warehouse`, and `Project → Project` (blocked on `BD-02`/`BD-03`).
- `ProjectMaterialRequest` stays independent of `MaterialTransfer` (`BD-14`).
- `On hold` and `Completed` projects are operationally read-only.
- Freeze shared contracts and resolve `BD-11`, `BD-12`, `BD-13`, `BD-07`, `BD-10`, and `BD-18` before parallel `/api/v1/*` coding.
