import type { ErrorRequestHandler } from "express";
import type { Logger } from "pino";
import { ZodError } from "zod";
import { AppError } from "../shared/errors/app-error.js";
import { sendProblemDetails } from "../shared/responses/problem-details.js";
import { resolveTraceId } from "../shared/utils/trace-id.js";

function isMalformedJsonError(err: unknown): boolean {
  if (!(err instanceof SyntaxError)) {
    return false;
  }
  const candidate = err as SyntaxError & { status?: unknown };
  return candidate.status === 400 && "body" in err;
}

/**
 * Creates the centralized Express error-handling middleware emitting sanitized ProblemDetails payloads.
 */
export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const traceId = res.locals.traceId ?? resolveTraceId(req);

    if (isMalformedJsonError(err)) {
      sendProblemDetails(res, {
        title: "Malformed JSON",
        status: 400,
        detail: "Request body contains invalid JSON.",
        traceId,
        code: "INVALID_JSON",
      });
      return;
    }

    if (err instanceof ZodError) {
      const errors: Record<string, string[]> = {};
      for (const issue of err.issues) {
        const key =
          issue.path.length > 0 ? issue.path.map(String).join(".") : "_root";
        const bucket = errors[key] ?? [];
        bucket.push(issue.message);
        errors[key] = bucket;
      }
      sendProblemDetails(res, {
        title: "Validation Failed",
        status: 422,
        detail: "One or more validation errors occurred.",
        traceId,
        code: "VALIDATION_ERROR",
        errors,
      });
      return;
    }

    if (err instanceof AppError) {
      sendProblemDetails(res, {
        title: err.title,
        status: err.status,
        detail: err.detail,
        traceId,
        code: err.code,
        errors: err.errors,
        accStatus: err.accStatus,
      });
      return;
    }

    logger.error(
      {
        traceId,
        method: req.method,
        path: req.originalUrl,
        errName: err instanceof Error ? err.name : "UnknownError",
        errMessage: err instanceof Error ? err.message : String(err),
      },
      "Unhandled backend error",
    );

    sendProblemDetails(res, {
      title: "Internal Server Error",
      status: 500,
      detail: "An unexpected internal error occurred.",
      traceId,
      code: "INTERNAL_ERROR",
    });
  };
}
