# Module: `users`

- **Owner:** Developer A (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** AUTH-010, ADM-001, ADM-002, ADM-018
- **Owned Database Tables:** dbo.UserAccount, plus atomic Worker deactivation updates on dbo.Worker under shared lock order
- **Domain & Gate Notes:** Statuses strictly Active, Inactive, Pending. Worker termination atomically sets Inactive, Task_ID=NULL, Assignment_date=NULL, Wavailability=false while preserving rows and IDs. BD-08/BD-10 apply.

> Status: **ADM-001, ADM-002 and ADM-018 implemented** (`accounts.routes.ts`, Administrator-only).
>
> - BD-10 decided: staff accounts (Administrator, Engineer, Worker) are created by admins (default `Active`). The first admin is created with `npm run admin:create`. Public sign-up is for Client and Supplier only, starting `Pending`.
> - Admins cannot change their own status (409). Deactivating a Worker clears `Task_ID`, `Assignment_date` and `Wavailability` in the same transaction.
> - Not yet built: department-level admin permissions (BD-10 matrix), restricted Engineer/Supplier directory lookups, AUTH-010.
