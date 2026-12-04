-- WASLA local PostgreSQL bootstrap (run as a superuser via scripts/setup-local-db.ps1).
-- Idempotent: creates/updates the application role and the dev + test databases.
-- Required psql variables: app_password
-- Tables are NOT created here; they come from the Drizzle migration (npm run db:migrate).

\set ON_ERROR_STOP on

SELECT format('CREATE ROLE wasla_app LOGIN PASSWORD %L', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wasla_app')
\gexec

ALTER ROLE wasla_app WITH LOGIN PASSWORD :'app_password';

SELECT 'CREATE DATABASE wasla_dev OWNER wasla_app ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'wasla_dev')
\gexec

SELECT 'CREATE DATABASE wasla_test OWNER wasla_app ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'wasla_test')
\gexec

\echo 'Role wasla_app and databases wasla_dev, wasla_test are ready.'
