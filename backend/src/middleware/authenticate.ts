import type { Request, RequestHandler } from "express";
import type { Database } from "../config/database.js";
import { credentialFingerprint } from "../modules/auth/password.js";
import { deleteSession, findSession, isWellFormedToken, SESSION_COOKIE } from "../modules/auth/session-store.js";
import {
  findAccountById,
  resolveRole,
  toAccountDto,
  type AccountDto,
  type AccountRow,
} from "../modules/users/account-repository.js";
import type { UserRole } from "../shared/constants/domain.js";
import { ForbiddenError, UnauthorizedError } from "../shared/errors/app-error.js";

export interface AuthState {
  userId: number;
  role: UserRole;
  sessionId: string;
  account: AccountDto;
}

declare global {
  namespace Express {
    interface Locals {
      auth?: AuthState;
    }
  }
}

/** Reads one cookie from the raw header (avoids a cookie-parser dependency). */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** Throws the documented 403 for a non-Active account (frontend routes to the matching account gate). */
export function assertActive(status: string): void {
  if (status === "Active") return;
  if (status === "Pending") {
    throw new ForbiddenError("This account is awaiting activation by WASLA Administration.", "ACCOUNT_PENDING", "Pending");
  }
  if (status === "Inactive") {
    throw new ForbiddenError("This account has been deactivated.", "ACCOUNT_INACTIVE", "Inactive");
  }
  throw new ForbiddenError("This account is not permitted to sign in.", "ACCOUNT_STATUS_INVALID");
}

/** Shared by sign-in and every authenticated request: the account must be Active and resolve to exactly one role. */
export function assertCanUseWorkspace(row: AccountRow): UserRole {
  assertActive(row.Uacc_status);
  const role = resolveRole(row);
  if (!role) throw new ForbiddenError("Your account has no single WASLA role assigned.", "ROLE_UNRESOLVED");
  return role;
}

/**
 * Authentication: requires a valid, unexpired session for an Active account with exactly one role.
 * The account is re-read on every request, so deactivation, role changes and password changes
 * take effect immediately rather than when the session expires.
 */
export function requireAuth(getDb: () => Database): RequestHandler {
  return async (req, res, next) => {
    try {
      const token = readCookie(req, SESSION_COOKIE);
      if (!isWellFormedToken(token)) throw new UnauthorizedError("Sign in to continue.", "UNAUTHENTICATED");

      const db = getDb();
      const stored = await findSession(db, token);
      if (!stored) throw new UnauthorizedError("Your session has ended. Sign in again.", "SESSION_EXPIRED");
      if (stored.expiresAt.getTime() <= Date.now()) {
        await deleteSession(db, stored.sessionId);
        throw new UnauthorizedError("Your session has expired. Sign in again.", "SESSION_EXPIRED");
      }

      const row = await findAccountById(db, stored.userId);
      if (!row || credentialFingerprint(row.Upassword) !== stored.credentialFp) {
        await deleteSession(db, stored.sessionId);
        throw new UnauthorizedError("Your session has ended. Sign in again.", "SESSION_EXPIRED");
      }
      const role = assertCanUseWorkspace(row);
      res.locals.auth = { userId: row.User_ID, role, sessionId: stored.sessionId, account: toAccountDto(row) };
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Administrator types, stored in Administrator.Atitle:
 * - super: the one Super Admin; may do everything, and is the only one who creates admins.
 * - general: everything except creating admins and material handling.
 * - material: material handling (stock, material requests, transfers, supplier offers and paying
 *   for them), plus messages and complaints.
 */
export const ADMIN_TITLES = { super: "Super Admin", general: "General Admin", material: "Material Admin" } as const;
export type AdminType = keyof typeof ADMIN_TITLES;

/** The signed-in administrator's type, or null for other roles and for an unrecognised title. */
export function adminTypeOf(auth: AuthState): AdminType | null {
  if (auth.role !== "Administrator") return null;
  const title = auth.account.administrator?.title;
  const found = (Object.keys(ADMIN_TITLES) as AdminType[]).find((type) => ADMIN_TITLES[type] === title);
  return found ?? null;
}

/** An Administrator whose title is not one of the three types may do nothing (fail closed). */
function unknownAdminType(auth: AuthState) {
  return auth.role === "Administrator" && adminTypeOf(auth) === null;
}

/** Authorization: allows only the listed roles. Must run after requireAuth. */
export function requireRole(...roles: UserRole[]): RequestHandler {
  const allowed = new Set(roles);
  return (_req, res, next) => {
    const auth = res.locals.auth;
    if (!auth) {
      next(new UnauthorizedError("Sign in to continue.", "UNAUTHENTICATED"));
      return;
    }
    if (!allowed.has(auth.role)) {
      next(new ForbiddenError("Your role does not have access to this resource.", "ROLE_FORBIDDEN"));
      return;
    }
    if (unknownAdminType(auth)) {
      next(new ForbiddenError("Your administrator account has no admin type. Ask the Super Admin to fix it.", "ADMIN_TYPE_UNKNOWN"));
      return;
    }
    next();
  };
}

/**
 * Authorization by admin type: an Administrator must be one of the listed types; the Super Admin
 * always passes. Other roles pass through, so pair it with requireRole. Must run after requireAuth.
 */
export function requireAdminType(...types: AdminType[]): RequestHandler {
  const allowed = new Set<AdminType>(["super", ...types]);
  return (_req, res, next) => {
    const auth = res.locals.auth;
    if (!auth) {
      next(new UnauthorizedError("Sign in to continue.", "UNAUTHENTICATED"));
      return;
    }
    if (auth.role !== "Administrator") {
      next();
      return;
    }
    const type = adminTypeOf(auth);
    if (!type || !allowed.has(type)) {
      next(new ForbiddenError("Your admin type does not have access to this area.", "ADMIN_AREA_FORBIDDEN"));
      return;
    }
    next();
  };
}
