# Module: `users`

- **Owner:** Developer A (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** AUTH-010, ADM-001, ADM-002, ADM-018
- **Owned Database Tables:** dbo.UserAccount, plus atomic Worker deactivation updates on dbo.Worker under shared lock order
- **Domain & Gate Notes:** Statuses strictly Active, Inactive, Pending. Worker termination atomically sets Inactive, Task_ID=NULL, Assignment_date=NULL, Wavailability=false while preserving rows and IDs. BD-08/BD-10 apply.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
