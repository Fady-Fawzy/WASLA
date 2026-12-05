# WASLA

WASLA is a construction company management system. This repository contains the completed React Frontend, the authoritative 29-table SQL Server schema reference (`schema.txt`), and the **PERN Backend foundation** (Node.js, Express 5, strict TypeScript, PostgreSQL 17, Drizzle ORM, Zod, Vitest, Supertest).

> **Development Baseline Status:** Published to `main` as the approved PERN development baseline. Live PostgreSQL 17 migration verification and BD-11/BD-12 approval remain pending. This baseline is not yet production-database verified.
>
> - **Completed:** Legacy ASP.NET Core scaffold replaced with Node.js / Express 5 / TypeScript / Drizzle ORM Backend foundation (`GET /health` implemented); complete 29-table PostgreSQL schema (`backend/src/db/schema.ts`), PostgreSQL migration SQL (`backend/drizzle/0000_initial_wasla.sql`), and static schema parity verification (`npm run verify:schema`); existing React Frontend preserved unchanged.
> - **Pending Backend Team Verification:** PostgreSQL 17 runtime provisioning, applying migrations to an empty PostgreSQL 17 database (`npm run db:migrate`), live schema catalog verification (`verify:schema -- --live`), `SQLSTATE` constraint probes, identity generation verification, PostgreSQL integration tests, and `/api/v1/*` business module implementation.
> - **Owner Decisions Still Open:** `BD-11` (timestamp/timezone convention) and `BD-12` (collation/string equality), plus module-level business decisions in `docs/Backend-Migration-Plan/BUSINESS-DECISIONS-REGISTER.md`.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, JavaScript / JSX, Vite 8, React Router 8 |
| Backend | Node.js 24, Express 5, TypeScript (strict mode), Zod, Pino |
| Data access | Drizzle ORM (`drizzle-orm/node-postgres`) + drizzle-kit migrations |
| Database | PostgreSQL 17 (converted from authoritative `schema.txt`; empty-DB initialization, no existing-record transfer) |
| Testing | Built-in Node test runner (Frontend); Vitest + Supertest (Backend) |
| Version control | Git and GitHub |

## Repository layout

```text
frontend/
  public/
  src/
    assets/
    components/
    context/
    hooks/
    layouts/
    pages/         # auth, admin, engineer, client, supplier, worker
    routes/
    services/
    styles/
backend/
  drizzle/         # SQL migrations + drizzle-kit snapshot
  scripts/
    seed.ts
    verify-schema.ts
  src/
    config/
    db/            # Drizzle schema + relations
    middleware/
    modules/       # 19 domain module ownership scaffolds (A/B/C)
    routes/
    shared/
    app.ts
    server.ts
  tests/
    unit/
    integration/
  docker-compose.yml
  Dockerfile
  package.json
  drizzle.config.ts
  tsconfig.json
  vitest.config.ts
  README.md
database/
  scripts/
  seed-data/
  README.md
docs/
  Backend-Migration-Plan/
  Database/
  Database-Alignment/
  Frontend-Backend-Handover/
schema.txt
```

## Prerequisites

- Git, Node.js `>= 24.0.0` (verified `v24.15.0`), and npm.
- PostgreSQL 17 (via Docker Compose in `backend/docker-compose.yml` or native PostgreSQL 17) for database migrations and real-DB integration tests. See [database setup notes](database/README.md) and [backend/README.md](backend/README.md).

## Run locally

Clone the repository and enter its root directory.

```sh
git clone https://github.com/Fady-Fawzy/WASLA.git
cd WASLA
```

### Frontend

```sh
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173` or the URL printed by Vite. From `frontend/`, run `npm run build` to verify the production bundle.

### Backend (PERN Foundation)

From `backend/` in a second terminal:

```sh
cd backend
npm ci
cp .env.example .env
# Start PostgreSQL 17 when Docker is available:
# docker compose up -d postgres
# npm run db:migrate
npm run build
npm run start
```

Open `http://localhost:5080/health`. The endpoint returns `200 OK` with plain-text `"Healthy"` when the API process is running (process liveness only). See [backend/README.md](backend/README.md) for full Drizzle, schema verification, and test commands.

## Team workflow

- Work on the active migration branch (`feat/wasla-pern-postgres-migration`) until all database runtime, Backend, security, and Frontend integration gates pass.
- Do not merge into `main` or push unverified changes before final acceptance gates pass.
