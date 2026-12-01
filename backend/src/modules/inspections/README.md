# Module: `inspections`

- **Owner:** Developer B (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** ENG-006, ENG-007, ADM-006
- **Owned Database Tables:** dbo.SiteInspection, dbo.WorkRequestSiteInspection
- **Domain & Gate Notes:** SiteInspection.P_ID is NOT NULL (no pre-project inspections). Preserve composite PK (SI_ID, WR_ID).

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
