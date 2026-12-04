import { Router, type CookieOptions, type Response } from "express";
import type { z } from "zod";
import type { AppEnv } from "../../config/env.js";
import type { Database } from "../../config/database.js";
import { assertActive, readCookie, requireAuth } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { ForbiddenError, UnauthorizedError } from "../../shared/errors/app-error.js";
import { createAccount, findAccountByEmail, resolveRole, toAccountDto } from "../users/account-repository.js";
import { registerClientBody, registerSupplierBody, signInBody } from "./auth.schemas.js";
import { credentialFingerprint, hashPassword, verifyAgainstDummy, verifyPassword } from "./password.js";
import { SignInLimiter } from "./rate-limit.js";
import { createSession, deleteSession, digestToken, isWellFormedToken, SESSION_COOKIE } from "./session-store.js";

export interface AuthRouterDeps {
  env: AppEnv;
  getDb: () => Database;
  limiter?: SignInLimiter;
}

function cookieOptions(env: AppEnv): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
  };
}

function clearSessionCookie(res: Response, env: AppEnv): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions(env));
}

/** AUTH-001…005: sign-in, public Client/Supplier registration, session restore, sign-out. */
export function createAuthRouter({ env, getDb, limiter = new SignInLimiter() }: AuthRouterDeps): Router {
  const router = Router();
  const invalidCredentials = () => new UnauthorizedError("Email or password is incorrect.", "INVALID_CREDENTIALS");

  // AUTH-001
  router.post("/sign-in", validateRequest({ body: signInBody }), async (req, res, next) => {
    try {
      const { email, password, rememberMe } = req.body as z.output<typeof signInBody>;
      const ip = req.ip ?? "unknown";
      limiter.assertAllowed(ip, email);

      const db = getDb();
      const row = await findAccountByEmail(db, email);
      if (!row) {
        await verifyAgainstDummy(password);
        limiter.recordFailure(ip, email);
        throw invalidCredentials();
      }
      if (!(await verifyPassword(password, row.Upassword))) {
        limiter.recordFailure(ip, email);
        throw invalidCredentials();
      }
      limiter.reset(ip, email);

      // Status/role are only revealed after the password is proven, so they don't leak account existence.
      assertActive(row.Uacc_status);
      if (!resolveRole(row)) throw new ForbiddenError("Your account has no single WASLA role assigned.", "ROLE_UNRESOLVED");

      // Rotate: a sign-in on this browser replaces any session it already had.
      const previous = readCookie(req, SESSION_COOKIE);
      if (isWellFormedToken(previous)) await deleteSession(db, digestToken(previous));

      const lifetime = rememberMe ? env.REMEMBER_ME_SECONDS : env.SESSION_ABSOLUTE_SECONDS;
      const issued = await createSession(db, row.User_ID, credentialFingerprint(row.Upassword), lifetime);
      res.cookie(SESSION_COOKIE, issued.token, {
        ...cookieOptions(env),
        // Without "Remember me" the cookie ends with the browser session (server expiry still applies).
        ...(rememberMe ? { expires: issued.expiresAt } : {}),
      });
      res.status(200).json({ user: toAccountDto(row), expiresAt: issued.expiresAt.toISOString() });
    } catch (error) {
      next(error);
    }
  });

  // AUTH-002
  router.post("/register/client", validateRequest({ body: registerClientBody }), async (req, res, next) => {
    try {
      const body = req.body as z.output<typeof registerClientBody>;
      const userId = await createAccount(
        getDb(),
        { name: body.name, email: body.email, phone: body.phone, passwordHash: await hashPassword(body.password), status: "Pending" },
        { role: "Client", address: body.address },
      );
      res.status(201).json({ userId, accStatus: "Pending", role: "Client" });
    } catch (error) {
      next(error);
    }
  });

  // AUTH-003
  router.post("/register/supplier", validateRequest({ body: registerSupplierBody }), async (req, res, next) => {
    try {
      const body = req.body as z.output<typeof registerSupplierBody>;
      const userId = await createAccount(
        getDb(),
        { name: body.name, email: body.email, phone: body.phone, passwordHash: await hashPassword(body.password), status: "Pending" },
        { role: "Supplier", taxRegNo: body.taxRegNo, address: body.address },
      );
      res.status(201).json({ userId, accStatus: "Pending", role: "Supplier" });
    } catch (error) {
      next(error);
    }
  });

  // AUTH-004
  router.get("/me", requireAuth(getDb), (_req, res) => {
    res.status(200).json(res.locals.auth!.account);
  });

  // AUTH-005 — idempotent: always clears the cookie and answers 204, even with no/expired session,
  // so the frontend never shows a "session expired" notice for a deliberate sign-out.
  router.post("/sign-out", async (req, res, next) => {
    try {
      const token = readCookie(req, SESSION_COOKIE);
      if (isWellFormedToken(token)) await deleteSession(getDb(), digestToken(token));
      clearSessionCookie(res, env);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
