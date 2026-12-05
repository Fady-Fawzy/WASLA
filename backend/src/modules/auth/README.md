# Module: `auth`

- **Owner:** Developer A (per `docs/Backend-Migration-Plan/THREE-DEVELOPER-WORK-DISTRIBUTION.md`)
- **Assigned Endpoints:** AUTH-001 to AUTH-009, plus planned GET /api/v1/auth/csrf and GET /ready
- **Owned Database Tables:** dbo.UserAccount + subtype resolution across Administrator, Engineer, Client, Supplier, Worker
- **Domain & Gate Notes:** HttpOnly credentialed cookie transport; Active status required for workspace access; Pending/Inactive return 403 ACCOUNT_PENDING/ACCOUNT_INACTIVE; BD-07 blocks production session/recovery.

> Status: **AUTH-001 to AUTH-005 implemented** (`auth.routes.ts`).
>
> - Sessions: opaque 256-bit token in the `wasla_session` HttpOnly, SameSite=Lax cookie (Secure in production). Only its SHA-256 digest is stored, in `auth."Session"` (BD-07 decided: PostgreSQL). Sessions are bound to a fingerprint of the password hash and deleted on sign-out and on any non-Active status change.
> - Passwords: scrypt (N=2^17, r=8, p=1) via `node:crypto`. Unknown emails take the same time as wrong passwords. Failed sign-ins are rate-limited per IP+email (10 per 15 minutes, in-process).
> - Authorization: `requireAuth` re-reads the account on every request (Active status, exactly one subtype role). `requireRole(...)` restricts by role. `requireTrustedOrigin` rejects cross-origin or non-JSON state-changing requests (CSRF).
> - Not built: AUTH-006/007 password recovery (needs a mail provider), AUTH-009 change password, AUTH-010 profile update.
