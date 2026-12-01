# Module: `clients`

- **Owner:** Developer A (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** Client subtype profile and registration creation
- **Owned Database Tables:** dbo.Client
- **Domain & Gate Notes:** Public registration creates UserAccount (Pending) + Client atomically. No clientType column exists.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
