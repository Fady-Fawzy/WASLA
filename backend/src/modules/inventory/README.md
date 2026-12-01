# Module: `inventory`

- **Owner:** Developer C (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** ADM-007, ADM-008, ADM-009, ADM-019, ADM-020, ADM-021, ENG-008, ENG-009
- **Owned Database Tables:** dbo.Warehouse, dbo.Material, dbo.WarehouseMaterial, dbo.ProjectStock
- **Domain & Gate Notes:** No reservation or surplus columns. Consumed_Quantity <= Allocated_Quantity enforced in service logic; BD-04/BD-09/BD-13 apply.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
