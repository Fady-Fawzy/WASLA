# Database

`schema.txt` at the repository root is the authoritative, unchanged SQL Server DDL specification (**29 business tables, 151 columns, 29 PKs, 7 composite PKs, 46 FKs, 25 CHECKs, 1 non-PK UNIQUE, 13 identities, 4 defaults**).

## PostgreSQL 17 Conversion Scope

- **Schema conversion only:** All 29 tables and approved constraints have been converted into `backend/prisma/schema.prisma` and `backend/prisma/migrations/20261201000000_initial_wasla/migration.sql` targeting PostgreSQL 17 in the `dbo` schema.
- **No existing record migration:** PostgreSQL is initialized strictly from an **empty database** via version-controlled Prisma migrations. Do not run ETL pipelines, export/import SQL Server records, or copy identity sequence positions from `WASLA_DB`.
- **Synthetic fixtures only:** `backend/prisma/seed.ts` and `seed-data/` are reserved for newly created non-sensitive synthetic development and test fixtures.

## Setup & Verification Commands

Run from `backend/` once PostgreSQL 17 is provisioned (see `backend/docker-compose.yml` and `backend/.env.example`):

```sh
npm run prisma:validate
npm run prisma:generate
npm run verify:schema          # Static parity check (schema.txt <-> schema.prisma <-> migration.sql)
npm run prisma:migrate:deploy  # Apply versioned migrations to an empty PostgreSQL 17 database
npm run verify:schema -- --live
```

Verification evidence is tracked in [docs/Database/PostgreSQL-Schema-Verification.md](../docs/Database/PostgreSQL-Schema-Verification.md). Keep database credentials, `.env` files, and operational data out of version control.
