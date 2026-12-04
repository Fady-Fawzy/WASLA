import type { RequestHandler } from "express";
import { ForbiddenError } from "../shared/errors/app-error.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence for cookie sessions. State-changing requests must come from an allowed origin and carry
 * JSON (which a plain cross-site HTML form cannot send without a CORS preflight). SameSite=Lax on the
 * session cookie is the first layer; this is the second.
 */
export function requireTrustedOrigin(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }
    const origin = req.get("origin");
    if (origin !== undefined && !allowed.has(origin)) {
      next(new ForbiddenError("Request origin is not allowed.", "ORIGIN_FORBIDDEN"));
      return;
    }
    const hasBody = Number(req.get("content-length") ?? 0) > 0 || req.get("transfer-encoding") !== undefined;
    if (hasBody && !req.is("application/json")) {
      next(new ForbiddenError("Requests must use Content-Type: application/json.", "CONTENT_TYPE_FORBIDDEN"));
      return;
    }
    next();
  };
}
