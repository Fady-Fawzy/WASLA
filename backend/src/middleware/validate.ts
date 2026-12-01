import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { ValidationError } from "../shared/errors/app-error.js";

export interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export interface ValidatedRequestData {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

declare global {
  namespace Express {
    interface Locals {
      validated?: ValidatedRequestData;
    }
  }
}

function formatZodIssues(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
  prefix?: string,
): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const issue of issues) {
    const pathParts = issue.path.map((segment) => String(segment));
    const key =
      pathParts.length > 0 ? pathParts.join(".") : (prefix ?? "_root");
    const bucket = errors[key] ?? [];
    bucket.push(issue.message);
    errors[key] = bucket;
  }
  return errors;
}

/**
 * Validates request body, query, and route params with Zod schemas and stores typed outputs in res.locals.validated.
 */
export function validateRequest(schemas: ValidationSchemas): RequestHandler {
  return (req, res, next) => {
    const validated: ValidatedRequestData = {};
    const combinedErrors: Record<string, string[]> = {};

    if (schemas.params) {
      const parsedParams = schemas.params.safeParse(req.params);
      if (!parsedParams.success) {
        Object.assign(
          combinedErrors,
          formatZodIssues(parsedParams.error.issues, "params"),
        );
      } else {
        validated.params = parsedParams.data;
      }
    }

    if (schemas.query) {
      const parsedQuery = schemas.query.safeParse(req.query);
      if (!parsedQuery.success) {
        Object.assign(
          combinedErrors,
          formatZodIssues(parsedQuery.error.issues, "query"),
        );
      } else {
        validated.query = parsedQuery.data;
      }
    }

    if (schemas.body) {
      const parsedBody = schemas.body.safeParse(req.body);
      if (!parsedBody.success) {
        Object.assign(
          combinedErrors,
          formatZodIssues(parsedBody.error.issues, "body"),
        );
      } else {
        validated.body = parsedBody.data;
        req.body = parsedBody.data;
      }
    }

    if (Object.keys(combinedErrors).length > 0) {
      next(new ValidationError(combinedErrors));
      return;
    }

    res.locals.validated = validated;
    next();
  };
}
