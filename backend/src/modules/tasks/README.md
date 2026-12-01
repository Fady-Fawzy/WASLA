# Module: `tasks`

- **Owner:** Developer B (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** ENG-002, ENG-003, ENG-004, ENG-013
- **Owned Database Tables:** dbo.ProjectTask
- **Domain & Gate Notes:** Main Engineer creates tasks; Supervisor manages supervised tasks; assigned Worker may start Pending -> In progress only (never Completed). BD-05/BD-18 apply.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
