# Module: `workers`

- **Owner:** Developer B (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** ENG-005, WRK-001 / WRK-002
- **Owned Database Tables:** dbo.Worker (assignment/self-view)
- **Domain & Gate Notes:** Single nullable Task_ID (0..1); Wavailability governs new assignment only. Atomic deactivation occurs in Developer A users repository under shared lock order. BD-05 blocks persistent completion review.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
