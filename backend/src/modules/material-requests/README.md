# Module: `material-requests`

- **Owner:** Developer C (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** ENG-010, ENG-011, ADM-017
- **Owned Database Tables:** dbo.ProjectMaterialRequest, dbo.ProjectMaterialRequestsMaterial
- **Domain & Gate Notes:** PMRs remain strictly independent of MaterialTransfer with no direct transfer FK. Fulfilled never requires a transfer ID. BD-14 applies.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
