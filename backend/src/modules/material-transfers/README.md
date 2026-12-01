# Module: `material-transfers`

- **Owner:** Developer C (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** ENG-012, ADM-010, ADM-011
- **Owned Database Tables:** dbo.MaterialTransfer, dbo.TransferringDetails, dbo.TransferredMaterials
- **Domain & Gate Notes:** Only 3 routes: Warehouse -> Project, Project -> Warehouse, Project -> Project (at most one warehouse). No warehouse-to-warehouse or supplier delivery. BD-02/BD-03 apply.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
