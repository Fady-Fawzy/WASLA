# Module: `supplier-offers`

- **Owner:** Developer C (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** SUP-001, SUP-002, SUP-003, SUP-005, ADM-012, ADM-013
- **Owned Database Tables:** dbo.CompanyMaterialRequest, dbo.CompanyRequestContainsMaterial, dbo.SupplierOffer, dbo.OfferContainsMaterial
- **Domain & Gate Notes:** CompanyRequestContainsMaterial stores Target_unit_price only (no requested quantity). BD-16 applies.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
