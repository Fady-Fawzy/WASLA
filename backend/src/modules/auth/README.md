# Module: `auth`

- **Owner:** Developer A (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** AUTH-001 to AUTH-009, plus planned GET /api/v1/auth/csrf and GET /ready
- **Owned Database Tables:** dbo.UserAccount + subtype resolution across Administrator, Engineer, Client, Supplier, Worker
- **Domain & Gate Notes:** HttpOnly credentialed cookie transport; Active status required for workspace access; Pending/Inactive return 403 ACCOUNT_PENDING/ACCOUNT_INACTIVE; BD-07 blocks production session/recovery.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
