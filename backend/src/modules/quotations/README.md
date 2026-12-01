# Module: `quotations`

- **Owner:** Developer B (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** CLIENT-003, CLIENT-004, ADM-004
- **Owned Database Tables:** dbo.ClientQuotation
- **Domain & Gate Notes:** Preserve QCsummary and QCdecision_status spellings. Lock parent WorkRequest to prevent competing accepted sibling quotations. BD-15 applies.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
