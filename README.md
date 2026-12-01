# WASLA

WASLA is a construction company management system. This repository contains the completed React Frontend, the authoritative 29-table SQL Server schema reference (`schema.txt`), and the **PERN Backend foundation** (Node.js, Express 5, strict TypeScript, PostgreSQL 17, Prisma 7, Zod, Vitest, Supertest).

> **Current Migration Status:** The legacy ASP.NET Core / C# / EF Core Backend scaffold has been replaced with the Node.js / Express / TypeScript / Prisma 7 Backend foundation (`GET /health` implemented) and the complete 29-table PostgreSQL schema and initial Prisma migration SQL (`backend/prisma/`). Live PostgreSQL 17 runtime migration verification is blocked locally until PostgreSQL 17 or Docker is installed. Operational `/api/v1/*` business endpoints and live Frontend API wiring remain pending implementation by the Backend team.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, JavaScript / JSX, Vite 8, React Router 8 |
| Backend | Node.js 24, Express 5, TypeScript (strict mode), Zod, Pino |
| Data access | Prisma 7 (`@prisma/adapter-pg`) |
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
  prisma/
    schema.prisma
    migrations/
    seed.ts
  scripts/
    verify-schema.ts
  src/
    config/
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
  prisma.config.ts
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
# npm run prisma:migrate:deploy
npm run build
npm run start
```

Open `http://localhost:5080/health`. The endpoint returns `200 OK` with plain-text `"Healthy"` when the API process is running (process liveness only). See [backend/README.md](backend/README.md) for full Prisma, schema verification, and test commands.

## Team workflow

- Work on the active migration branch (`feat/wasla-pern-postgres-migration`) until all database runtime, Backend, security, and Frontend integration gates pass.
- Do not merge into `main` or push unverified changes before final acceptance gates pass.
