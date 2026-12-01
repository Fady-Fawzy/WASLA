# Module: `projects`

- **Owner:** Developer B (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** CLIENT-005, CLIENT-008, ADM-005, ENG-001
- **Owned Database Tables:** dbo.Project
- **Domain & Gate Notes:** On hold and Completed projects are operationally read-only. Reactivation of On hold requires authorized Admin action. Serialize one project per accepted quotation without inventing UNIQUE. BD-15 applies.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
