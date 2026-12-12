# Module: `complaints`

- **Owner:** Developer A (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** COMM-003, COMM-004, ADM-016
- **Owned Database Tables:** dbo.Complaint
- **Domain & Gate Notes:** Complaints are sent to the Super Admin, who views all of them and is the only one who updates their status. Every other user (Clients, Suppliers, Engineers, Workers, General and Material Admins) files complaints and views their own.

> Status: Foundation scaffold only — business routes, controllers, services, and repositories are intentionally left for the assigned Backend developer after freezing shared interfaces and resolving applicable `BD-*` gates.
