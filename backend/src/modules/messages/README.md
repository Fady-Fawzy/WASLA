# Module: `messages`

- **Owner:** Developer A (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** COMM-001, COMM-002, COMM-005
- **Owned Database Tables:** dbo.Message
- **Domain & Gate Notes:** Flat Message table; no IsRead/ReadAt/Thread_ID columns. Worker/Supplier recipient allow-lists enforced server-side. BD-17 applies.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
