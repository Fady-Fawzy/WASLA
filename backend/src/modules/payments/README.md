# Module: `payments`

- **Owner:** Developer C (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** SUP-004, ADM-014, ADM-015
- **Owned Database Tables:** dbo.Payment, dbo.PaymentProject
- **Domain & Gate Notes:** Payment.Admin_id is Verified By Admin exclusively (never Created By Admin). PaymentProject PK is PAY_ref. BD-01 blocks pre-verification/rejection writes.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
